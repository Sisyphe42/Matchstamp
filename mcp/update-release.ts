import { createHash } from "node:crypto";
import packageInfo from "../package.json" with { type: "json" };
import { InvalidPackage, releasedBytes } from "../server/catalogDownload";
import { hasNewerRelease } from "../src/updateVersion";
import { archiveName, readArchive } from "./archive";
import { checkDesktopRelease, type DesktopTarget } from "./platform";

const api = new URL(
  [
    "https:",
    "",
    "api.github.com",
    "repos",
    packageInfo.distribution.repository,
    "releases",
    "latest",
  ].join("/"),
);

type Asset = { file: string; bytes: number; digest: string };

export type DesktopRelease = {
  version: string;
  target: DesktopTarget;
  archive: Asset;
  sums: Asset;
};

export class UpdateError extends Error {}

async function metadata(response: Response) {
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    if (response.status === 404)
      throw new UpdateError("未找到公开的稳定版，请稍后再试。");
    if (response.status === 403 || response.status === 429)
      throw new UpdateError("GitHub 暂时限制了请求，请稍后再试。");
    throw new UpdateError("无法获取版本信息，请检查网络后重试。");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 1024 * 1024) {
      await reader.cancel();
      throw new UpdateError("版本信息过大，请稍后再试。");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

function asset(assets: unknown, file: string, limit: number): Asset {
  const matching = Array.isArray(assets)
    ? assets.filter((entry) => entry?.name === file)
    : [];
  const [entry] = matching;
  if (
    matching.length !== 1 ||
    entry.state !== "uploaded" ||
    !Number.isSafeInteger(entry.size) ||
    entry.size < 1 ||
    entry.size > limit ||
    typeof entry.digest !== "string" ||
    !/^sha256:[a-f0-9]{64}$/.test(entry.digest)
  )
    throw new UpdateError("此版本缺少可验证的安装包，请稍后重新检查。");
  return { file, bytes: entry.size, digest: entry.digest.slice(7) };
}

export async function checkRelease(
  target: DesktopTarget,
  signal: AbortSignal,
  fetcher = fetch,
  current = packageInfo.version,
): Promise<DesktopRelease | undefined> {
  const response = await fetcher(api, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Matchstamp",
    },
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  const invalid = new UpdateError("无法识别稳定版信息，请稍后再试。");
  const info = await metadata(response).catch((error) => {
    throw error instanceof UpdateError ? error : invalid;
  });
  if (
    !info ||
    typeof info !== "object" ||
    !("draft" in info) ||
    info.draft !== false ||
    !("prerelease" in info) ||
    info.prerelease !== false ||
    !("tag_name" in info) ||
    typeof info.tag_name !== "string" ||
    !info.tag_name.startsWith("v")
  )
    throw invalid;
  const version = info.tag_name.slice(1);
  try {
    if (!hasNewerRelease(current, version)) return;
  } catch {
    throw invalid;
  }
  const assets = "assets" in info ? info.assets : null;
  return {
    version,
    target,
    archive: asset(assets, archiveName(target, version), 128 * 1024 * 1024),
    sums: asset(assets, "SHA256SUMS.txt", 128 * 1024),
  };
}

export async function downloadRelease(
  release: DesktopRelease,
  signal: AbortSignal,
  fetcher = fetch,
  progress?: (received: number) => void,
) {
  const { archive, sums, target, version } = release;
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(5 * 60_000)]);
  const invalid = new UpdateError(
    "更新包校验失败，已停止安装。请重新检查更新。",
  );
  async function download(item: Asset) {
    const result = await releasedBytes(
      item,
      fetcher,
      version,
      timeout,
      item === archive ? progress : undefined,
    ).catch((error) => {
      if (error instanceof InvalidPackage) throw invalid;
      throw new UpdateError("无法下载更新包，请检查网络后重试。");
    });
    if (createHash("sha256").update(result).digest("hex") !== item.digest)
      throw invalid;
    return Buffer.from(result.buffer, result.byteOffset, result.byteLength);
  }
  const lines = (await download(sums)).toString("utf8").split(/\r?\n/);
  const matches = lines.filter((line) => line.endsWith("  " + archive.file));
  if (
    matches.length !== 1 ||
    matches[0] !== archive.digest + "  " + archive.file
  )
    throw invalid;
  const zip = await download(archive);
  try {
    const bytes = readArchive(target, zip);
    checkDesktopRelease(bytes, target, version);
    return bytes;
  } catch {
    throw invalid;
  }
}

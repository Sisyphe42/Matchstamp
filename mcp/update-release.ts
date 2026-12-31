import packageInfo from "../package.json" with { type: "json" };
import {
  asset,
  releaseMetadata,
  UpdateError,
  verifiedAsset,
  type Asset,
} from "../server/releaseAssets";
import { hasNewerRelease } from "../src/updateVersion";
import { archiveName, readArchive } from "../distribution/archive";
import { checkDesktopRelease, type DesktopTarget } from "../distribution/platform";

export { UpdateError };

export type DesktopRelease = {
  version: string;
  target: DesktopTarget;
  archive: Asset;
  sums: Asset;
};

export async function checkRelease(
  target: DesktopTarget,
  signal: AbortSignal,
  fetcher = fetch,
  current = packageInfo.version,
): Promise<DesktopRelease | undefined> {
  const invalid = new UpdateError("无法识别稳定版信息，请稍后再试。");
  const info = await releaseMetadata("releases/latest", signal, fetcher);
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
  const zip = await verifiedAsset(
    "v" + version,
    archive,
    sums,
    timeout,
    fetcher,
    progress,
  );
  try {
    const bytes = readArchive(target, zip);
    checkDesktopRelease(bytes, target, version);
    return bytes;
  } catch {
    throw invalid;
  }
}

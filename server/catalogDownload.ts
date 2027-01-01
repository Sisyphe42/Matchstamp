import { pluginTagPrefix } from "../distribution/catalog";
import { open } from "node:fs/promises";
import { join } from "node:path";
import packageInfo from "../package.json" with { type: "json" };
import { DEFAULT_MAX_COMPRESSED_BYTES, sha256Hex } from "../sdk/v3";
import {
  verifyCatalogEntry,
  type CatalogEntry,
} from "../src/host/registry/catalog";

export type CatalogSource = {
  entries: readonly CatalogEntry[];
  directory?: string;
};

const releaseHosts = new Set([
  "release-assets.githubusercontent.com",
  "objects.githubusercontent.com",
]);

export function releaseAsset(entry: CatalogEntry): URL {
  return releaseAssetURL(pluginTagPrefix(entry.id) + entry.version, entry.file);
}

function releaseAssetURL(tag: string, file: string) {
  return new URL(
    [
      "https:",
      "",
      "github.com",
      packageInfo.distribution.repository,
      "releases",
      "download",
      encodeURIComponent(tag),
      encodeURIComponent(file),
    ].join("/"),
  );
}

export class InvalidPackage extends Error {}

export async function releasedBytes(
  entry: { file: string; bytes: number },
  fetcher: typeof fetch,
  tag: string,
  signal = AbortSignal.timeout(90_000),
  progress?: (received: number) => void,
) {
  const options = {
    method: "GET",
    headers: { Accept: "application/octet-stream" },
    redirect: "manual",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal,
  } as const;
  let response = await fetcher(releaseAssetURL(tag, entry.file), options);
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel();
    const asset = new URL(response.headers.get("location") ?? "");
    if (
      asset.protocol !== "https:" ||
      asset.port ||
      asset.username ||
      asset.password ||
      !releaseHosts.has(asset.hostname)
    )
      throw new Error("下载来源不受支持");
    response = await fetcher(asset, options);
  }
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw new Error("发行包不可用");
  }
  if (
    response.headers.get("content-type")?.toLowerCase().includes("text/html") ||
    (response.headers.has("content-length") &&
      Number(response.headers.get("content-length")) !== entry.bytes)
  ) {
    await response.body.cancel();
    throw new InvalidPackage();
  }
  const result = new Uint8Array(entry.bytes);
  const reader = response.body.getReader();
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.byteLength > result.length) {
      await reader.cancel();
      throw new InvalidPackage();
    }
    result.set(value, offset);
    offset += value.byteLength;
    progress?.(offset);
  }
  if (offset !== result.length) throw new InvalidPackage();
  return result;
}

async function localBytes(entry: CatalogEntry, directory: string) {
  const file = await open(join(directory, entry.file), "r");
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size !== entry.bytes) throw new InvalidPackage();
    const bytes = new Uint8Array(entry.bytes);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== entry.bytes) throw new InvalidPackage();
    return bytes;
  } finally {
    await file.close();
  }
}

export async function downloadCatalogPackage(
  entry: CatalogEntry,
  fetcher: typeof fetch,
  directory?: string,
  signal?: AbortSignal,
) {
  if (
    !Number.isSafeInteger(entry.bytes) ||
    entry.bytes < 1 ||
    entry.bytes > DEFAULT_MAX_COMPRESSED_BYTES ||
    !/^[a-z0-9][a-zA-Z0-9.+-]*\.mspkg$/.test(entry.file)
  )
    throw new InvalidPackage();
  const bytes = directory
    ? await localBytes(entry, directory)
    : await releasedBytes(
        entry,
        fetcher,
        pluginTagPrefix(entry.id) + entry.version,
        signal && AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
      );
  try {
    verifyCatalogEntry(entry, bytes.byteLength, await sha256Hex(bytes));
  } catch {
    throw new InvalidPackage();
  }
  return bytes;
}

import packageInfo from "../package.json" with { type: "json" };
import { DEFAULT_MAX_COMPRESSED_BYTES } from "../sdk/v3";
import type { CatalogEntry } from "../src/host/registry/catalog";
import { hasNewerRelease } from "../src/updateVersion";
import {
  asset,
  releaseMetadata,
  UpdateError,
  verifiedAsset,
  type Asset,
} from "./releaseAssets";

export function pluginTagPrefix(id: string) {
  return "plugin-" + id + "-for-v" + packageInfo.version + "-v";
}

type Offer = {
  tag: string;
  entry: CatalogEntry;
  archive: Asset;
  sums: Asset;
  expires: number;
};

async function findRelease(
  pinned: CatalogEntry,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<Offer | undefined> {
  const prefix = pluginTagPrefix(pinned.id);
  const refs = await releaseMetadata(
    "git/matching-refs/tags/" + encodeURIComponent(prefix),
    signal,
    fetcher,
  );
  if (!Array.isArray(refs)) throw new UpdateError("无法识别插件版本列表。");
  const start = "refs/tags/" + prefix;
  const versions: string[] = [];
  for (const item of refs) {
    if (typeof item?.ref !== "string" || !item.ref.startsWith(start)) continue;
    const version = item.ref.slice(start.length);
    if (!/^\d+\.\d+\.\d+$/.test(version)) continue;
    try {
      if (hasNewerRelease(pinned.version, version)) versions.push(version);
    } catch {
      continue;
    }
  }
  versions.sort((a, b) => (a === b ? 0 : hasNewerRelease(a, b) ? 1 : -1));
  for (const version of versions.slice(0, 5)) {
    const tag = prefix + version;
    const release = await releaseMetadata(
      "releases/tags/" + encodeURIComponent(tag),
      signal,
      fetcher,
      true,
    );
    if (release === undefined) continue;
    if (
      !release ||
      typeof release !== "object" ||
      !("tag_name" in release) ||
      release.tag_name !== tag ||
      !("draft" in release) ||
      !("prerelease" in release)
    ) {
      throw new UpdateError("无法核对插件发行标签。");
    }
    if (release.draft !== false || release.prerelease !== false) continue;
    const assets = "assets" in release ? release.assets : null;
    const file = pinned.id + "-" + version + ".mspkg";
    const archive = asset(assets, file, DEFAULT_MAX_COMPRESSED_BYTES);
    return {
      tag,
      entry: {
        ...pinned,
        version,
        file,
        bytes: archive.bytes,
        sha256: archive.digest,
      },
      archive,
      sums: asset(assets, "SHA256SUMS.txt", 128 * 1024),
      expires: Date.now() + 15 * 60_000,
    };
  }
  if (versions.length > 5)
    throw new UpdateError("未能确认最新插件版本，请稍后重试。");
}

export function catalogUpdates(fetcher: typeof fetch) {
  const offers = new Map<string, Offer>();
  return {
    async check(pinned: CatalogEntry, signal: AbortSignal) {
      const offer = await findRelease(
        pinned,
        AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
        fetcher,
      );
      if (offer) offers.set(pinned.id, offer);
      else offers.delete(pinned.id);
      return offer?.entry ?? pinned;
    },
    async download(id: string, sha256: string, signal: AbortSignal) {
      const offer = offers.get(id);
      if (
        !offer ||
        offer.expires <= Date.now() ||
        offer.entry.sha256 !== sha256
      )
        throw new UpdateError("插件版本已变化或检查已过期，请重新检查。");
      return verifiedAsset(
        offer.tag,
        offer.archive,
        offer.sums,
        AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
        fetcher,
      );
    },
  };
}

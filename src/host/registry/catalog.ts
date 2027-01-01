import { msg } from "../../i18n";
import { DEFAULT_MAX_COMPRESSED_BYTES } from "../../../sdk/v3/package";
import { hasNewerRelease } from "../../updateVersion";

import type { CatalogEntry } from "../../../distribution/catalog";
export type { CatalogEntry } from "../../../distribution/catalog";

export const catalog: readonly CatalogEntry[] =
  typeof import.meta.env === "undefined" ? [] : import.meta.env.PLUGIN_CATALOG;

declare const __MATCHSTAMP_CLIENT__: boolean;

export const catalogPath =
  typeof __MATCHSTAMP_CLIENT__ === "undefined" || __MATCHSTAMP_CLIENT__
    ? "/__matchstamp/plugins/catalog"
    : "";

export function verifyCatalogEntry(
  expected: CatalogEntry,
  bytes: number,
  sha256: string,
) {
  if (bytes !== expected.bytes || sha256 !== expected.sha256) {
    throw new Error(msg("插件包与发行清单不符，请重新下载或检查发布版本。"));
  }
}

export async function checkCatalogUpdate(
  pinned: CatalogEntry,
  signal: AbortSignal,
): Promise<CatalogEntry> {
  const response = await fetch(catalogPath + "/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: pinned.id }),
    credentials: "omit",
    redirect: "error",
    mode: "same-origin",
    signal: AbortSignal.any([signal, AbortSignal.timeout(35_000)]),
  }).catch(() => {
    throw new Error(msg("无法检查插件更新，请检查连接后重试。"));
  });
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(body?.error || msg("暂时无法检查插件更新，请稍后重试。"));
  const item = body?.entry;
  if (
    !item ||
    item.id !== pinned.id ||
    item.name !== pinned.name ||
    typeof item.version !== "string" ||
    item.file !== pinned.id + "-" + item.version + ".mspkg" ||
    !Number.isSafeInteger(item.bytes) ||
    item.bytes < 1 ||
    item.bytes > DEFAULT_MAX_COMPRESSED_BYTES ||
    typeof item.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(item.sha256)
  )
    throw new Error(msg("无法验证插件更新清单。"));
  if (item.version === pinned.version) {
    verifyCatalogEntry(pinned, item.bytes, item.sha256);
    return pinned;
  }
  if (!hasNewerRelease(pinned.version, item.version))
    throw new Error(msg("更新清单中的插件版本过低。"));
  return item;
}

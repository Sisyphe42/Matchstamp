export type CatalogEntry = {
  id: string;
  name: string;
  version: string;
  file: string;
  bytes: number;
  sha256: string;
};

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
    throw new Error("插件包与本版清单不符，请重新下载或检查发布版本。");
  }
}

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import { distributionPlugins } from "../scripts/plugin-catalog";
import { unpackPluginPackage } from "../sdk/v3";
import type { CatalogEntry } from "../src/host/registry/catalog";

export const desktopProduct = "Matchstamp";
export const desktopExecutable = resolve(
  "dist-app",
  process.platform === "win32" ? desktopProduct + ".exe" : desktopProduct,
);

export async function buildRuntime() {
  await build({ mode: "runtime", logLevel: "warn" });
  return readFile("test-results/runtime/index.html");
}

export async function readCatalog(directory = "dist-plugins") {
  const catalog: CatalogEntry[] = [];
  for (const { dir, manifest } of distributionPlugins()) {
    const { id, name, version } = manifest;
    const file = id + "-" + version + ".mspkg";
    const bytes = await readFile(resolve(directory, file));
    const pkg = await unpackPluginPackage(bytes);
    if (JSON.stringify(pkg.manifest) !== JSON.stringify(manifest)) {
      throw new Error("插件包与发布清单不一致 " + id);
    }
    for (const notice of manifest.assets?.licenses ?? []) {
      const source = (await readFile(resolve(dir, notice.file), "utf8")).replaceAll("\r\n", "\n");
      const content = pkg.files[notice.file];
      if (!content || new TextDecoder().decode(content) !== source)
        throw new Error("插件许可缺失或不符 " + id + "/" + notice.file);
    }
    catalog.push({
      id,
      name,
      version,
      file,
      bytes: bytes.length,
      sha256: pkg.sha256,
    });
  }
  return catalog;
}

export async function buildClient(updates = false) {
  const catalog = await readCatalog();
  await build({
    mode: "client",
    logLevel: "warn",
    define: {
      "import.meta.env.PLUGIN_CATALOG": JSON.stringify(catalog),
      __MATCHSTAMP_UPDATES__: JSON.stringify(updates),
    },
  });
  const html = await readFile("test-results/client/index.html");
  if (
    html.length > 6 * 1024 * 1024 ||
    catalog.some((item) => !html.includes(item.sha256))
  )
    throw new Error("本机页面过大或缺少发行清单");
  return { html, catalog };
}

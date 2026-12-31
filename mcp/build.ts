import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import packageInfo from "../package.json" with { type: "json" };
import { parseManifestV3, unpackPluginPackage } from "../sdk/v3";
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

export async function buildClient() {
  const catalog: CatalogEntry[] = [];
  for (const id of packageInfo.distribution.plugins) {
    const manifest = parseManifestV3(
      JSON.parse(await readFile(resolve("plugins", id, "plugin.json"), "utf8")),
    );
    const { name, version } = manifest;
    const file = id + "-" + version + ".mspkg";
    const bytes = await readFile(resolve("dist-plugins", file));
    const pkg = await unpackPluginPackage(bytes);
    if (
      manifest.id !== id ||
      !manifest.builtin ||
      manifest.runtime !== "module" ||
      JSON.stringify(pkg.manifest) !== JSON.stringify(manifest)
    ) {
      throw new Error("插件包与发布清单不一致 " + id);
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
  await build({
    mode: "client",
    logLevel: "warn",
    define: { "import.meta.env.PLUGIN_CATALOG": JSON.stringify(catalog) },
  });
  const html = await readFile("test-results/client/index.html");
  if (html.includes("data:font/woff2;base64,") && html.length > 6 * 1024 * 1024)
    throw new Error("本机页面过大，请检查是否误打包游戏素材");
  return { html, catalog };
}

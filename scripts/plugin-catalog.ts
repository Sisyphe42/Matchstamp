import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import packageInfo from "../package.json" with { type: "json" };
import { normalizePath, type Plugin } from "vite";
import {
  checkPluginId,
  parseGamePlugin,
  type BundledPlugin,
  type GamePlugin,
} from "../src/plugins/api";
import {
  parseManifestV3,
  type GamePluginManifestV3,
} from "../sdk/v3/manifest";
import { assertPluginCompatibility, type SupportedPlugin } from "../sdk/v3/compatibility";
import { vaultSchemaVersion } from "../sdk/v3/model";
import { moduleSchemaFile } from "./plugin-schema";

function localFile(path: string) {
  if (!lstatSync(path).isFile()) throw new Error(path + " 必须为普通文件");
  return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path));
}

export function readPlugin(path: string): GamePlugin {
  try {
    const plugin = parseGamePlugin(JSON.parse(localFile(path)));
    assertPluginCompatibility(plugin, packageInfo.version);
    return plugin;
  } catch (error) {
    throw new Error(path + " · " + (error as Error).message);
  }
}

export function readBundle(path: string): BundledPlugin {
  const plugin = readPlugin(path);
  if (!plugin.tabs) return plugin;
  const documents: Record<string, string> = {};
  for (const [i, tab] of plugin.tabs.entries()) {
    if (documents[tab.entry]) continue;
    const file = join(dirname(path), tab.entry);
    try {
      const html = localFile(file);
      if (!html.trim()) throw new Error("页面为空");
      // Keep embedded HTML out of the host document's inline script syntax.
      documents[tab.entry] = Buffer.from(html, "utf8").toString("base64");
    } catch (error) {
      throw new Error(
        path +
          " · tabs[" +
          i +
          "].entry " +
          tab.entry +
          " · " +
          (error as Error).message,
      );
    }
  }
  return { ...plugin, documents };
}

function validateV3Entry(file: string, name: string, raw: Record<string, unknown>) {
  try {
    const manifest = parseManifestV3(raw);
    assertPluginCompatibility(manifest, packageInfo.version);
    if (name !== manifest.id) {
      throw new Error("目录名与插件 ID 不一致");
    }
  } catch (error) {
    throw new Error(file + " · " + (error as Error).message);
  }
}

export function listV3PluginManifests(
  root = resolve("plugins"),
): { dir: string; manifest: GamePluginManifestV3 }[] {
  if (!existsSync(root)) return [];
  const list: { dir: string; manifest: GamePluginManifestV3 }[] = [];
  for (const { name } of readdirSync(root, { withFileTypes: true }).filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith("."),
  )) {
    const dir = join(root, name);
    const file = join(dir, "plugin.json");
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(localFile(file)) as Record<string, unknown>;
    } catch (error) {
      throw new Error(file + " · " + (error as Error).message);
    }
    if (raw?.apiVersion === 3) {
      let manifest: GamePluginManifestV3;
      try {
        manifest = parseManifestV3(raw);
        assertPluginCompatibility(manifest, packageInfo.version);
        if (name !== manifest.id) {
          throw new Error("目录名与插件 ID 不一致");
        }
      } catch (error) {
        throw new Error(file + " · " + (error as Error).message);
      }
      list.push({ dir, manifest });
    }
  }
  return list.sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
}

export function validateV3PluginManifests(root = resolve("plugins")): void {
  listV3PluginManifests(root);
}

export function checkAuthoredPlugin(manifest: SupportedPlugin) {
  if (!manifest.compatibility)
    throw new Error(manifest.id + " 必须声明兼容范围，请在 plugin.json 中添加 compatibility。");
  assertPluginCompatibility(manifest, packageInfo.version);
}

export function distributionPlugins(
  ids: readonly string[] = packageInfo.distribution.plugins,
  root = resolve("plugins"),
) {
  if (new Set(ids).size !== ids.length) throw new Error("发行清单中有重复插件");
  return ids.map((id) => {
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)) {
      throw new Error("发行插件标识无效");
    }
    const dir = join(root, id);
    if (!lstatSync(dir).isDirectory()) throw new Error("发行插件路径无效 " + id);
    const manifest = parseManifestV3(JSON.parse(localFile(join(dir, "plugin.json"))));
    if (manifest.id !== id || !manifest.builtin || manifest.runtime !== "module") {
      throw new Error("发行清单与模块不一致 " + id);
    }
    checkAuthoredPlugin(manifest);
    return { dir, manifest };
  });
}

export function preinstalledModules(entries: ReturnType<typeof distributionPlugins>): Plugin {
  const key = "virtual:matchstamp-preinstalled";
  const root = normalizePath(resolve("plugins")) + "/";
  const allowed = entries.map(({ dir }) => normalizePath(dir) + "/");
  return {
    name: "matchstamp-preinstalled",
    resolveId(id) {
      return id === key ? "\0" + key : null;
    },
    load(id) {
      if (id !== "\0" + key) return null;
      const names = entries.map((_, index) => "game" + index);
      return [
        ...entries.map(({ manifest }, i) =>
          `import ${names[i]} from "/plugins/${manifest.id}/index";`),
        `export default [${names.join(",")}];`,
      ].join("\n");
    },
    generateBundle() {
      for (const id of this.getModuleIds()) {
        const source = normalizePath(id);
        if (source.startsWith(root) && !allowed.some((dir) => source.startsWith(dir))) {
          this.error("构建包含未选中的游戏模块 " + source.slice(root.length));
        }
      }
    },
  };
}

export function loadPlugins(root = resolve("plugins")): BundledPlugin[] {
  if (!existsSync(root)) return [];
  const results: BundledPlugin[] = [];
  for (const { name } of readdirSync(root, { withFileTypes: true }).filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith("."),
  )) {
    const file = join(root, name, "plugin.json");
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(localFile(file)) as Record<string, unknown>;
    } catch (error) {
      throw new Error(file + " · " + (error as Error).message);
    }
    if (raw?.apiVersion === 3) {
      validateV3Entry(file, name, raw);
      continue;
    }
    const plugin = readBundle(file);
    if (name !== plugin.id) {
      throw new Error(file + " · 目录名与插件 ID 不一致");
    }
    results.push(plugin);
  }
  return results.sort((a, b) => a.id.localeCompare(b.id));
}

export const examplePath = resolve("examples/game-plugin/plugin.json");

export function scaffoldV3(sample: GamePlugin) {
  return parseManifestV3({
    ...sample,
    $schema: "../../" + moduleSchemaFile,
    apiVersion: 3,
    version: "0.1.0",
    runtime: "sandbox",
    entry: sample.tabs?.[0]?.entry,
  });
}

export function createPlugin(root: string, id: string, name: string, apiVersion: 2 | 3 = 2) {
  checkPluginId(id);
  const { documents, ...sample } = readBundle(examplePath);
  const sandbox = parseGamePlugin({
    ...sample,
    compatibility: {
      minHost: packageInfo.version.split(/[+-]/)[0],
      vaultVersions: [vaultSchemaVersion],
      stateVersion: 1,
    },
    id,
    name,
    guide: sample.guide && { ...sample.guide, title: name + "入门" },
  });
  const plugin = apiVersion === 3 ? scaffoldV3(sandbox) : sandbox;
  const folder = join(root, id);
  const path = join(folder, "plugin.json");
  mkdirSync(root, { recursive: true });
  if (existsSync(folder)) throw new Error(folder + " 已存在，保留原文件");
  mkdirSync(folder);
  for (const [file, content] of Object.entries(documents ?? {}))
    writeFileSync(join(folder, file), Buffer.from(content, "base64"), {
      flag: "wx",
    });
  writeFileSync(path, JSON.stringify(plugin, null, 2) + "\n", { flag: "wx" });
  return path;
}

export function advice(plugin: GamePlugin): string[] {
  const notes: string[] = [];
  const icons = new Set<string>();
  for (const tab of plugin.tabs ?? []) {
    if (Array.from(tab.label).length > 8)
      notes.push(tab.label + " 的名称较长，建议在小屏预览中检查截断");
    if (icons.has(tab.icon))
      notes.push(tab.label + " 与其他页面使用相同图标，收起侧栏时可能难以区分");
    icons.add(tab.icon);
    if (!plugin.guide?.steps.some((step) => step.target === "tab." + tab.id))
      notes.push(tab.label + " 可以在入门中通过 tab." + tab.id + " 介绍");
  }
  return notes;
}

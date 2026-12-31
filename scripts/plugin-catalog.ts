import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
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

function localFile(path: string) {
  if (!lstatSync(path).isFile()) throw new Error(path + " 必须为普通文件");
  return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path));
}

export function readPlugin(path: string): GamePlugin {
  try {
    return parseGamePlugin(JSON.parse(localFile(path)));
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

export function createPlugin(root: string, id: string, name: string) {
  checkPluginId(id);
  const { documents, ...sample } = readBundle(examplePath);
  const plugin = parseGamePlugin({
    ...sample,
    id,
    name,
    guide: sample.guide && { ...sample.guide, title: name + "入门" },
  });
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

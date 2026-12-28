import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  checkPluginId,
  parseGamePlugin,
  type GamePlugin,
} from "../src/plugins/api";

export function readPlugin(path: string): GamePlugin {
  try {
    return parseGamePlugin(
      JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")),
    );
  } catch (error) {
    throw new Error(path + " · " + (error as Error).message);
  }
}

export function loadPlugins(root = resolve("plugins")): GamePlugin[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map(({ name }) => {
      const file = join(root, name, "plugin.json");
      const plugin = readPlugin(file);
      if (name !== plugin.id)
        throw new Error(file + " · 目录名与插件 ID 不一致");
      return plugin;
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

export const examplePath = resolve("examples/game-plugin/plugin.json");

export function createPlugin(root: string, id: string, name: string) {
  checkPluginId(id);
  const sample = readPlugin(examplePath);
  const plugin = parseGamePlugin({
    ...sample,
    id,
    name,
    guide: { ...sample.guide, title: name + "入门" },
  });
  const folder = join(root, id);
  const path = join(folder, "plugin.json");
  mkdirSync(root, { recursive: true });
  if (existsSync(folder)) throw new Error(folder + " 已存在，保留原文件");
  mkdirSync(folder);
  writeFileSync(path, JSON.stringify(plugin, null, 2) + "\n", { flag: "wx" });
  return path;
}

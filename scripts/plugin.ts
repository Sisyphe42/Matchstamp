import { resolve } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import {
  schemaFile,
  schemaText,
  moduleSchemaFile,
  moduleSchemaText,
} from "./plugin-schema";
import {
  createPlugin,
  checkAuthoredPlugin,
  advice,
  examplePath,
  loadPlugins,
  readBundle,
  readPlugin,
  scaffoldV3,
  listV3PluginManifests,
} from "./plugin-catalog";

const [command, id, name, ...extra] = process.argv.slice(2);
try {
  if ((command === "new" || command === "new-v3") && id && !extra.length) {
    const v3 = command === "new-v3";
    const path = createPlugin(resolve("plugins"), id, name ?? id, v3 ? 3 : 2);
    console.log("已创建 " + path);
    console.log(
      "修改清单后运行 npm run plugin:check 和 npm run " +
        (v3 ? "plugin:pack" : "plugin:test") +
        " -- " +
        id,
    );
  } else if (command === "schema" && !id) {
    writeFileSync(schemaFile, schemaText);
    writeFileSync(moduleSchemaFile, moduleSchemaText);
    console.log("已同步 " + schemaFile + " 和 " + moduleSchemaFile);
  } else if (command === "advice" && !name) {
    const plugin = id
      ? loadPlugins().find((p) => p.id === id)
      : readBundle(examplePath);
    if (!plugin) throw new Error("找不到插件 " + id);
    const notes = advice(plugin);
    console.log(plugin.name + " · 可选建议 " + notes.length + " 条");
    for (const note of notes) console.log("- " + note);
  } else if (command === "check" && !id) {
    if (
      readFileSync(schemaFile, "utf8").replaceAll("\r\n", "\n") !==
        schemaText ||
      readFileSync(moduleSchemaFile, "utf8").replaceAll("\r\n", "\n") !==
        moduleSchemaText
    )
      throw new Error("插件 Schema 与接口不一致，请运行 npm run plugin:schema");
    const sample = readBundle(examplePath);
    checkAuthoredPlugin(sample);
    checkAuthoredPlugin(scaffoldV3(readPlugin(examplePath)));
    const modules = listV3PluginManifests();
    const plugins = loadPlugins();
    for (const { manifest } of modules) checkAuthoredPlugin(manifest);
    for (const plugin of plugins) checkAuthoredPlugin(plugin);
    console.log(
      "示例 " +
        sample.id +
        " 通过，项目插件 " +
        (plugins.length + modules.length) +
        " 个",
    );
    for (const p of plugins)
      console.log(
        p.id,
        p.name,
        "侧栏页面",
        p.tabs?.length ?? 0,
        "设置",
        (p.settings?.length ?? 0) + (p.preferences?.length ?? 0),
        "引导步骤",
        p.guide?.steps.length ?? 0,
      );
  } else {
    throw new Error(
      "用法 npm run plugin:new 或 plugin:new:v3 -- <id> [名称]、plugin:check、plugin:schema 或 plugin:advice [-- <id>]",
    );
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}

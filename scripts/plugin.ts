import { resolve } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { schemaFile, schemaText } from "./plugin-schema";
import {
  createPlugin,
  examplePath,
  loadPlugins,
  readPlugin,
} from "./plugin-catalog";

const [command, id, name, ...extra] = process.argv.slice(2);
try {
  if (command === "new" && id && !extra.length) {
    const path = createPlugin(resolve("plugins"), id, name ?? id);
    console.log("已创建 " + path);
    console.log(
      "修改清单后运行 npm run plugin:check 和 npm run plugin:test -- " + id,
    );
  } else if (command === "schema" && !id) {
    writeFileSync(schemaFile, schemaText);
    console.log("已同步 " + schemaFile);
  } else if (command === "check" && !id) {
    if (
      readFileSync(schemaFile, "utf8").replaceAll("\r\n", "\n") !== schemaText
    )
      throw new Error("插件 Schema 与接口不一致，请运行 npm run plugin:schema");
    const sample = readPlugin(examplePath);
    const plugins = loadPlugins();
    console.log(
      "示例 " + sample.id + " 通过，项目插件 " + plugins.length + " 个",
    );
    for (const p of plugins)
      console.log(
        p.id,
        p.name,
        "设置",
        p.settings?.length ?? 0,
        "引导步骤",
        p.guide?.steps.length ?? 0,
      );
  } else {
    throw new Error(
      "用法 npm run plugin:new -- <id> [名称]、npm run plugin:check 或 npm run plugin:schema",
    );
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}

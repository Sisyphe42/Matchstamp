import { appendFileSync, readFileSync } from "node:fs";

const { version, distribution } = JSON.parse(
  readFileSync("package.json", "utf8"),
);
const tag = "v" + version;
if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(tag))
  throw new Error("发行版本格式无效");
if (
  process.env.GITHUB_REPOSITORY?.toLowerCase() !==
  distribution.repository.toLowerCase()
)
  throw new Error("当前仓库与客户端插件下载仓库不一致");
const ref = process.env.GITHUB_REF;
if (ref === "refs/tags/" + tag) {
  console.log(
    "已确认发行标签 " + tag + " 与下载仓库 " + distribution.repository,
  );
} else {
  const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
  const id = distribution.plugins.find(
    (key) =>
      /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(key) &&
      ref?.startsWith("refs/tags/plugin-" + key + "-for-" + tag + "-v"),
  );
  if (!id || !stable.test(version))
    throw new Error("请使用与应用或发行插件版本匹配的标签");
  const plugin = JSON.parse(
    readFileSync("plugins/" + id + "/plugin.json", "utf8"),
  );
  const expected = "plugin-" + id + "-for-" + tag + "-v" + plugin.version;
  if (
    plugin.id !== id ||
    plugin.builtin !== true ||
    plugin.apiVersion !== 3 ||
    plugin.runtime !== "module" ||
    typeof plugin.version !== "string" ||
    !stable.test(plugin.version) ||
    plugin.version.length > 100 ||
    ref !== "refs/tags/" + expected
  )
    throw new Error("发行插件与标签不符，请核对 " + expected);
  const file = id + "-" + plugin.version + ".mspkg";
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, "plugin=" + file + "\n");
  console.log("已确认独立插件 " + file + " 适配 Matchstamp " + tag);
}

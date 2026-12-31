import { readFileSync } from "node:fs";

const { version, distribution } = JSON.parse(
  readFileSync("package.json", "utf8"),
);
const tag = "v" + version;
if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(tag))
  throw new Error("发行版本格式无效");
if (process.env.GITHUB_REF !== "refs/tags/" + tag)
  throw new Error("请使用与 package.json 匹配的标签 " + tag);
if (
  process.env.GITHUB_REPOSITORY?.toLowerCase() !==
  distribution.repository.toLowerCase()
)
  throw new Error("当前仓库与客户端插件下载仓库不一致");
console.log("已确认发行标签 " + tag + " 与下载仓库 " + distribution.repository);

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = "dist-web";
assert.deepEqual(readdirSync(dir), ["index.html"], "网页版只能发布单个 HTML");
const html = readFileSync(join(dir, "index.html"), "utf8");
assert(
  /<meta http-equiv="Content-Security-Policy" content="[^"]*connect-src 'none'"/.test(
    html,
  ),
  "缺少断网策略",
);
assert(
  !/<(?:script|link)\b[^>]+(?:src|href)="(?!data:)/i.test(html),
  "存在外部脚本或链接",
);
for (const id of ["third-party-licenses", "splatoon-licenses"]) {
  assert(html.includes('<template id="' + id + '">'), "缺少许可 " + id);
}

const icons = "node_modules/@hacceuee/s3-pixel-icons";
const approved = new Set(
  [
    "brand/favicon.ico",
    "brand/png/app-icon-180.png",
    "node_modules/@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2",
    ...readdirSync(icons, { recursive: true })
      .filter((name) => name.endsWith(".png"))
      .map((name) => join(icons, name)),
  ].map((file) => readFileSync(file, "base64")),
);

let count = 0;
for (const match of html.matchAll(
  /data:([\w./+-]+);base64,([A-Za-z0-9+/=]+)/g,
)) {
  assert(approved.has(match[2]), "网页版包含未获准的内嵌资源 " + match[1]);
  count++;
}
assert(count > 0, "未找到内嵌资源");
console.log("网页版检查通过，已核对 " + count + " 项内嵌二进制资源。");

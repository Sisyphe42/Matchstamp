import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = "dist-web";
assert.deepEqual(readdirSync(dir), ["index.html"], "网页版只能发布单个 HTML");
const html = readFileSync(join(dir, "index.html"), "utf8");
for (const value of [
  "/__matchstamp/read",
  "/__matchstamp/stat-config",
  "X-Matchstamp-Local-Key",
]) {
  assert(!html.includes(value), "网页版包含本机同步入口 " + value);
}
const connections =
  "connect-src 'self' stat.ink splashcat.ink/graphql sendou.ink/api/ splatoon3.ink/data/schedules.json";
assert.equal(
  html.match(
    /<meta http-equiv="Content-Security-Policy" content="[^"]*(connect-src [^"]+)"/,
  )?.[1],
  connections,
  "联网范围应限制在指定社区读取接口",
);
const config = JSON.parse(readFileSync("vercel.json", "utf8"));
assert.equal(
  config.headers
    .find(({ source }) => source === "/(.*)")
    .headers.find(({ key }) => key === "Content-Security-Policy").value,
  "frame-ancestors 'none'; " + connections,
  "Vercel 与页面的联网范围应一致",
);
assert(html.includes("/api/schedules"), "缺少日程共享缓存入口");
assert(!html.includes("spla3.yuu26.com"), "备用排班应由服务读取");
assert(html.includes("/api/stat-uploads"), "缺少上传编号核对入口");
assert(
  !/<(?:script|link)\b[^>]+(?:src|href)="(?!data:)/i.test(html),
  "存在外部脚本或链接",
);
for (const id of ["third-party-licenses", "splatoon-licenses"]) {
  assert(html.includes('<template id="' + id + '">'), "缺少许可 " + id);
}

const game = ["src/fonts/BlitzMain.woff2", "src/fonts/DFP_GBZY7.woff2"];
const faces = [...html.matchAll(/@font-face\s*\{[^}]*\}/g)].map(([css]) => css);
for (const file of game) {
  const data = "data:font/woff2;base64," + readFileSync(file, "base64");
  assert(
    faces.some((css) => css.includes(data)),
    "游戏字体未直接嵌入样式表 " + file,
  );
}
for (const [dir, count] of Object.entries({
  "src/art": 27,
  "src/stages": 33,
  "src/splatAssets": 393,
})) {
  const files = readdirSync(dir, { recursive: true }).filter((name) =>
    dir === "src/stages"
      ? /^(Vss|Cop)_[A-Za-z]+\.webp$/.test(name)
      : name.endsWith(".png"),
  );
  assert.equal(files.length, count, dir + " 素材清单有变，请核对来源与范围");
  game.push(...files.map((name) => join(dir, name)));
}
const required = new Map(
  game.map((file) => [readFileSync(file, "base64"), file]),
);
const approved = new Set(
  [
    "brand/favicon.ico",
    "brand/png/app-icon-180.png",
    "node_modules/@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2",
  ].map((file) => readFileSync(file, "base64")),
);
for (const data of required.keys()) approved.add(data);

let count = 0;
for (const match of html.matchAll(
  /data:([\w./+-]+);base64,([A-Za-z0-9+/=]+)/g,
)) {
  assert(approved.has(match[2]), "网页版包含未获准的内嵌资源 " + match[1]);
  required.delete(match[2]);
  count++;
}
assert.equal(
  required.size,
  0,
  "缺少内嵌素材 " + [...required.values()].join(", "),
);
assert(count > 0, "未找到内嵌资源");
console.log("网页版检查通过，已核对 " + count + " 项内嵌二进制资源。");

import { buildRevision } from "./site.ts";
import { checkPluginRoutes } from "./plugin-web.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const base = process.argv.includes("--base");
const dir = base ? "dist-web-base" : "dist-web";
assert.deepEqual(readdirSync(dir), ["index.html"], "网页版只能发布单个 HTML");
assert(
  statSync(join(dir, "index.html")).size <= 25 * 1024 * 1024,
  "网页版单文件超过 Cloudflare Workers 25 MiB 静态资源上限",
);
const html = readFileSync(join(dir, "index.html"), "utf8");
const revision = buildRevision(process.env);
if (revision) assert(html.slice(0, 4096).includes(revision), "缺少站点提交标识");
const { distribution, version } = JSON.parse(
  readFileSync("package.json", "utf8"),
);
assert(
  html
    .slice(0, 4096)
    .includes(
      `<meta name="matchstamp-release" content="${base ? "web-base" : "web"}@${version}">`,
    ),
  "缺少当前站点的版本标识",
);
for (const value of [
  "/__matchstamp/read",
  "/__matchstamp/stat-config",
  "/__matchstamp/plugins/catalog",
  "/__matchstamp/updates/",
  "X-Matchstamp-Update",
  "退出本机程序",
  "取消下载",
  "Quit desktop app",
  "Cancel download",
  "X-Matchstamp-Local-Key",
]) {
  assert(!html.includes(value), "网页版包含本机同步入口 " + value);
}
const connections = "connect-src 'self' https:";
const cspContent = html.match(
  /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/,
)?.[1];
assert(
  cspContent?.includes("script-src 'unsafe-inline' blob:"),
  "网页版 CSP 应允许动态模块 blob 脚本",
);
assert.equal(
  cspContent?.match(/(connect-src [^;"]+)/)?.[1],
  connections,
  "联网范围应与 1A 策略一致",
);
const config = JSON.parse(readFileSync("vercel.json", "utf8"));
assert.equal(
  config.headers
    .find(({ source }) => source === "/(.*)")
    .headers.find(({ key }) => key === "Content-Security-Policy").value,
  "frame-ancestors 'none'; " + connections,
  "Vercel 与页面的联网范围应一致",
);
const wrangler = JSON.parse(readFileSync("wrangler.json", "utf8"));
assert.equal(
  wrangler.assets?.directory,
  "./dist-web",
  "Workers 静态目录应为 dist-web",
);
assert.equal(
  wrangler.assets?.binding,
  "ASSETS",
  "Workers 静态绑定名应为 ASSETS",
);
assert.equal(
  wrangler.assets?.run_worker_first,
  true,
  "Workers 应先执行入口脚本",
);
assert.equal(
  wrangler.assets?.html_handling,
  "none",
  "Workers 应关闭自动 HTML 重定向",
);
assert.equal(
  wrangler.assets?.not_found_handling,
  "none",
  "Workers 应关闭自动回退",
);
assert.equal(wrangler.observability?.enabled, false, "Workers 应关闭观测日志");
assert(
  readFileSync("worker/index.ts", "utf8").includes(
    "frame-ancestors 'none'; " + connections,
  ),
  "Cloudflare Worker 与页面的联网范围应一致",
);
checkPluginRoutes(html, distribution.plugins, !base);
assert(
  !/<(?:script|link)\b[^>]+(?:src|href)="(?!data:)/i.test(html),
  "存在外部脚本或链接",
);

const licenseIds = ["third-party-licenses"];
const licenseText = readFileSync("LICENSE", "utf8").replaceAll("\r\n", "\n").trim();
assert(html.includes(licenseText), "软件许可不完整");
const game = [];
const pluginVersions = [];
const faces = [...html.matchAll(/@font-face\s*\{[^}]*\}/g)].map(([css]) => css);

if (!base) {
  for (const id of distribution.plugins) {
    const pluginDir = join("plugins", id);
    const manifestPath = join(pluginDir, "plugin.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    pluginVersions.push(id + "@" + manifest.version);
    assert.equal(manifest.id, id);
    assert.equal(manifest.apiVersion, 3);
    assert.equal(manifest.builtin, true);
    for (const license of manifest.assets?.licenses ?? []) {
      licenseIds.push(license.templateId ?? manifest.id + "-licenses");
    }
    for (const font of manifest.assets?.fonts ?? []) {
      const file = join(pluginDir, font.src);
      const data = "data:font/woff2;base64," + readFileSync(file, "base64");
      assert(
        faces.some((css) => css.includes(data)),
        "游戏字体未直接嵌入样式表 " + file,
      );
      game.push(file);
    }
    for (const imgSpec of manifest.assets?.images ?? []) {
      const imgDir = join(pluginDir, imgSpec.dir);
      const files = readdirSync(imgDir, { recursive: true }).filter((name) =>
        /\.(?:png|jpe?g|webp|avif|gif)$/i.test(name),
      );
      if (typeof imgSpec.count === "number") {
        assert.equal(
          files.length,
          imgSpec.count,
          imgDir + " 素材清单有变，请核对来源与范围",
        );
      }
      game.push(...files.map((name) => join(imgDir, name)));
    }
  }
}

assert.equal(
  html
    .slice(0, 4096)
    .match(/<meta name="matchstamp-plugins" content="([^"]+)">/)?.[1],
  base ? undefined : pluginVersions.join(","),
  "预装插件版本标识与发行配置不符",
);
for (const id of licenseIds) {
  assert(html.includes('<template id="' + id + '">'), "缺少许可 " + id);
}
if (base) assert.equal(game.length, 0, "基础版不应嵌入游戏素材");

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
console.log(
  (base ? "基础" : "预装") +
    "网页版检查通过，已核对 " +
    count +
    " 项内嵌二进制资源。",
);

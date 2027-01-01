import { execFileSync } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { build as buildPage } from "vite";
import packageInfo from "../../package.json" with { type: "json" };
import { buildClient, desktopExecutable } from "./build";
import {
  checkDesktopRelease,
  desktopTarget,
  macNode,
  nodeLicense,
  releaseMarker,
} from "../../distribution/platform";
import { archive } from "../../distribution/archive";
import { nativeWindow } from "./native";
import { windowsLauncher } from "./windows";

if (Number(process.versions.node.split(".")[0]) < 26)
  throw new Error("打包本机版需要 Node.js 26 或以上。");
const main = "test-results/desktop/launch.cjs";
const config = resolve("test-results/desktop/sea.json");
const { values } = parseArgs({
  options: {
    target: { type: "string" },
    arch: { type: "string" },
    "node-root": { type: "string" },
    "mac-window": { type: "string" },
    rcodesign: { type: "string" },
  },
});
const native =
  process.platform === "win32"
    ? "windows"
    : process.platform === "darwin"
      ? "macos"
      : process.platform;
const platform = values.target ?? native;
const arch = values.arch ?? process.arch;
const windows = platform === "windows";
const mac = platform === "macos";
const target = windows || mac ? desktopTarget(platform, arch) : undefined;
const root = values["node-root"];
if ((root && !mac) || (!root && (platform !== native || arch !== process.arch)))
  throw new Error(
    "请选择本机平台，或用 --node-root 指定目标 macOS 的 Node.js 目录。",
  );
if (mac && process.platform !== "darwin" && !values.rcodesign)
  throw new Error("交叉构建 macOS 需要 --rcodesign 指定签名工具。");
const executable =
  root && target ? await macNode(root, target) : process.execPath;
const destination =
  root && target
    ? resolve("dist-app", target, "Matchstamp")
    : desktopExecutable;
const output = windows
  ? resolve("test-results/desktop/launcher.exe")
  : destination;
const { html, catalog } = await buildClient(Boolean(target));
await mkdir(dirname(destination), { recursive: true });
const { metafile } = await build({
  metafile: true,
  entryPoints: ["mcp/desktop.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  define: { "import.meta.env": "undefined" },
  target: "node26",
  outfile: main,
});
const bundled = Object.values(metafile.outputs).flatMap((entry) =>
  Object.keys(entry.inputs),
);
for (const file of bundled) {
  if (
    /^plugins\/[^/]+\/(?:assets\/|data\/|.*\.json$)/.test(file) &&
    !file.endsWith("/plugin.json")
  )
    throw new Error("桌面启动器不可嵌入插件数据或素材 " + file);
}
const packages = new Set(
  bundled.flatMap((path) => {
    const name = path.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1];
    return name && name !== "zod" ? [name] : [];
  }),
);
const notices = await Promise.all(
  Array.from(packages)
    .sort()
    .map(
      async (name) =>
        name +
        "\n" +
        (await readFile(resolve("node_modules", name, "LICENSE"), "utf8")),
    ),
);
notices.unshift(
  "Node.js " + process.version + "\n" + (await nodeLicense(executable)),
);
const page = html.toString("utf8");
const tag = '<template id="third-party-licenses">';
if (!page.includes(tag)) throw new Error("缺少第三方许可区域");
const index = resolve("test-results/desktop/index.html");
const catalogFile = resolve("test-results/desktop/catalog.json");
await writeFile(catalogFile, JSON.stringify(catalog));
const assets: Record<string, string> = {
  "index.html": index,
  "catalog.json": catalogFile,
};
if (target) {
  if (mac && process.platform !== "darwin" && !values["mac-window"])
    throw new Error("交叉构建需要 --mac-window 指定目标架构的窗口程序。");
  await nativeWindow(target, assets, notices, values["mac-window"]);
  await buildPage({
    mode: "browser",
    logLevel: "warn",
    define: { "import.meta.env.PLUGIN_CATALOG": JSON.stringify(catalog) },
  });
  assets["browser.html"] = resolve("test-results/browser/index.html");
  const browser = await readFile(assets["browser.html"], "utf8");
  if (
    browser.includes("/__matchstamp/updates/") ||
    browser.includes("X-Matchstamp-AI") ||
    browser.includes('<meta name="matchstamp-plugins"')
  )
    throw new Error("浏览器访问页面混入本机能力或预装插件");
  assets["release.json"] = resolve("test-results/desktop/release.json");
  await writeFile(
    assets["release.json"],
    releaseMarker(target, packageInfo.version),
  );
}
const licenses = notices
  .join("\n\n")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;");
await writeFile(
  index,
  page.replace(tag, () => tag + licenses + "\n\n"),
);
await writeFile(
  config,
  JSON.stringify({
    main,
    output,
    executable,
    useSnapshot: false,
    useCodeCache: false,
    assets,
    execArgvExtension: "none",
    disableExperimentalSEAWarning: true,
  }),
);
execFileSync(process.execPath, ["--build-sea", config], { stdio: "inherit" });
if (windows) {
  const launcher = windowsLauncher(
    await readFile(output),
    await readFile("brand/favicon.ico"),
    packageInfo.version,
  );
  await writeFile(destination, launcher);
} else if (mac) {
  await chmod(destination, 0o755);
  if (process.platform === "darwin") {
    execFileSync("codesign", ["--force", "--sign", "-", destination], {
      stdio: "inherit",
    });
    execFileSync("codesign", ["--verify", "--strict", destination], {
      stdio: "inherit",
    });
  } else {
    const tool = resolve(values.rcodesign!);
    execFileSync(tool, ["sign", destination], { stdio: "inherit" });
    const info = execFileSync(tool, ["print-signature-info", destination], {
      encoding: "utf8",
    });
    if (!info.includes("ADHOC")) throw new Error("未找到 macOS 临时签名");
  }
}
console.log("本机版已生成", destination);
if (target) {
  const bytes = await readFile(destination);
  if (bytes.includes(resolve(main)))
    throw new Error("本机版包含构建目录的绝对路径");
  checkDesktopRelease(bytes, target, packageInfo.version);
  await archive(target, bytes);
}

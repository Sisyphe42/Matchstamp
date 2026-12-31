import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { build } from "esbuild";
import packageInfo from "../package.json" with { type: "json" };
import { buildClient, desktopExecutable } from "./build";
import { windowsLauncher } from "./windows";

if (Number(process.versions.node.split(".")[0]) < 26)
  throw new Error("打包本机版需要 Node.js 26 或以上。");
const main = resolve("test-results/desktop/launch.cjs");
const config = resolve("test-results/desktop/sea.json");
const windows = process.platform === "win32";
const output = windows
  ? resolve("test-results/desktop/launcher.exe")
  : desktopExecutable;
const { html, catalog } = await buildClient();
await mkdir("dist-app", { recursive: true });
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
const nodeLicense = resolve(dirname(process.execPath), "LICENSE");
notices.unshift(
  "Node.js " + process.version + "\n" + (await readFile(nodeLicense, "utf8")),
);
const page = html.toString("utf8");
const tag = '<template id="third-party-licenses">';
if (!page.includes(tag)) throw new Error("缺少第三方许可区域");
const licenses = notices
  .join("\n\n")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;");
const index = resolve("test-results/desktop/index.html");
const catalogFile = resolve("test-results/desktop/catalog.json");
await writeFile(catalogFile, JSON.stringify(catalog));
await writeFile(
  index,
  page.replace(tag, () => tag + licenses + "\n\n"),
);
await writeFile(
  config,
  JSON.stringify({
    main,
    output,
    assets: { "index.html": index, "catalog.json": catalogFile },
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
  await writeFile(desktopExecutable, launcher);
}
console.log("本机版已生成", desktopExecutable);

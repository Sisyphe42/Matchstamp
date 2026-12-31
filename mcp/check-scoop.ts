import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { chromium, expect } from "@playwright/test";
import packageInfo from "../package.json" with { type: "json" };
import {
  formatScoopManifest,
  scoopFile,
  scoopManifest,
} from "../scripts/scoop";
import { archiveName } from "./archive";
import { scoopManaged } from "./scoop";
import { host, originFor } from "./server";
import { availablePort, desktop, installClientPlugin } from "./test-host";
import { updatePath } from "./update-server";

if (process.platform !== "win32")
  throw new Error("Scoop 验收需要 Windows、PowerShell 7 与 Scoop 源码。");
const source = process.env.MATCHSTAMP_SCOOP_SOURCE
  ? resolve(process.env.MATCHSTAMP_SCOOP_SOURCE)
  : join(
      process.env.SCOOP || join(homedir(), "scoop"),
      "apps",
      "scoop",
      "current",
    );
assert.ok(
  existsSync(join(source, "bin", "scoop.ps1")),
  "请设置 MATCHSTAMP_SCOOP_SOURCE 指向 Scoop 源码目录",
);
const archive = archiveName("windows-x64");
const zip = await readFile(join("dist-release", archive));
const manifest = scoopManifest(zip);
assert.equal(
  await readFile(join("dist-release", scoopFile), "utf8"),
  formatScoopManifest(zip),
);
const run = promisify(execFile);
const [pwsh, git] = (
  await run(
    "pwsh.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "(Get-Process -Id $PID).Path; (Get-Command git.exe -ErrorAction Stop).Source",
    ],
    { windowsHide: true },
  )
).stdout
  .trim()
  .split(/\r?\n/);
const work = await mkdtemp(join(tmpdir(), "matchstamp-scoop-"));
const root = join(work, "test scoop");
const engine = join(root, "apps", "scoop", "current");
const installed = join(root, "apps", packageInfo.name);
const exe = join(installed, "current", manifest.bin);
const shim = join(root, "shims", manifest.bin);
const options = {
  cwd: work,
  windowsHide: true,
  timeout: 90_000,
  env: {
    SystemRoot: process.env.SystemRoot,
    ComSpec: process.env.ComSpec,
    PATHEXT: process.env.PATHEXT,
    PATH: [
      join(root, "shims"),
      dirname(git),
      join(process.env.SystemRoot!, "System32"),
      process.env.SystemRoot,
    ].join(";"),
    GIT_ALLOW_PROTOCOL: "file",
    TEMP: work,
    TMP: work,
    USERPROFILE: work,
    HOME: work,
    APPDATA: join(work, "roaming"),
    LOCALAPPDATA: join(work, "local"),
    XDG_CONFIG_HOME: join(work, "cfg"),
    SCOOP: root,
    SCOOP_GLOBAL: join(work, "global"),
    SCOOP_CACHE: join(work, "cache"),
    NO_PROXY: host,
  },
};
async function scoop(...args: string[]) {
  const { stdout, stderr } = await run(
    pwsh,
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-File",
      join(engine, "bin", "scoop.ps1"),
      ...args,
    ],
    options,
  );
  return stdout + stderr;
}

let version = "0.0.0";
let corrupt = false;
const server = createServer((req, res) => {
  const local = originFor((server.address() as { port: number }).port);
  if (req.url === "/" + scoopFile) {
    const data = structuredClone(manifest);
    data.version = version;
    data.architecture["64bit"].url = local + "/" + archive;
    if (corrupt) data.architecture["64bit"].hash = "0".repeat(64);
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  } else if (req.url === "/" + archive) {
    res.writeHead(200, {
      "Content-Type": "application/zip",
      "Content-Length": zip.length,
    });
    res.end(zip);
  } else res.writeHead(404).end();
});
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
let app: Awaited<ReturnType<typeof desktop>> | undefined;
process.env.MATCHSTAMP_AI_SETTINGS_DIR = work;
try {
  for (const name of ["bin", "lib", "libexec", "supporting", "buckets.json"])
    await cp(join(source, name), join(engine, name), { recursive: true });
  await mkdir(join(root, "shims"), { recursive: true });
  await writeFile(
    join(root, "config.json"),
    JSON.stringify({
      last_update: new Date(
        Date.now() - new Date().getTimezoneOffset() * 60_000,
      )
        .toISOString()
        .slice(0, -1),
      hold_update_until: String(new Date().getFullYear() + 1) + "-12-31",
      aria2_enabled: false,
      proxy: "none",
    }),
  );
  server.listen(0, host);
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const url = originFor(addr.port) + "/" + scoopFile;
  const port = await availablePort();
  const origin = originFor(port);
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(30_000);
  const profile = page.locator(".shell .profile");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const start = async () => {
    assert.ok(existsSync(shim) && scoopManaged(exe));
    assert.match(await scoop("which", "matchstamp"), /Matchstamp\.exe/i);
    const meta = JSON.parse(
      await readFile(join(installed, "current", "scoop-manifest.json"), "utf8"),
    );
    assert.equal(meta.version, version);
    app = await desktop(port, resolve("dist-plugins"), exe);
    assert.equal(
      (
        await fetch(origin + updatePath + "install", {
          method: "POST",
          headers: { Origin: origin, "X-Matchstamp-Update": "check" },
        })
      ).status,
      403,
    );
    await page.goto(origin);
    await expect(page.locator("html")).toHaveAttribute(
      "data-update-manager",
      "scoop",
    );
  };
  const stop = async () => {
    await page.goto("about:blank");
    await app!.stop();
    app = undefined;
  };
  await scoop("install", url);
  assert.ok(existsSync(shim));
  await assert.rejects(
    run(shim, ["--port", "0"], options),
    (error: { stderr?: string }) => !!error.stderr?.includes("65535"),
  );
  await start();
  const check = "**" + updatePath + "check";
  await page.route(check, (route) =>
    route.fulfill({ json: { version: "1000000.0.0", manager: "scoop" } }),
  );
  await button("检查更新").click();
  const dialog = page.getByRole("dialog", { name: "软件更新" });
  await expect(dialog).toContainText("发现新版本");
  await expect(dialog).toContainText("scoop update matchstamp");
  await expect(button("下载并安装")).toHaveCount(0);
  await button("完成").click();
  await installClientPlugin(page, origin);
  await button("退出演示").click();
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  await expect(profile).toContainText("我的档案");
  await stop();
  console.log("已确认独立安装、命令入口、受管更新与插件安装。");

  version = packageInfo.version;
  corrupt = true;
  const rejection = await scoop("update", "matchstamp").catch(
    (error: { stdout?: string; stderr?: string }) =>
      String(error.stdout) + error.stderr,
  );
  assert.match(rejection, /hash (?:check failed|mismatch)|doesn.t match/i);
  assert.equal(
    JSON.parse(
      await readFile(join(installed, "current", "scoop-manifest.json"), "utf8"),
    ).version,
    "0.0.0",
  );
  assert.ok(existsSync(exe) && !existsSync(join(installed, version)));
  corrupt = false;
  await scoop("update", "matchstamp");
  await start();
  await expect(profile).toContainText("我的档案", { timeout: 30_000 });
  await expect(button("日程")).toBeVisible();
  await stop();
  await scoop("uninstall", "matchstamp");
  assert.ok(!existsSync(shim) && !existsSync(installed));
  app = await desktop(port);
  await page.goto(origin);
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-update-manager",
    "scoop",
  );
  await expect(profile).toContainText("我的档案", { timeout: 30_000 });
  await expect(button("日程")).toBeVisible();
  console.log("错误摘要已拦截。升级、卸载和切回便携版后，档案与插件均保留。");
} finally {
  await app?.stop();
  await browser.close();
  server.closeAllConnections();
  server.close();
  await rm(work, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 300,
  });
}

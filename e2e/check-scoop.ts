import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { chromium, expect } from "@playwright/test";
import packageInfo from "../package.json" with { type: "json" };
import type { Vault } from "../src/storage";
import {
  formatScoopManifest,
  scoopFile,
  scoopManifest,
} from "../scripts/scoop";
import { desktopExecutable } from "../scripts/desktop/build";
import { archiveName } from "../distribution/archive";
import { scoopManaged } from "../mcp/scoop";
import { host, originFor } from "../mcp/server";
import { availablePort, desktop, installClientPlugin, waitForWorkspace } from "./test-host";
import { connectWebView, webViewTestEnv } from "./webview";
import { updatePath } from "../mcp/update-server";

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

const data = join(root, "persist", packageInfo.name, manifest.persist);
const webView = join(data, "WebView2");
const standalone = join(options.env.LOCALAPPDATA, "Matchstamp");

async function checkWindow(
  port: number,
  savedPort: number,
  phase: "fresh" | "upgraded" | "standalone",
) {
  const managed = phase !== "standalone";
  const upgraded = phase === "upgraded";
  if (managed)
    assert.equal(await realpath(join(dirname(exe), manifest.persist)), await realpath(data));
  const profile = managed ? webView : join(standalone, "WebView2");
  const child = spawn(managed ? exe : desktopExecutable, [
    "--port", String(port), "--plugin-dir", resolve("dist-plugins"),
  ], {
    windowsHide: true, cwd: work, stdio: "ignore",
    env: { ...options.env, ...webViewTestEnv },
  });
  const exit = once(child, "exit");
  let connection: Awaited<ReturnType<typeof connectWebView>> | undefined;
  try {
    connection = await connectWebView(profile, originFor(port));
    const { page } = connection;
    page.setDefaultTimeout(15000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator("html")).toHaveAttribute("data-desktop", "true");
    const directory = await page.locator("html").getAttribute("data-desktop-directory");
    assert.ok(directory);
    assert.equal(
      await realpath(decodeURIComponent(directory)),
      await realpath(managed ? data : standalone),
    );
    if (!managed) {
      await expect(page.locator("html")).not.toHaveAttribute("data-update-manager", "scoop");
      await expect(page.locator("[data-catalog-entry] button").first()).toBeVisible({ timeout: 30000 });
      assert.ok(existsSync(join(standalone, "WebView2")));
      assert.ok(!existsSync(join(standalone, "ai.json")));
      assert.ok(!existsSync(join(standalone, "browser-access.json")));
      return;
    }
    await expect(page.locator("html")).toHaveAttribute("data-update-manager", "scoop");
    const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
    if (upgraded) {
      await waitForWorkspace(page);
      await expect(page.locator(".shell .profile")).toContainText("我的档案");
      await expect(button("日程")).toBeVisible();
    } else {
      await installClientPlugin(page, originFor(port));
      await button("退出演示").click();
      await expect(page.locator(".local")).toHaveText("已保存到本地");
    }
    await button("资料与设置").click();
    await button("软件设置").click();
    await expect(page.locator(".desktopDirectory")).toHaveText(await realpath(data));
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          async writeText(value: string) {
            document.documentElement.dataset.copiedPath = value;
          },
        },
      });
    });
    await button("复制路径").click();
    await expect(page.locator("html")).toHaveAttribute("data-copied-path", await realpath(data));
    await expect(page.locator("[data-plugin-entry]")).toHaveCount(1);
    const accessPort = page.getByLabel("访问端口");
    if (!upgraded) {
      await accessPort.fill(String(savedPort));
      await page.locator(".browserAccess").getByRole("button", { name: "应用", exact: true }).click();
      await expect.poll(() => existsSync(join(data, "browser-access.json"))).toBe(true);
    }
    await expect(accessPort).toHaveValue(String(savedPort));
    await button("模型设置").click();
    const dialog = page.getByRole("dialog", { name: "模型设置" });
    const model = dialog.getByLabel("模型 ID");
    if (upgraded) {
      await expect(model).toHaveValue("local-test");
    } else {
      await dialog.getByLabel("接口地址").fill(originFor(savedPort) + "/v1");
      await model.fill("local-test");
      await button("保存配置").click();
      await expect(dialog).toHaveCount(0);
    }
    assert.ok(existsSync(join(data, "ai.json")));
    assert.ok(existsSync(webView));
    assert.equal(existsSync(standalone), false);
  } finally {
    child.kill();
    await exit;
    const browser = connection?.browser;
    if (browser)
      await expect.poll(() => browser.isConnected(), { timeout: 15000 }).toBe(false);
  }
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
  const historical: Vault = JSON.parse(
    await readFile("tests/fixtures/vault-0.1.0.json", "utf8"),
  );
  const oldPage = await browser.newPage({ reducedMotion: "reduce" });
  const legacyAddress = origin + "/previous";
  await oldPage.route(legacyAddress, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await oldPage.goto(legacyAddress);
  await oldPage.evaluate(async (snapshot) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("keyval-store", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("keyval");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("keyval", "readwrite");
        tx.objectStore("keyval").put(snapshot, "inkarchive.v1");
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => reject(tx.error);
      };
    });
  }, historical);
  await oldPage.goto("about:blank");
  const checkHistorical = async () => {
    await oldPage.goto(origin);
    await waitForWorkspace(oldPage);
    await expect(oldPage.locator(".shell .profile")).toContainText(
      historical.profiles[0].name,
    );
    const stored = await oldPage.evaluate(
      () =>
        new Promise<Vault>((resolve, reject) => {
          const request = indexedDB.open("keyval-store");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const read = db
              .transaction("keyval")
              .objectStore("keyval")
              .get("inkarchive.v1");
            read.onsuccess = () => resolve(read.result);
            read.onerror = () => reject(read.error);
            db.close();
          };
        }),
    );
    assert.equal(stored.schemaVersion, 2);
    assert.equal(stored.current, historical.current);
    assert.deepEqual(stored.profiles, historical.profiles);
    return stored;
  };
  await scoop("install", url);
  assert.ok(existsSync(shim));
  await assert.rejects(
    run(shim, ["--no-open", "--port", "0"], options),
    { code: 1, stdout: "", stderr: "" },
  );
  const savedPort = await availablePort();
  await checkWindow(port, savedPort, "fresh");
  console.log("Scoop 桌面窗口已将档案、插件、缓存和两项配置写入持久目录。");
  await start();
  const migrated = await checkHistorical();
  assert.equal(migrated.rev, historical.rev + 1);
  await expect(oldPage.getByLabel("缺少游戏插件")).toBeVisible();
  await oldPage.getByRole("button", { name: "前往插件管理安装" }).click();
  await oldPage.locator("[data-catalog-entry] button").first().click();
  const install = oldPage.getByRole("dialog", { name: "审查并安装插件" });
  await expect(install.getByRole("checkbox")).toHaveCount(0);
  await install.getByRole("button", { name: "确认安装" }).click();
  await expect(
    oldPage.getByRole("button", { name: "日程", exact: true }),
  ).toBeVisible({ timeout: 30_000 });
  await oldPage.goto("about:blank");
  console.log("Scoop 首次启动识别同一浏览器中的旧档案，插件缺失时数据完好。");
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
  await checkWindow(port, savedPort, "upgraded");
  console.log("升级后从同一持久目录恢复桌面档案、插件和配置。");
  await start();
  const upgraded = await checkHistorical();
  await expect(
    oldPage.getByRole("button", { name: "日程", exact: true }),
  ).toBeVisible();
  await oldPage.goto("about:blank");
  await expect(profile).toContainText("我的档案", { timeout: 30_000 });
  await expect(button("日程")).toBeVisible();
  await stop();
  await scoop("uninstall", "matchstamp");
  assert.ok(!existsSync(shim) && !existsSync(installed));
  assert.ok(existsSync(webView) && existsSync(join(data, "ai.json")));
  assert.equal(existsSync(standalone), false);
  await checkWindow(port, savedPort, "standalone");
  console.log("普通桌面包使用独立的本机目录，无 Scoop 档案、插件或配置。");
  app = await desktop(port);
  assert.deepEqual(await checkHistorical(), upgraded);
  await page.goto(origin);
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-update-manager",
    "scoop",
  );
  await expect(profile).toContainText("我的档案", { timeout: 30_000 });
  await expect(button("日程")).toBeVisible();
  console.log("错误摘要已拦截。升级、卸载和切回普通包后，同源浏览器的档案与插件均保留。");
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

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { build, transform } from "esbuild";
import { build as buildPage } from "vite";
import packageInfo from "../package.json" with { type: "json" };
import { packPluginPackage, unpackPluginPackage } from "../sdk/v3";
import { archiveName } from "../distribution/archive";
import { desktopExecutable, readCatalog } from "../scripts/desktop/build";
import { desktopTarget, releaseMarker } from "../distribution/platform";
import { originFor } from "../mcp/server";
import { availablePort, installClientPlugin } from "./test-host";

if (process.platform !== "win32" && process.platform !== "darwin") {
  console.log("此平台不提供桌面更新。");
  process.exit(0);
}

const target = desktopTarget(
  process.platform === "win32" ? "windows" : "macos",
  process.arch,
);
const oldVersion = "0.0.0-dev";
const work = await mkdtemp(join(tmpdir(), "matchstamp-upgrade-"));
const path = (file: string) => join(work, file);
const exe = path(basename(desktopExecutable));
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

async function previousCatalog() {
  const catalog = await readCatalog();
  await mkdir(path("plugins"));
  for (const item of catalog) {
    const source = await unpackPluginPackage(
      await readFile(join("dist-plugins", item.file)),
    );
    assert.ok(source.manifest.apiVersion === 3);
    const { compatibility: _, ...manifest } = source.manifest;
    const entry = await transform(source.files[manifest.entry], {
      format: "cjs",
      minify: true,
      target: "es2022",
    });
    const script =
      "const original=(()=>{const module={exports:{}};" +
      entry.code +
      "\nreturn module.exports.default;})();\nexport default {...original,manifest:" +
      JSON.stringify(manifest) +
      "};";
    const pkg = await packPluginPackage(manifest, {
      ...source.files,
      [manifest.entry]: new TextEncoder().encode(script),
    });
    await writeFile(join(path("plugins"), item.file), pkg.bytes);
    item.bytes = pkg.bytes.byteLength;
    item.sha256 = pkg.sha256;
  }
  await writeFile(path("catalog.json"), JSON.stringify(catalog));
  return catalog;
}

async function preparePrevious() {
  const old = { ...packageInfo, version: oldVersion };
  const config = JSON.parse(
    await readFile("test-results/desktop/sea.json", "utf8"),
  );
  config.main = path("previous.cjs");
  config.executable = process.execPath;
  config.output = exe;
  config.assets["release.json"] = path("old.json");
  config.assets["index.html"] = path("page/index.html");
  config.assets["catalog.json"] = path("catalog.json");
  const catalog = await previousCatalog();
  await writeFile(
    config.assets["release.json"],
    releaseMarker(target, oldVersion),
  );
  await buildPage({
    mode: "client",
    logLevel: "warn",
    build: { outDir: path("page"), emptyOutDir: false },
    define: {
      __MATCHSTAMP_UPDATES__: "true",
      "import.meta.env.APP_VERSION": JSON.stringify(oldVersion),
      "import.meta.env.PLUGIN_CATALOG": JSON.stringify(catalog),
    },
  });
  await build({
    entryPoints: ["mcp/desktop.ts"],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node26",
    define: { "import.meta.env": "undefined" },
    banner: { js: await readFile("e2e/check-update-source.cjs", "utf8") },
    outfile: config.main,
    plugins: [
      {
        name: "previous-release",
        setup(bundler) {
          bundler.onLoad({ filter: /package\.json$/ }, (args) => {
            if (args.path === resolve("package.json"))
              return { contents: JSON.stringify(old), loader: "json" };
          });
        },
      },
    ],
  });
  await writeFile(path("sea.json"), JSON.stringify(config));
  execFileSync(process.execPath, ["--build-sea", path("sea.json")]);
  if (process.platform === "darwin") {
    await chmod(exe, 0o755);
    execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", exe]);
  }
}

async function prepareRelease() {
  const version = packageInfo.version;
  const name = archiveName(target);
  const bytes = await readFile(join("dist-release", name));
  const sums = Buffer.from(digest(bytes) + "  " + name + "\n");
  const asset = (file: string, data: Buffer) => ({
    name: file,
    state: "uploaded",
    size: data.length,
    digest: "sha256:" + digest(data),
  });
  const prerelease = version.split("+")[0].includes("-");
  await writeFile(
    path("latest.json"),
    JSON.stringify({
      draft: false,
      prerelease,
      tag_name: "v" + version,
      assets: [asset(name, bytes), asset("SHA256SUMS.txt", sums)],
    }),
  );
  await writeFile(path("asset.zip"), bytes);
  await writeFile(path("SHA256SUMS.txt"), sums);
  return prerelease;
}

async function exerciseUpgrade() {
  await preparePrevious();
  const prerelease = await prepareRelease();
  const old = digest(await readFile(exe));
  const port = await availablePort();
  const origin = originFor(port);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const app = spawn(
    exe,
    ["--no-open", "--port", String(port), "--plugin-dir", path("plugins")],
    {
      stdio: ["ignore", "pipe", "inherit"],
      windowsHide: true,
      env: { ...process.env, MATCHSTAMP_TEST_HEADLESS: "1", MATCHSTAMP_AI_SETTINGS_DIR: work },
    },
  );
  const exit = once(app, "exit");
  try {
    await once(app.stdout, "data", { signal: AbortSignal.timeout(20000) });
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(45_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true }).first();
    const dialog = page.getByRole("dialog", { name: "软件更新" });
    await page.goto(origin);
    await expect(button("退出本机程序")).toHaveCount(0);
    await button("检查更新").click();
    await expect(dialog).toContainText("当前版本 v" + oldVersion);
    if (prerelease) {
      await expect(dialog).toContainText("无法识别稳定版");
      await expect(button("下载并安装")).toHaveCount(0);
      console.log("预发布版已排除在稳定更新之外。");
      return;
    }
    const found = "发现新版本 v" + packageInfo.version;
    await expect(dialog).toContainText(found);
    await page.keyboard.press("Escape");
    assert.equal(existsSync(path("child.pid")), false);
    await page.setViewportSize({ width: 360, height: 780 });
    await writeFile(path("pause-download"), "");
    await button("检查更新").click();
    await expect(dialog).toContainText(found);
    const before = await dialog.boundingBox();
    await button("下载并安装").click();
    await expect(dialog.getByRole("progressbar")).toHaveAttribute(
      "value",
      "50",
    );
    assert.deepEqual(await dialog.boundingBox(), before);
    await button("取消下载").click();
    await expect(dialog).toHaveCount(0);
    assert.equal(digest(await readFile(exe)), old);
    assert.equal(existsSync(path("child.pid")), false);
    await unlink(path("pause-download"));
    await page.setViewportSize({ width: 1280, height: 820 });
    const stagedModule = page.waitForResponse(
      (res) =>
        res.request().method() === "GET" &&
        res.url().startsWith(origin + "/__matchstamp/plugins/bundle/"),
    );
    await installClientPlugin(page, origin);
    const moduleURL = (await stagedModule).url();
    await button("退出演示").click();
    await expect(page.locator(".local")).toHaveText("已保存到本地");
    await button("资料与设置").click();
    await button("软件设置").click();
    await expect(page.locator(".settingsVersionBadge")).toHaveText(
      "v" + oldVersion,
    );

    await writeFile(path("refuse-port"), "");
    await button("检查更新").click();
    await expect(dialog).toContainText(found);
    const size = await dialog.boundingBox();
    await button("下载并安装").click();
    await expect(dialog).toContainText("已恢复旧版", { timeout: 60_000 });
    assert.deepEqual(await dialog.boundingBox(), size);
    assert.equal(digest(await readFile(exe)), old);
    assert.equal((await fetch(origin)).status, 200);
    const restored = await fetch(moduleURL);
    await restored.body?.cancel();
    assert.equal(restored.status, 200, "回滚后旧版应继续提供插件资源");
    await unlink(path("refuse-port"));
    await unlink(path("child.pid"));

    await button("重新检查").click();
    await expect(dialog).toContainText(found);
    const loaded = page.waitForEvent("load", { timeout: 60_000 });
    await button("下载并安装").click();
    await loaded;
    assert.equal(new URL(page.url()).origin, origin);
    await expect(page.locator(".shell .profile")).toContainText("我的档案", {
      timeout: 30_000,
    });
    const [plugin] = await readCatalog();
    await expect(
      page.locator("#matchstamp-plugin-style-" + plugin.id),
    ).toHaveCount(1);
    if (!(await page.locator(".settingsVersionBadge").isVisible())) {
      await button("资料与设置").click();
      await button("软件设置").click();
    }
    await expect(page.locator(".settingsVersionBadge")).toHaveText(
      "v" + packageInfo.version,
    );
    assert.equal(
      digest(await readFile(exe)),
      digest(await readFile(desktopExecutable)),
    );
    await expect.poll(() => app.exitCode, { timeout: 15_000 }).toBe(0);
    await expect
      .poll(() => existsSync(path("." + basename(exe) + ".update")), {
        timeout: 15_000,
      })
      .toBe(false);
    const language = page.locator("#app-language");
    await language.selectOption("en");
    await expect(button("Quit desktop app")).toBeVisible();
    await expect(button("Check for updates")).toBeVisible();
    await language.selectOption("zh-CN");
    const quit = button("退出本机程序");
    await expect(quit).toBeVisible();
    const denied = await fetch(origin + "/__matchstamp/updates/quit", {
      method: "POST",
      headers: { Origin: origin, "X-Matchstamp-Update": "stale" },
    });
    assert.equal(denied.status, 403);
    page.once("dialog", (dialog) => dialog.dismiss());
    await quit.click();
    assert.equal((await fetch(origin)).status, 200);
    page.once("dialog", (dialog) => dialog.accept());
    await quit.click();
    await expect(
      page.getByRole("dialog", { name: "已退出本机程序" }),
    ).toBeVisible();
    await expect
      .poll(() =>
        fetch(origin).then(
          () => false,
          () => true,
        ),
      )
      .toBe(true);
    assert.deepEqual(problems, []);
    console.log(
      "桌面更新通过，已验证取消、交接失败回滚、原端口重启、程序一致性、档案与插件保留及后台退出。",
    );
  } finally {
    await browser.close();
    if (app.exitCode === null && !app.signalCode) app.kill();
    await exit;
    if (existsSync(path("child.pid"))) {
      const pid = Number(await readFile(path("child.pid"), "utf8"));
      if (Number.isSafeInteger(pid) && pid > 0) {
        try {
          process.kill(pid);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
        }
      }
    }
  }
}

try {
  await exerciseUpgrade();
} finally {
  await rm(work, {
    recursive: true,
    force: true,
    maxRetries: 20,
    retryDelay: 100,
  });
}

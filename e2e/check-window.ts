import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { chromium, expect } from "@playwright/test";
import packageInfo from "../package.json" with { type: "json" };
import { packPluginPackage, vaultSchemaVersion } from "../sdk/v3";
import {
  availablePort,
  desktop,
  installClientPlugin,
  waitForWorkspace,
} from "./test-host";

const windows = process.platform === "win32";
const {
  values: { online },
} = parseArgs({
  options: { online: { type: "boolean", default: false } },
});
if (online && !windows) throw new Error("联网窗口验收需要 Windows WebView2。");
const work = await mkdtemp(join(tmpdir(), "matchstamp-window-"));
process.env.MATCHSTAMP_AI_SETTINGS_DIR = work;
process.env.MATCHSTAMP_DESKTOP_DIR = work;
const port = await availablePort();
const debug = ["http:", "", "127.0.0.1:" + port].join("/");
const app = await desktop(0, online ? null : undefined);
const dir = resolve("test-results/desktop");
const shell = spawn(
  join(dir, windows ? "Matchstamp.Window.exe" : "Matchstamp.Window"),
  [],
  {
    windowsHide: true,
    cwd: dir,
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=" + port,
    },
  },
);
const done = once(shell, "exit");
const output = createInterface({ input: shell.stdout });
async function request(command: string) {
  const response = once(output, "line", { signal: AbortSignal.timeout(45000) });
  shell.stdin.write(command + "\n");
  return (await response)[0] as string;
}
async function checkTray(status: string) {
  await expect
    .poll(() => request("tray"), { timeout: 15000 })
    .toBe("tray v" + packageInfo.version + " " + status + " 184x128");
}
try {
  expect(
    await request([app.origin + "/", work, packageInfo.version].join("\n")),
  ).toBe("ready");
  await checkTray("0 zh-CN system normal");
  shell.stdin.write("open\n");
  if (windows) {
    const browser = await chromium.connectOverCDP(debug);
    const page = browser.contexts()[0].pages()[0];
    const bounds = await page.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      availableWidth: screen.availWidth,
      availableHeight: screen.availHeight,
    }));
    expect(bounds.width).toBeGreaterThanOrEqual(bounds.availableWidth * 0.92 - 40);
    expect(bounds.height).toBeGreaterThanOrEqual(bounds.availableHeight * 0.92 - 72);
    expect(bounds.width).toBeLessThanOrEqual(bounds.availableWidth);
    expect(bounds.height).toBeLessThanOrEqual(bounds.availableHeight);
    await page.setViewportSize({ width: 1280, height: 800 });
    await installClientPlugin(page, app.origin, online);
    await page.waitForFunction(
      () =>
        (
          window as Window & { matchstampCanClose?: () => boolean }
        ).matchstampCanClose?.(),
      undefined,
      { timeout: 30000 },
    );
    await page.evaluate(() => localStorage.setItem("verification", "saved"));
    await checkTray("1 zh-CN system normal");
    shell.stdin.write("open\n");
    await page
      .getByRole("button", { name: "资料与设置", exact: true })
      .first()
      .click();
    await page.getByRole("button", { name: "游戏设置", exact: true }).first().click();
    const pluginLanguage = page.locator("#splatoon3-language");
    const schedule = page.locator('[data-guide="nav-rotations"]').first();
    const settingsUrl = page.url();
    await pluginLanguage.selectOption("en");
    await expect(schedule).toHaveAccessibleName("Schedules");
    await expect(page.getByRole("button", { name: "Splatoon 3 basics" })).toBeVisible();
    await expect(page.locator(".gameSettings")).toContainText("media items");
    await expect(page.locator(".toolbar h1")).toHaveText("资料与设置");
    await expect(page).toHaveURL(settingsUrl);
    await pluginLanguage.selectOption("ja");
    await expect(schedule).toHaveAccessibleName("スケジュール");
    await expect(page.locator(".gameSettings")).toContainText("メディア");
    await pluginLanguage.selectOption("zh-CN");
    await expect(schedule).toHaveAccessibleName("日程");
    await page
      .getByRole("button", { name: "软件设置", exact: true })
      .first()
      .click();
    const custom = await packPluginPackage(
      {
        id: "tray-sample",
        name: "托盘验收",
        version: "1.0.0",
        apiVersion: 3,
        runtime: "sandbox",
        entry: "index.html",
        permissions: [],
        compatibility: {
          minHost: "1.0.0",
          vaultVersions: [vaultSchemaVersion],
        },
      },
      { "index.html": new TextEncoder().encode("<p>sample</p>") },
    );
    await page.getByLabel("选择 .mspkg 插件包").setInputFiles({
      name: "tray-sample.mspkg",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(custom.bytes),
    });
    await page.getByRole("button", { name: "确认安装" }).click();
    await expect(page.locator("[data-plugin-entry]")).toHaveCount(2);
    await page.getByRole("button", { name: "深色", exact: true }).click();
    const appSettingsUrl = page.url();
    await page.locator("#app-language").selectOption("en");
    await expect(page.locator(".toolbar h1")).toHaveText("Settings");
    await expect(page.locator(".settingsNav button")).toHaveText([
      "Profile", "Game settings", "App settings",
    ]);
    await expect(page.locator("#app-language")).toHaveAccessibleName("App language");
    await expect(schedule).toHaveAccessibleName("日程");
    await expect(page).toHaveURL(appSettingsUrl);
    await checkTray("2 en dark normal");
  }
  expect(await request("light")).toBe("light");
  await checkTray(
    windows ? "2 en dark lightweight" : "0 zh-CN system lightweight",
  );
  if (windows)
    await expect
      .poll(
        async () =>
          fetch(debug + "/json/list").then(
            () => false,
            () => true,
          ),
        { timeout: 15000 },
      )
      .toBe(true);
  expect(await request("open")).toBe("ready");
  if (windows) {
    const browser = await chromium.connectOverCDP(debug);
    const page = browser.contexts()[0].pages()[0];
    await waitForWorkspace(page);
    expect(
      await page.evaluate(() => localStorage.getItem("verification")),
    ).toBe("saved");
    await checkTray("2 en dark normal");
    shell.stdin.write("open\n");
    await page
      .getByRole("button", { name: "Settings", exact: true })
      .first()
      .click();
    await page
      .getByRole("button", { name: "App settings", exact: true })
      .first()
      .click();
    await page.locator("#app-language").selectOption("zh-CN");
    await page.getByRole("button", { name: "浅色", exact: true }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "移除插件 托盘验收" }).click();
    await expect(page.locator("[data-plugin-entry]")).toHaveCount(1);
    await checkTray("1 zh-CN light normal");
    shell.stdin.write("open\n");
    page.once("dialog", (dialog) => dialog.accept());
    await page
      .getByRole("button", { name: /^移除插件 / })
      .first()
      .click();
    await expect(page.locator("[data-plugin-entry]")).toHaveCount(0);
    await checkTray("0 zh-CN light normal");
  } else {
    await checkTray("0 zh-CN system normal");
  }
  shell.stdin.write("exit\n");
  await expect.poll(() => shell.exitCode, { timeout: 15000 }).toBe(0);
  console.log("独立窗口、托盘版本与插件数量、主题、轻量模式和重新打开通过。");
} finally {
  if (shell.exitCode === null) shell.kill();
  await done;
  await app.stop();
  await rm(work, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 250,
  });
}

import assert from "node:assert/strict";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import { catalogPath, type CatalogEntry } from "../src/host/registry/catalog";
import { packPluginPackage, unpackPluginPackage } from "../sdk/v3";
import { desktop, installClientPlugin, waitForWorkspace } from "./test-host";

const work = await mkdtemp(join(tmpdir(), "matchstamp-client-"));
const [item]: CatalogEntry[] = JSON.parse(
  await readFile("test-results/desktop/catalog.json", "utf8"),
);
const original = resolve("dist-plugins", item.file);
const local = join(work, item.file);
process.env.MATCHSTAMP_AI_SETTINGS_DIR = work;

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
let app: Awaited<ReturnType<typeof desktop>> | undefined;
const errors: string[] = [];
let downloads = 0;
function observe(page: Page) {
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === catalogPath) downloads++;
    if (/^https?:/.test(url.protocol) && url.origin !== app?.origin) {
      errors.push("意外的外部请求 " + url.host);
    }
  });
}
async function checkWidth(page: Page) {
  const excess = await page.evaluate(() =>
    Math.max(
      ...[
        document.documentElement,
        ...document.querySelectorAll(".settingsCard, dialog[open], .sheetBody"),
      ].map((node) => node.scrollWidth - node.clientWidth),
    ),
  );
  assert.ok(excess <= 1, "页面横向溢出 " + excess);
}

try {
  app = await desktop(0, work);
  const { origin } = app;
  const context = await browser.newContext({
    colorScheme: "dark",
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 820 },
  });
  const page = await context.newPage();
  observe(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const download = page.locator("[data-catalog-entry] button").first();
  const review = page.getByRole("dialog", { name: "审查并安装插件" });
  const profile = page.locator(".shell .profile");
  const status = page.locator(".local");
  const row = page.locator(`[data-plugin-entry="${item.id}"]`);
  const style = page.locator(`#matchstamp-plugin-style-${item.id}`);
  const openManager = async () => {
    await button("资料与设置").click();
    await button("软件设置").click();
    await expect(page.locator("#runtime-plugins")).toBeVisible();
  };
  const disabled = () => fetch(origin + "/mcp").then((r) => r.status);
  await page.goto(origin);
  await expect(download).toBeVisible();
  assert.equal(downloads, 0);
  assert.equal(await disabled(), 404);
  await expect(page.locator(".pluginSetup")).toContainText(item.name);
  await expect(style).toHaveCount(0);
  await checkWidth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await button("切换到浅色模式").click();
  await checkWidth(page);
  const position = await button("添加游戏").boundingBox();
  await writeFile(local, "invalid");
  const language = page.locator("#app-language");
  await language.selectOption("en");
  await download.click();
  await expect(page.getByRole("alert")).toContainText("Plugin verification failed");
  await language.selectOption("zh-CN");
  await expect(page.getByRole("alert")).toContainText("校验失败");
  await expect(review).toHaveCount(0);
  assert.deepEqual(await button("添加游戏").boundingBox(), position);
  await copyFile(original, local);
  await download.click();
  await expect(review).toBeVisible();
  await expect(review).toContainText("与软件内置清单一致");
  await expect(review).toContainText(item.sha256);
  await expect(button("确认安装")).toBeEnabled();
  await expect(review).toContainText("读取对局");
  await expect(review.getByText(/records:read/)).toBeHidden();
  await review.getByText("校验详情").click();
  await expect(review.getByText(item.sha256)).toBeVisible();
  await checkWidth(page);
  await button("取消").click();
  const upload = page.getByLabel("选择 .mspkg 插件包");
  await upload.setInputFiles(original);
  await expect(review).toContainText("与软件内置清单一致", { timeout: 30_000 });
  await expect(review.getByRole("checkbox")).toHaveCount(0);
  await button("取消").click();

  const { manifest } = await unpackPluginPackage(await readFile(original));
  assert.ok(manifest.apiVersion === 3 && manifest.runtime === "module");
  const replacement = await packPluginPackage(
    { ...manifest, permissions: [] },
    { [manifest.entry]: new TextEncoder().encode(
      "export default {manifest:" + JSON.stringify(manifest) + "}",
    ) },
  );
  await upload.setInputFiles({
    name: item.file,
    mimeType: "application/octet-stream",
    buffer: Buffer.from(replacement.bytes),
  });
  await expect(review).toContainText("无法验证发布者身份");
  await expect(button("确认安装")).toBeDisabled();
  await review.getByRole("checkbox").check();
  await button("确认安装").click();
  await expect(review).toContainText("权限或联网声明与插件包不一致");
  await expect(style).toHaveCount(0);
  await button("取消").click();
  await page.reload();
  await expect(download).toBeVisible();
  assert.equal(downloads, 2);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.transaction.db.name === "matchstamp-plugins") {
        IDBObjectStore.prototype.put = put;
        throw new DOMException("Full", "QuotaExceededError");
      }
      return put.apply(this, args);
    };
  });
  await download.click();
  await expect(review.getByRole("checkbox")).toHaveCount(0);
  const cleanup = page.waitForResponse(
    (res) =>
      res.request().method() === "DELETE" &&
      new URL(res.url()).pathname.endsWith("/bundle/" + item.id),
  );
  await button("确认安装").click();
  await expect(review).toContainText("浏览器存储空间不足", { timeout: 30_000 });
  assert.ok((await cleanup).ok());
  await expect(style).toHaveCount(0);
  await button("取消").click();
  await page.reload();
  await expect(download).toBeVisible();
  assert.equal(downloads, 3);
  await page.setViewportSize({ width: 1280, height: 820 });
  await installClientPlugin(page, origin);
  await expect(profile).toContainText("演示档案");
  await expect(profile).toContainText("112 条记录");
  await expect(style).toHaveCount(1);
  await expect(button("日程")).toBeVisible();
  assert.equal(await disabled(), 404);
  await button("退出演示").click();
  await expect(status).toHaveText("已保存到本地");
  await expect(profile).toContainText("我的档案");
  await page.goto("about:blank");
  await app.stop();
  await rm(local);
  app = await desktop(Number(new URL(origin).port), work);
  await page.goto(origin);
  await waitForWorkspace(page);
  await expect(profile).toContainText("我的档案");
  await expect(button("日程")).toBeVisible();
  assert.equal(downloads, 4);
  await openManager();
  await expect(row).toContainText("发行版");
  await expect(download).toHaveCount(0);
  await row.getByRole("button", { name: "检查更新 " + item.name }).click();
  await expect(
    page.getByText(item.name + " 暂无适用于此客户端的新版。"),
  ).toBeVisible();
  assert.equal(downloads, 4);
  page.once("dialog", (dialog) => dialog.accept());
  await button("移除插件 " + item.name).click();
  await expect(row).toHaveCount(0);
  await expect(status).toHaveText("已保存到本地");
  await button("总览").click();
  await expect(page.getByLabel("缺少游戏插件")).toContainText(
    "保留记录 112 条",
  );
  await expect(button("备份 演示档案")).toBeVisible();
  await page.reload();
  await waitForWorkspace(page);
  await expect(page.getByLabel("缺少游戏插件")).toBeVisible();
  await expect(style).toHaveCount(0);
  await expect(button("日程")).toHaveCount(0);
  assert.equal(downloads, 4);
  await button("前往插件管理安装").click();
  await expect(page.locator("#runtime-mcp")).toContainText(
    "当前档案缺少游戏插件",
  );
  await expect(page.getByText("需要 Matchstamp 本机版")).toHaveCount(0);
  await expect(button("开启 MCP")).toHaveCount(0);
  await copyFile(original, local);
  await download.click();
  await expect(review.getByRole("checkbox")).toHaveCount(0);
  await button("确认安装").click();
  await expect(button("日程")).toBeVisible({ timeout: 30_000 });
  await expect(profile).toContainText("我的档案");
  await expect(style).toHaveCount(1);

  const custom = await browser.newPage({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  observe(custom);
  await custom.goto(origin);
  await custom.getByRole("button", { name: "添加游戏", exact: true }).click();
  await custom.getByLabel("游戏名称", { exact: true }).fill("本机测试");
  await custom.getByRole("button", { name: "创建并切换" }).click();
  await expect(custom.locator(".local")).toHaveText("已保存到本地");
  await custom.reload();
  await waitForWorkspace(custom);
  await expect(custom.locator(".gameButton")).toHaveAttribute(
    "title",
    "本机测试",
  );
  await expect(
    custom.locator(".pluginSetup, [aria-label='缺少游戏插件']"),
  ).toHaveCount(0);
  await custom.getByRole("button", { name: "切换游戏", exact: true }).click();
  await expect(custom.locator(".gameCard")).toHaveCount(1);
  assert.equal(downloads, 5);
  assert.deepEqual(errors, []);
  console.log(
    "通过客户端首次使用、校验失败、取消、存储不足回滚、安装、重启、移除、重装和独立自建游戏。",
  );
} finally {
  await browser.close();
  await app?.stop();
  await rm(work, { recursive: true, force: true });
}

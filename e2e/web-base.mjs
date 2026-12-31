import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { tsImport } from "tsx/esm/api";

const { distribution } = JSON.parse(readFileSync("package.json", "utf8"));
const id = distribution.plugins[0];
const { name, version } = JSON.parse(
  readFileSync(resolve("plugins", id, "plugin.json"), "utf8"),
);
const file = resolve("dist-plugins", id + "-" + version + ".mspkg");
const url = ["https:", "", "matchstamp.invalid", ""].join("/");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const problems = [];
  const original = readFileSync("dist-web-base/index.html", "utf8").slice(
    0,
    4096,
  );
  let header = original;
  let checks = 0;
  let visits = 0;
  page.on("pageerror", (e) => problems.push(e.message));
  await page.route("**/*", (route) => {
    const req = route.request();
    if (req.url() === url && req.resourceType() === "document") {
      visits++;
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        path: "dist-web-base/index.html",
      });
    }
    if (req.url() === url && req.resourceType() === "fetch") {
      checks++;
      expect(req.headers().range).toBe("bytes=0-4095");
      expect(req.headers().cookie).toBeUndefined();
      expect(req.headers().referer).toBeUndefined();
      return route.fulfill({
        status: 206,
        contentType: "text/html",
        body: header,
      });
    }
    if (req.url().startsWith("blob:")) return route.continue();
    problems.push(new URL(req.url()).pathname);
    return route.abort();
  });
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  await page.goto(url);
  await expect(page.locator(".pluginSetup")).toBeVisible();
  await expect(page.locator("[data-catalog-entry]")).toHaveCount(0);
  await expect(page.locator(".pluginSetup")).not.toContainText(name);
  await expect(page.locator(".pluginSetup")).toContainText("自动清理");
  expect(checks).toBe(0);
  await button("检查更新").click();
  const update = page.getByRole("dialog", { name: "软件更新" });
  await expect(update).toContainText("已是最新版本");
  const size = await update.boundingBox();
  await button("完成").click();
  header = original.replace("web-base@", "web@");
  await button("检查更新").click();
  await expect(update).toContainText("版本标识不匹配");
  expect(await update.boundingBox()).toEqual(size);
  header = original.replace(/web-base@[^"]+/, "web-base@99999.0.0");
  await button("重新检查").click();
  await expect(update).toContainText("发现新版本 v99999.0.0");
  await expect(button("下载并安装")).toHaveCount(0);
  expect(await update.boundingBox()).toEqual(size);
  await page.keyboard.press("Escape");
  await expect(update).toHaveCount(0);
  expect(visits).toBe(1);
  expect(checks).toBe(3);
  await button("其他安装方式").click();
  await expect(page.getByLabel("本机插件目录路径")).toHaveCount(0);
  await page.getByLabel("选择 .mspkg 插件包").setInputFiles(file);
  const review = page.getByRole("dialog", { name: "审查并安装插件" });
  await expect(review).toContainText(name, { timeout: 30000 });
  await expect(button("确认安装")).toBeDisabled();
  await review.getByRole("checkbox").check();
  await button("确认安装").click();
  const profile = page.locator(".profile");
  await expect(profile).toContainText("112 条记录", { timeout: 30000 });
  await page.reload();
  await expect(profile).toContainText("112 条记录", { timeout: 30000 });
  await expect(page.locator("#matchstamp-plugin-style-" + id)).toHaveCount(1);
  await button("资料与设置").click();
  await button("软件设置").click();
  await expect(
    page.getByRole("region", { name: "网页版功能与限制" }),
  ).toBeVisible();
  await expect(page.locator("[data-plugin-entry]")).toContainText("本地上传");
  await expect(button("开启 MCP")).toHaveCount(0);
  await expect(button("连接内置 AI")).toHaveCount(0);
  await button("检查更新").click();
  await expect(update).toContainText("发现新版本");
  await Promise.all([page.waitForEvent("load"), button("刷新并更新").click()]);
  await expect(profile).toContainText("112 条记录", { timeout: 30000 });
  await expect(page.locator("#matchstamp-plugin-style-" + id)).toHaveCount(1);
  expect(visits).toBe(3);
  expect(checks).toBe(4);
  if (!(await button("移除插件 " + name).isVisible())) {
    await button("资料与设置").click();
    await button("软件设置").click();
  }
  await checkSourceUpdate(page);
  page.once("dialog", (dialog) => dialog.accept());
  await button("移除插件 " + name).click();
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  await page.reload();
  await expect(page.getByLabel("缺少游戏插件")).toContainText(
    "保留记录 112 条",
  );
  await expect(page.locator("#matchstamp-plugin-style-" + id)).toHaveCount(0);
  expect(problems).toEqual([]);
  console.log(
    "基础网页版通过，已验证单文件托管、主动安装、刷新保留、移除与本机隔离。",
  );
} finally {
  await browser.close();
}

async function checkSourceUpdate(page) {
  const { packPluginPackage } = await tsImport(
    "../sdk/v3/package.ts",
    import.meta.url,
  );
  const source = ["https:", "", "plugins.invalid", "latest.mspkg"].join("/");
  const create = async (version) =>
    packPluginPackage(
      {
        apiVersion: 3,
        runtime: "sandbox",
        entry: "index.html",
        id: "url-example",
        name: "示例插件",
        version,
        permissions: version === "1.0.0" ? [] : ["records:read"],
      },
      { "index.html": new TextEncoder().encode("<p>test</p>") },
    );
  let pkg = await create("1.0.0");
  const requests = [];
  await page
    .context()
    .addCookies([{ name: "session", value: "fixture", url: source }]);
  await page.route(source + "*", async (route) => {
    const request = route.request();
    requests.push([
      request.url(),
      await request.headerValue("cookie"),
      await request.headerValue("referer"),
    ]);
    return route.fulfill({
      body: Buffer.from(pkg.bytes),
      headers: {
        "Access-Control-Allow-Origin": new URL(url).origin,
        "Content-Type": "application/octet-stream",
      },
    });
  });
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const row = page.locator('[data-plugin-entry="url-example"]');
  await page.getByLabel("插件包 HTTPS 链接").fill(source + "?temporary=one");
  await button("拉取并校验").click();
  const review = page.getByRole("dialog", { name: "审查并安装插件" });
  await expect(review).toContainText("示例插件");
  await expect(review).not.toContainText("temporary");
  await button("确认安装").click();
  await expect(row).toContainText("v1.0.0");
  await page.reload();
  await expect(row).toContainText("v1.0.0");
  expect(requests).toHaveLength(1);
  pkg = await create("1.1.0");
  await button("检查更新 示例插件").click();
  const update = page.getByRole("dialog", { name: "审查插件更新" });
  await expect(update).toContainText("v1.0.0 → v1.1.0");
  await expect(update).toContainText("新增权限");
  await button("确认更新").click();
  await expect(row).toContainText("v1.1.0");
  await page.reload();
  await expect(row).toContainText("v1.1.0");
  expect(requests).toEqual([
    [source + "?temporary=one", null, null],
    [source, null, null],
  ]);
  page.once("dialog", (dialog) => dialog.accept());
  await button("移除插件 示例插件").click();
  await expect(row).toHaveCount(0);
}

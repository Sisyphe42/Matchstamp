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
  const language = page.locator("#app-language");
  await language.selectOption("en");
  await expect(language).toHaveAccessibleName("App language");
  await expect(
    page.getByRole("heading", { name: "Choose a game" }),
  ).toBeVisible();
  await expect(page.locator(".pluginSetup")).toContainText(
    "may automatically clear site data",
  );
  await expect(button("Add game")).toBeVisible();
  await expect(button("Check for updates")).toBeVisible();
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(language).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.setViewportSize(viewport);
  await language.selectOption("zh-CN");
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
  await expect(review).toContainText("无法验证发布者身份");
  await expect(review).not.toContainText("我已核对");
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
  await checkCustomUpgrade(browser);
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

async function checkCustomUpgrade(browser) {
  const { packPluginPackage } = await tsImport(
    "../sdk/v3/package.ts",
    import.meta.url,
  );
  const { examplePath, readBundle, scaffoldV3 } = await tsImport(
    "../scripts/plugin-catalog.ts",
    import.meta.url,
  );
  const { documents, ...v2 } = readBundle(examplePath);
  const v3 = scaffoldV3(v2);
  const files = Object.fromEntries(
    Object.entries(documents).map(([entry, data]) => [
      entry,
      Buffer.from(data, "base64"),
    ]),
  );
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.route("**/*", (route) => {
    if (
      route.request().url() === url &&
      route.request().resourceType() === "document"
    )
      return route.fulfill({
        path: "dist-web-base/index.html",
        contentType: "text/html; charset=utf-8",
      });
    if (route.request().url().startsWith("blob:")) return route.continue();
    problems.push(route.request().resourceType());
    return route.abort();
  });
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const review = page.getByRole("dialog", { name: "审查并安装插件" });
  const upload = async (manifest) => {
    const pkg = await packPluginPackage(manifest, files);
    await page.getByLabel("选择 .mspkg 插件包").setInputFiles({
      name: manifest.id + ".mspkg",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(pkg.bytes),
    });
  };
  const install = async (manifest) => {
    await upload(manifest);
    await expect(review).toContainText("档案 v2 · 本机设置 v1");
    await button("确认安装").click();
    await expect(review).toBeHidden();
  };
  await page.goto(url);
  await button("添加游戏").click();
  await page.getByLabel("游戏名称", { exact: true }).fill("联赛验收");
  await button("创建并切换").click();
  await button("资料与设置").click();
  await button("软件设置").click();
  await install(v2);
  await button("插件设置").click();
  await page.locator("#plugin-picker").selectOption(v2.id);
  await button("训练清单").click();
  const frame = page.frameLocator(".pluginPage iframe");
  const input = frame.getByRole("textbox", { name: "训练任务" });
  await input.fill("保留的旧版训练任务");
  await input.press("Enter");
  const task = frame.getByRole("checkbox", { name: "保留的旧版训练任务" });
  await task.check();
  await expect(frame.locator("#count")).toContainText("1 / 1");
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  await page.reload();
  await expect(task).toBeChecked();
  await button("资料与设置").click();
  await button("软件设置").click();
  await upload({
    ...v3,
    compatibility: { ...v3.compatibility, stateVersion: 2 },
  });
  await expect(page.getByText(/已有设置为 v1/)).toBeVisible();
  await expect(review).toHaveCount(0);
  await install(v3);
  await expect(
    page.locator('[data-plugin-entry="' + v3.id + '"]'),
  ).toContainText("v" + v3.version);
  await page.reload();
  await button("训练清单").click();
  await expect(task).toBeChecked();
  expect(problems).toEqual([]);
  await page.close();
  console.log("自定义插件通过 v2 到 v3 的设置保留和不兼容替换拦截。");
}

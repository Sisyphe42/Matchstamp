import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export async function checkSitePlugins(browser) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const site = ["https:", "", "preinstalled.invalid", ""].join("/");
  const file = "dist-web/index.html";
  const { distribution } = JSON.parse(readFileSync("package.json", "utf8"));
  const id = distribution.plugins[0];
  const { version } = JSON.parse(
    readFileSync(join("plugins", id, "plugin.json"), "utf8"),
  );
  const original = readFileSync(file).subarray(0, 4096).toString("utf8");
  const current = id + "@" + version;
  const updated = id + "@999999.0.0";
  let header = original;
  const unexpected = [];
  let visits = 0,
    checks = 0;
  page.on("pageerror", (error) => unexpected.push(error.message));
  await page.route("**/*", (route) => {
    const req = route.request();
    if (req.url() === site && req.resourceType() === "document") {
      visits++;
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        path: file,
      });
    }
    if (req.url() === site && req.resourceType() === "fetch") {
      checks++;
      expect(req.headers().range).toBe("bytes=0-4095");
      expect(req.headers().cookie).toBeUndefined();
      expect(req.headers().referer).toBeUndefined();
      return route.fulfill({
        status: 206,
        body: header,
        contentType: "text/html",
      });
    }
    unexpected.push(req.url());
    return route.abort();
  });
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  await page.goto(site);
  await button("退出演示").click();
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  await button("资料与设置").click();
  await button("软件设置").click();
  await expect(page.locator('[data-plugin-entry="' + id + '"]')).toContainText(
    "随网站更新",
  );
  expect(checks).toBe(0);
  const update = page.getByRole("dialog", { name: "软件更新" });
  await button("检查更新").click();
  await expect(update).toContainText("已是最新版本");
  const size = await update.boundingBox();
  await button("完成").click();
  header = original.replace(current, id + "@invalid");
  await button("检查更新").click();
  await expect(update).toContainText("预装插件版本不匹配");
  header = original.replace(current, updated);
  await button("重新检查").click();
  await expect(update).toContainText("发现预装插件更新");
  await expect(update).toContainText(id + " v" + version + " → v999999.0.0");
  expect(await update.boundingBox()).toEqual(size);
  expect(visits).toBe(1);
  await Promise.all([page.waitForEvent("load"), button("刷新并更新").click()]);
  await expect(page.locator(".profile")).toContainText("我的档案");
  expect([visits, checks]).toEqual([2, 3]);
  const installed = page.locator('[data-plugin-entry="' + id + '"]');
  if (!(await installed.isVisible())) {
    await button("资料与设置").click();
    await button("软件设置").click();
  }
  page.once("dialog", (dialog) => dialog.accept());
  await installed.getByRole("button", { name: /移除插件/ }).click();
  await expect(installed).toHaveCount(0);
  await button("检查更新").click();
  await expect(update).toContainText("已是最新版本");
  await expect(update).not.toContainText(id);
  expect(checks).toBe(4);
  expect(unexpected).toEqual([]);
  await page.close();
}

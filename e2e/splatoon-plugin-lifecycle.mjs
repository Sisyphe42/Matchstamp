import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { preview } from "vite";

const manifest = JSON.parse(
  readFileSync(resolve("plugins/splatoon3/plugin.json"), "utf8"),
);
const version = manifest.version;
const pkgPath = resolve(`dist-plugins/splatoon3-${version}.mspkg`);
if (!existsSync(pkgPath)) {
  throw new Error(
    "缺少插件包: " + pkgPath + "，请先运行 npm run plugin:pack -- splatoon3",
  );
}

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});

let server;
try {
  server = await preview({
    mode: "runtime",
    preview: { host: "127.0.0.1", port: 0, strictPort: true, open: false },
    logLevel: "error",
  });
  const origin = server.resolvedUrls.local[0];
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push("console.error: " + msg.text());
    }
  });
  page.on("dialog", (d) => d.accept());

  const btn = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true }).first();
  const openPluginManager = async () => {
    await btn("资料与设置", page.locator(".rail")).click();
    await btn("软件设置").click();
    await expect(page.locator("#runtime-plugins")).toBeVisible();
  };
  const styleCount = () =>
    page.evaluate(
      () => document.querySelectorAll("#matchstamp-plugin-style-splatoon3").length,
    );
  const uploadPackage = async (expectReplace) => {
    await page.getByLabel("选择 .mspkg 插件包").setInputFiles(pkgPath);
    const reviewDialog = page.getByRole("dialog", { name: "审查并安装插件" });
    await expect(reviewDialog).toBeVisible();
    await expect(reviewDialog).toContainText("splatoon3");
    await expect(reviewDialog).toContainText(version);
    await expect(reviewDialog).toContainText("模块级 v3");
    await expect(reviewDialog).toContainText("stat.ink");
    if (expectReplace) {
      await expect(reviewDialog).toContainText("将替换已安装的同 ID 插件");
    }
    await expect(btn("确认安装", reviewDialog)).toBeDisabled();
    await reviewDialog.getByRole("checkbox").check();
    await btn("确认安装", reviewDialog).click();
    await expect(reviewDialog).toHaveCount(0, { timeout: 15_000 });
  };

  await page.goto(origin);
  await expect(page.locator(".shell.ink-mode")).toBeVisible();
  await expect(btn("日程", page.locator(".rail"))).toBeVisible();
  await expect(page.locator(".profile")).toContainText("演示档案");
  await expect(page.locator(".hero .poster img").first()).toBeVisible();
  expect(
    await page
      .locator(".hero .poster img")
      .evaluateAll(
        (imgs) => imgs.length > 0 && imgs.every((img) => img.naturalWidth > 0),
      ),
  ).toBe(true);

  await openPluginManager();
  const builtinRow = page.locator('[data-plugin-entry="splatoon3"]');
  await expect(builtinRow).toBeVisible();
  await expect(builtinRow).toContainText("预装");

  await page.getByRole("button", { name: "移除插件 斯普拉遁 3" }).click();
  await expect(page.locator('[data-plugin-entry="splatoon3"]')).toHaveCount(0);
  await expect(page.locator("#runtime-plugins")).not.toContainText("恢复预装");
  await expect(page.locator("#runtime-plugins")).not.toContainText("重新安装内置");

  await btn("总览", page.locator(".rail")).click();
  await expect(page.locator(".toolbar h1")).toHaveText("缺少插件");
  await expect(btn("日程", page.locator(".rail"))).toHaveCount(0);
  await expect(page.getByRole("button", { name: /备份/ }).first()).toBeVisible();

  await btn("切换游戏").click();
  const pickerDialog = page.getByRole("dialog");
  await expect(
    pickerDialog.getByRole("button", { name: "切换到斯普拉遁 3" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.reload();
  await expect(page.locator(".toolbar h1")).toHaveText("缺少插件");
  await openPluginManager();
  await expect(page.locator('[data-plugin-entry="splatoon3"]')).toHaveCount(0);

  await uploadPackage(false);
  const uploadedRow = page.locator('[data-plugin-entry="splatoon3"]');
  await expect(uploadedRow).toBeVisible();
  await expect(uploadedRow).toContainText("本地上传");
  await expect(uploadedRow).not.toContainText("加载失败");
  await expect.poll(styleCount).toBe(1);

  await uploadPackage(true);
  await expect(uploadedRow).toContainText("本地上传");
  await expect(uploadedRow).not.toContainText("加载失败");
  await expect.poll(styleCount).toBe(1);

  await btn("总览", page.locator(".rail")).click();
  await expect(page.locator(".shell.ink-mode")).toBeVisible();
  await expect(page.locator(".hero .poster img").first()).toBeVisible();
  expect(
    await page
      .locator(".hero .poster img")
      .evaluateAll(
        (imgs) => imgs.length > 0 && imgs.every((img) => img.naturalWidth > 0),
      ),
    "动态重装后总览海报图片应正常加载",
  ).toBe(true);

  await btn("对局", page.locator(".rail")).click();
  await btn("表格").click();
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await btn("查看", page.locator("tbody tr").first()).click();
  await expect(page.locator("dialog.sheet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.sheet")).toHaveCount(0);

  await page.locator('[data-guide="coop"]').click();
  await expect(page.locator(".coopSummary")).toBeVisible();

  const sources = [];
  const updated = Date.now();
  const period = { start: updated - 60_000, end: updated + 3_600_000 };
  await page.route("**/__matchstamp/read", (route) => {
    const request = route.request();
    sources.push([request.method(), request.headers()["x-matchstamp-schedule"]]);
    return route.fulfill({
      json: {
        updated,
        known: ["regular", "coop"],
        slots: [
          {
            ...period,
            kind: "battle",
            group: "regular",
            rule: "nawabari",
            stages: ["Wahoo World", "MakoMart"],
          },
          {
            ...period,
            kind: "coop",
            group: "coop",
            rule: "regular",
            stages: ["Sockeye Station"],
            weapons: ["A", "B", "C", "D"],
          },
        ],
      },
    });
  });
  await btn("日程", page.locator(".rail")).click();
  await expect(page.locator(".toolbar h1")).toHaveText("日程");
  await expect.poll(() => page.evaluate(() => {
    const saved = localStorage.getItem("matchstamp:schedules:v1");
    return saved && JSON.parse(saved).snapshot?.updated;
  })).toBe(updated);
  expect(sources).toEqual([["POST", "shared"]]);

  await btn("分析", page.locator(".rail")).click();
  await expect(page.locator(".toolbar h1")).toHaveText("分析");

  await btn("复盘", page.locator(".rail")).click();
  await expect(page.locator(".notePaper")).toBeVisible();

  await btn("媒体", page.locator(".rail")).click();
  await expect(page.locator(".ml")).toBeVisible();

  await btn("资料与设置", page.locator(".rail")).click();
  await expect(page.locator(".profileSettings")).toBeVisible();
  await btn("游戏设置").click();
  await expect(page.locator(".gameSettings")).toContainText("斯普拉遁 3");

  await page.reload();
  await expect(page.locator(".shell.ink-mode")).toBeVisible();
  await expect(page.locator(".gameSettings")).toContainText("斯普拉遁 3");
  await expect.poll(styleCount).toBe(1);
  await btn("总览", page.locator(".rail")).click();
  await expect(page.locator(".hero .poster img").first()).toBeVisible();

  await openPluginManager();
  await expect(page.locator('[data-plugin-entry="splatoon3"]')).toContainText("本地上传");
  await page.getByRole("button", { name: "移除插件 斯普拉遁 3" }).click();
  await expect(page.locator('[data-plugin-entry="splatoon3"]')).toHaveCount(0);
  await expect.poll(styleCount).toBe(0);
  await btn("总览", page.locator(".rail")).click();
  await expect(page.locator(".toolbar h1")).toHaveText("缺少插件");

  await page.reload();
  await expect(page.locator(".toolbar h1")).toHaveText("缺少插件");
  await expect.poll(styleCount).toBe(0);

  expect(errors).toEqual([]);
  console.log(
    "PASS: splatoon3 uninstall (2B) -> missing view -> .mspkg upload -> same-id overwrite -> full page smoke -> reload -> re-remove -> reload",
  );
} finally {
  await browser.close();
  await server?.close();
}

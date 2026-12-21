// Requires npm run demo with both local clips. Never contact a video provider.
import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
const origin = "http://127.0.0.1:4173";
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 950 },
  });
  page.setDefaultTimeout(8000);
  const errors = [],
    files = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:/, (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) {
      errors.push(url.origin);
      return route.abort();
    }
    if (url.pathname.endsWith(".mp4")) files.push(url.pathname);
    return route.continue();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const video = page.locator(".ml video");
  const list = page.locator(".ml-list button");
  await page.goto(origin);
  await expect(button("媒体")).toBeVisible();
  expect(files).toEqual([]);
  await button("媒体").click();
  await expect(list).toHaveCount(2);
  await expect(page.locator(".ml-preview")).toContainText("3DJuegos");
  await expect(page.locator(".ml a,iframe,.filmCover,.watchMatch")).toHaveCount(
    0,
  );
  await expect
    .poll(() => video.evaluate((v) => v.duration))
    .toBeGreaterThan(200);
  const frames = page.locator(".ml .scanFrame");
  await expect(frames).toHaveCount(12, { timeout: 30000 });
  await frames.nth(5).click();
  await expect
    .poll(() => video.evaluate((v) => !v.paused && v.currentTime > 90))
    .toBe(true);
  await expect(page.locator(".scanResults")).toBeVisible({ timeout: 100000 });
  const events = page.locator(".eventRow");
  console.log(await events.allTextContents());
  if (process.env.FILM_SCREENSHOT) {
    await page.locator(".scanResults").scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.FILM_SCREENSHOT });
  }
  await expect(page.locator('.eventRow[data-kind="kill"]')).toHaveCount(13);
  await expect(page.locator('.eventRow[data-kind="death"]')).toHaveCount(3);
  await expect(events.filter({ hasText: "双杀" })).toHaveCount(3);
  await expect(events.filter({ hasText: "三杀" })).toHaveCount(0);
  await button("击杀 13").click();
  await expect(events).toHaveCount(13);
  await video.evaluate((v) => v.pause());
  await events.filter({ hasText: "双杀" }).first().click();
  await expect
    .poll(() =>
      video.evaluate(
        (v) => !v.paused && v.currentTime > 50 && v.currentTime < 55,
      ),
    )
    .toBe(true);
  await page.setViewportSize({ width: 390, height: 840 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await list.filter({ hasText: "nawabari-short.mp4" }).click();
  await expect.poll(() => video.evaluate((v) => v.duration)).toBeLessThan(26);
  await expect(page.locator(".scanResults")).toBeVisible({ timeout: 40000 });
  page.once("dialog", (d) => d.accept());
  await button("移除素材").click();
  await expect(list).toHaveCount(1);
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  await page.goto(origin + "/#watch");
  await expect(list).toHaveCount(1);
  await page.reload();
  await button("媒体").click();
  await expect(list).toHaveCount(1);
  await expect
    .poll(() => video.evaluate((v) => v.duration))
    .toBeGreaterThan(200);
  await button("退出演示").click();
  const before = files.length;
  await button("媒体").click();
  await expect(page.locator(".ml-empty")).toBeVisible();
  expect(files.length).toBe(before);
  expect(errors).toEqual([]);
  console.log(
    "通过：演示媒体自动载入、本地解析、击杀与阵亡、跳转播放、窄屏、重连与个人档案隔离。",
  );
} finally {
  await browser.close();
}

// Run with npm run demo serving the local full match and short clip.
import { chromium, expect } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
const origin = "http://127.0.0.1:4173";
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 920 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:/, (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue();
    errors.push(route.request().url());
    return route.abort();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const video = page.locator(".localFilm video");
  const frames = page.locator(".localFilm .scanFrame");
  await page.goto(origin + "/#watch");
  await expect(video).toBeVisible();
  await expect
    .poll(() => video.evaluate((v) => v.duration))
    .toBeGreaterThan(200);
  await expect
    .poll(() => video.evaluate((v) => v.currentTime))
    .toBeGreaterThan(0);
  await expect(frames).toHaveCount(12, { timeout: 90000 });
  await expect(page.locator(".localFilm .scanProgress")).toBeVisible();
  await frames.nth(5).click();
  await expect
    .poll(() => video.evaluate((v) => v.currentTime))
    .toBeGreaterThan(90);
  await expect
    .poll(() => video.evaluate((v) => v.paused && !v.seeking))
    .toBe(true);
  await expect(page.locator(".localFilm .scanResults")).toBeVisible({
    timeout: 90000,
  });
  console.log("cut count", await page.locator(".localFilm .scanCut").count());
  const loop = page.locator(".cutLoop").first();
  await loop.click();
  await expect(loop).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => video.evaluate((v) => !v.paused)).toBe(true);
  await loop.click();
  await expect.poll(() => video.evaluate((v) => v.paused)).toBe(true);
  await frames.nth(5).click();
  await expect.poll(() => video.evaluate((v) => !v.seeking)).toBe(true);
  if (process.env.FILM_SCREENSHOT)
    await page.screenshot({ path: process.env.FILM_SCREENSHOT });
  await page.setViewportSize({ width: 390, height: 840 });
  expect(
    await page
      .locator(".filmPanel")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("官网短片 · 25 秒").click();
  await expect.poll(() => video.evaluate((v) => v.duration)).toBeLessThan(26);
  await expect(frames).toHaveCount(12, { timeout: 30000 });
  await expect(page.locator(".localFilm .scanResults")).toBeVisible({
    timeout: 30000,
  });
  await page.keyboard.press("Escape");
  await expect(page.locator(".localFilm")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 920 });
  await button("媒体").click();
  await expect(page.locator(".ml video")).toHaveCount(0);
  await button("载入本地样片").click();
  await expect(page.locator(".ml-list")).toContainText("0 局 · 0 标记");
  await expect
    .poll(() => page.locator(".ml video").evaluate((v) => v.duration))
    .toBeGreaterThan(200);
  await button("载入本地样片").click();
  await expect(button("载入本地样片")).toBeEnabled();
  await expect(page.locator(".ml-list button")).toHaveCount(1);
  await button("解析视频").click();
  await expect(page.locator(".ml .scanResults .scanFrame")).toHaveCount(12, {
    timeout: 90000,
  });
  await page.reload();
  await expect(page.locator(".filmPanel")).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log(
    "通过：无外网播放、自动解析、抽帧跳转、切换短片、媒体库载入去重与手动解析。",
  );
} finally {
  await browser.close();
}

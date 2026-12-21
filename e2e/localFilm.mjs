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
  const player = page.locator(".ml-screen");
  const markers = player.locator("button.reel-event");
  const tip = page.locator(".reel-tip");
  async function checkMarkerLayout() {
    // Wait for the track's ResizeObserver before testing the new viewport.
    await expect
      .poll(() =>
        markers.evaluateAll((nodes) => {
          const boxes = nodes.map((n) => n.getBoundingClientRect());
          return nodes.flatMap((node, i) => {
            const a = boxes[i];
            if (
              !a.width ||
              !a.height ||
              node.innerText.trim() ||
              !node.getAttribute("aria-label")
            )
              return [`Invalid icon at ${node.dataset.time}`];
            return boxes
              .slice(0, i)
              .flatMap((b, j) =>
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
                  ? [`Overlap: ${node.dataset.time} / ${nodes[j].dataset.time}`]
                  : [],
              );
          });
        }),
      )
      .toEqual([]);
  }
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
  await expect(video).toHaveJSProperty("controls", false);
  await expect(player.locator('input[aria-label="播放进度"]')).toBeVisible();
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
  const kinds = await events.evaluateAll((nodes) =>
    nodes.map((n) => n.dataset.kind),
  );
  for (const kind of new Set(kinds)) {
    await expect(
      player.locator(`button.reel-event[data-kind="${kind}"]`),
    ).toHaveCount(kinds.filter((k) => k === kind).length);
  }
  await expect(player.locator('.reel-event[data-kind="cut"]')).toHaveCount(
    await page.locator(".scanCut").count(),
  );
  const fullCount = await markers.count();
  await page.mouse.move(0, 0);
  await checkMarkerLayout();
  const double = player
    .locator('button.reel-event[data-kind="kill"][aria-label*="双杀"]')
    .first();
  const firstTime = await events
    .filter({ hasText: "双杀" })
    .first()
    .locator("span")
    .innerText();
  await video.evaluate((v) => v.pause());
  await double.hover();
  if (process.env.PLAYER_SHOT)
    await player.screenshot({ path: process.env.PLAYER_SHOT });
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("双杀");
  await expect(tip).toContainText(firstTime.trim());
  await page.mouse.move(0, 0);
  await expect(tip).toBeHidden();
  await double.focus();
  await expect(tip).toContainText("双杀");
  const timestamp = Number(await double.getAttribute("data-time"));
  expect(timestamp).toBeGreaterThan(50);
  expect(timestamp).toBeLessThan(55);
  await double.click();
  await expect
    .poll(() =>
      video.evaluate(
        (v, t) =>
          !v.paused &&
          !v.seeking &&
          v.currentTime >= t &&
          v.currentTime < t + 2,
        timestamp,
      ),
    )
    .toBe(true);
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
  await page.mouse.move(0, 0);
  await expect(markers).toHaveCount(fullCount);
  await checkMarkerLayout();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await video.evaluate((v) => v.pause());
  await player.scrollIntoViewIfNeeded();
  await double.hover();
  await expect(tip).toContainText("双杀");
  if (process.env.PLAYER_NARROW_SHOT) {
    await player.screenshot({ path: process.env.PLAYER_NARROW_SHOT });
  }
  await list.filter({ hasText: "nawabari-short.mp4" }).click();
  await expect.poll(() => video.evaluate((v) => v.duration)).toBeLessThan(26);
  await expect(tip).toBeHidden();
  await expect
    .poll(() =>
      markers.evaluateAll((nodes) =>
        nodes.every((n) => Number(n.dataset.time) < 26),
      ),
    )
    .toBe(true);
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
    "演示媒体、事件图标与悬浮详情、跳转播放、窄屏、重连与个人档案隔离测试通过。",
  );
} finally {
  await browser.close();
}

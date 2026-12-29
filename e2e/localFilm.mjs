// Requires npm run demo with both local clips. Never contact a video provider.
import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
const origin = process.env.MATCHSTAMP_PREVIEW
  ? new URL(process.env.MATCHSTAMP_PREVIEW).origin
  : ["http:", "", "127.0.0.1:4173"].join("/");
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
    if (/\.(mp4|webm)$/.test(url.pathname)) files.push(url.pathname);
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
  const items = page
    .getByRole("navigation", { name: "素材列表" })
    .getByRole("button");
  const list = items.filter({ hasText: /^nawabari(?:-short)?\.(?:mp4|webm)/ });
  const codes = items.filter({ hasText: "仅索引" });
  await page.goto(origin);
  await expect(button("媒体")).toBeVisible();
  expect(files).toEqual([]);
  await button("媒体").click();
  await expect(list).toHaveCount(2);
  await expect(codes).toHaveCount(2);
  await expect(page.locator(".ml-preview")).toContainText("任天堂");
  await expect(page.locator(".ml a,iframe,.filmCover,.watchMatch")).toHaveCount(
    0,
  );
  await expect
    .poll(() => video.evaluate((v) => v.duration))
    .toBeGreaterThan(200);
  await expect(video).toHaveJSProperty("controls", false);
  await expect(player.locator('input[aria-label="播放进度"]')).toBeVisible();
  const progress = player.getByRole("progressbar", { name: "解析进度" });
  await expect(progress).toBeVisible();
  expect(
    await progress.evaluate(
      (el) =>
        el.getBoundingClientRect().top -
        el.closest(".ml-screen").getBoundingClientRect().top,
    ),
  ).toBeLessThan(6);
  const hd = files.includes("/nawabari.webm");
  if (hd) {
    await expect(video).toHaveJSProperty("videoWidth", 1920);
    await expect(video).toHaveJSProperty("videoHeight", 1080);
  }
  await button("播放").click();
  await expect
    .poll(() => video.evaluate((v) => !v.paused && v.currentTime > 0))
    .toBe(true);
  await button("暂停").click();
  await expect(button("重新解析")).toBeVisible({ timeout: 150000 });
  await expect(progress).toHaveCount(0);
  await expect(
    page.locator(
      ".scanResults,.scanFrame,.scanCut,.scanSegment,.eventRow,.reel-event[data-kind=cut],.reel-event[data-kind=segment]",
    ),
  ).toHaveCount(0);
  await expect(markers).toHaveCount(27);
  await expect(
    markers.filter({ has: page.locator(".cue-art[data-streak='2']") }),
  ).toHaveCount(3);
  await expect(player.locator(".reel-event[data-kind=kill]")).toHaveCount(13);
  await expect(player.locator(".reel-event[data-kind=death]")).toHaveCount(3);
  if (hd)
    await expect(
      player.locator(".reel-event[data-kind=result]"),
    ).toHaveAttribute("data-time", "209.5");
  const fullCount = await markers.count();
  for (const [width, height] of [
    [1280, 720],
    [1366, 768],
    [1024, 768],
    [390, 844],
    [360, 730],
    [1440, 950],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect
      .poll(async () => {
        const box = await player.boundingBox();
        return box.y >= 0 && box.y + box.height <= height;
      })
      .toBe(true);
    await checkMarkerLayout();
  }
  await page.mouse.move(0, 0);
  await checkMarkerLayout();
  const double = player
    .locator('button.reel-event[data-kind="kill"][aria-label*="双杀"]')
    .first();
  await double.hover();
  await expect(tip).toHaveCount(0);
  await expect(double).not.toHaveAttribute("title");
  await double.focus();
  await expect(tip).toHaveCount(0);
  if (process.env.PLAYER_SHOT)
    await player.screenshot({ path: process.env.PLAYER_SHOT });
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
  await expect(double).toHaveAttribute("aria-current", "time");
  await page.keyboard.press("Space");
  await expect(video).toHaveJSProperty("paused", true);
  await page.keyboard.press("]");
  await expect(
    player.locator('[aria-current="time"][data-kind=death]'),
  ).toHaveCount(1);
  await expect(video).toHaveJSProperty("paused", false);
  await page.keyboard.press("[");
  await expect(double).toHaveAttribute("aria-current", "time");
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
  await expect(tip).toHaveCount(0);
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
  await expect(button("重新解析")).toBeVisible({ timeout: 40000 });
  const previous = files.length;
  await list.first().click();
  await expect(markers).toHaveCount(fullCount);
  await expect(progress).toHaveCount(0);
  expect(files.length).toBe(previous);
  await button("重新解析").click();
  await button("取消解析").click();
  await expect(progress).toHaveCount(0);
  await expect(markers).toHaveCount(fullCount);
  await list.filter({ hasText: "nawabari-short.mp4" }).click();
  await expect.poll(() => video.evaluate((v) => v.duration)).toBeLessThan(26);
  await expect(progress).toHaveCount(0);
  page.once("dialog", (d) => d.accept());
  await button("移除素材").click();
  await expect(list).toHaveCount(1);
  await expect(codes).toHaveCount(2);
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  const countMovies = () =>
    files.filter((path) => !path.endsWith(".scan.mp4")).length;
  const opened = countMovies();
  await button("总览").click();
  await button("媒体").click();
  await expect(progress).toBeVisible();
  expect(countMovies()).toBe(opened);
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
    "演示媒体、高清播放、进度条与无悬浮层事件图标、跳转播放、窄屏、重连与个人档案隔离测试通过。",
  );
} finally {
  await browser.close();
}

import { chromium, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const file = resolve(process.argv[2] || "dist/index.html");
const origin = "http://127.0.0.1:4173/";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
  const requests = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Exercise the built CSP and both playback paths without contacting third parties.
  await page.route(/^https?:/, (route) => {
    const url = route.request().url();
    if (url === origin)
      return route.fulfill({
        path: file,
        contentType: "text/html; charset=utf-8",
      });
    requests.push(url);
    if (url.startsWith("https://www.youtube-nocookie.com/embed/sdI6COLDMEo?"))
      return route.fulfill({ contentType: "text/html", body: "<p>Player</p>" });
    return route.abort();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const player = page.locator(".filmPlayer iframe");
  const close = async () => {
    await page.keyboard.press("Escape");
    await expect(page.locator(".filmPanel")).toHaveCount(0);
  };
  await page.goto(origin);
  await expect(button("官方对局")).toBeVisible();
  expect(requests).toEqual([]);
  await button("官方对局").click();
  await expect(player.contentFrame().getByText("Player")).toBeVisible();
  await expect(player).toHaveAttribute(
    "referrerpolicy",
    "strict-origin-when-cross-origin",
  );
  await close();
  await button("媒体").click();
  await button("观看官方演示").click();
  await expect(player).toBeVisible();
  await button("官网短片 · 25 秒").click();
  await expect(player).toHaveCount(0);
  await expect(button("重新加载")).toBeVisible();
  const clip =
    "https://www.nintendo.com/jp/switch/av5ja/assets/images/index/movie/nawabari_pc.mp4";
  expect(requests.at(-1)).toBe(clip);
  const count = requests.length;
  await button("重新加载").click();
  await expect.poll(() => requests.length).toBeGreaterThan(count);
  await button("完整对局").click();
  await expect(player).toBeVisible();
  await close();
  await page.goto(origin + "#watch");
  await expect(player.contentFrame().getByText("Player")).toBeVisible();
  await close();
  await expect(page).toHaveURL(origin);
  await button("退出演示").click();
  await expect(button("退出演示")).toHaveCount(0);
  requests.length = 0;
  await button("媒体").click();
  await expect(page.locator(".ml")).toBeVisible();
  await expect(page.locator(".filmCover,.watchMatch")).toHaveCount(0);
  expect(requests).toEqual([]);

  const local = pathToFileURL(file).href;
  await page.goto(local + "#watch");
  await expect(button("重新加载")).toBeVisible();
  await expect(player).toHaveCount(0);
  await expect(page.locator(".filmInfo a")).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=sdI6COLDMEo",
  );
  expect(requests).toEqual([clip]);
  await close();
  await expect(page).toHaveURL(local);
  expect(errors).toEqual([]);
  console.log(
    "通过：按需加载、双入口、深链接、短片失败重试、退出演示和单文件回退。",
  );
} finally {
  await browser.close();
}

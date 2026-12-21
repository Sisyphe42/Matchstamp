// The ordinary build has no sample recordings or external players.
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
  await page.route(/^https?:/, (route) => {
    if (route.request().url() === origin)
      return route.fulfill({
        path: file,
        contentType: "text/html; charset=utf-8",
      });
    requests.push(route.request().url());
    return route.abort();
  });
  for (const url of [origin, pathToFileURL(file).href]) {
    await page.goto(url + "#watch");
    await expect(page.locator(".ml-empty")).toBeVisible();
    await expect(page).toHaveURL(url);
    await expect(
      page.locator("iframe,video,.filmCover,.watchMatch"),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "打开录像或截图" }),
    ).toBeVisible();
  }
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
  console.log(
    "通过：普通构建和单文件均无外部播放器和样片请求，旧链接进入媒体。",
  );
} finally {
  await browser.close();
}

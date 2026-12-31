// Run after npm run build. The synthetic video never goes into the repository.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { webNavigation } from "./webNavigation.mjs";

const work = mkdtempSync(join(tmpdir(), "ink-scan-"));
const clip = join(work, "transitions.mp4");
let browser;
try {
  const scenes = ["0xff3030", "black", "0x3060ff", "0x30ff30"];
  const inputs = scenes.map(
    (c, i) => `color=c=${c}:s=320x180:r=12:d=${i === 1 ? 2 : 10}[v${i}]`,
  );
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    [...inputs, "[v0][v1][v2][v3]concat=n=4:v=1:a=0"].join(";"),
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-g",
    "6",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    clip,
  ]);
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const target = process.argv[2] || "dist/index.html";
  const hosted = target.startsWith("https:");
  const app = hosted ? new URL(target).href : pathToFileURL(resolve(target)).href;
  const page = await browser.newPage({ offline: !hosted });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(/^https?:/, (route) => {
    const request = route.request();
    if (
      request.resourceType() === "document" &&
      request.method() === "GET" &&
      request.url() === app
    )
      return route.continue();
    errors.push(request.resourceType() + " " + new URL(request.url()).pathname);
    return route.abort();
  });
  await page.addInitScript(() =>
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined }),
  );
  const navigation = webNavigation(hosted);
  await page.goto(app, navigation);
  await page.context().setOffline(true);
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true });
  const scan = page.locator(".videoScan");
  const results = page.locator(
    ".scanResults,.scanFrame,.scanCut,.scanSegment,.eventRow,.reel-event",
  );
  const player = page.locator(".ml video");
  const position = () => player.evaluate((v) => v.currentTime);
  async function pick(name) {
    const chooser = page.waitForEvent("filechooser");
    await button(name).click();
    await (await chooser).setFiles(clip);
    await expect.poll(() => player.evaluate((v) => v.duration)).toBe(32);
    await expect(player).toHaveAttribute("src", /^blob:/);
    await expect(button("解析视频", scan)).toBeEnabled();
  }
  async function expectUnlinked() {
    await expect(page.locator(".ml-list")).toContainText("0 局 · 0 标记");
    await expect(page.locator(".profile")).toContainText("112 条记录");
    await expect(button("解除关联")).toHaveCount(0);
  }
  await button("媒体").first().click();
  await pick("打开录像或截图");
  await expectUnlinked();

  // Cancel on the first rendered running state, even on fast decoders.
  await button("解析视频", scan).click();
  await button("取消解析", scan).dispatchEvent("click");
  await expect(button("解析视频", scan)).toBeEnabled();
  await expect(results).toHaveCount(0);
  await button("解析视频", scan).click();
  await expect(button("重新解析", scan)).toBeEnabled({ timeout: 30000 });
  await expect(results).toHaveCount(0);
  await expect.poll(position).toBe(0);
  await player.evaluate((v) => (v.currentTime = 13));
  await expect.poll(position).toBe(13);
  await button("重新解析", scan).click();
  await expect(button("重新解析", scan)).toBeEnabled({ timeout: 30000 });
  await expect.poll(position).toBe(13);
  await expect(results).toHaveCount(0);
  await expect(player).toHaveJSProperty("paused", true);

  await page.setViewportSize({ width: 390, height: 840 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator(".local")).toContainText("已保存到本地");
  if (hosted) await page.context().setOffline(false);
  await page.reload(navigation);
  await page.context().setOffline(true);
  if (!(await page.locator(".ml").count()))
    await button("媒体").first().click();
  await expect(page.getByText("未连接本地文件", { exact: true })).toBeVisible();
  await pick("重连原文件");
  await expect(results).toHaveCount(0);
  await button("解析视频", scan).click();
  await expect(button("重新解析", scan)).toBeEnabled({ timeout: 30000 });

  await expectUnlinked();
  expect(errors).toEqual([]);
  console.log(
    "通过：离线解析、取消和重跑、忽略黑场和切镜、保持播放位置、未自动归档、重载后无解析缓存。",
  );
} finally {
  try {
    await browser?.close();
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 3 });
  }
}

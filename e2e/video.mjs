// Run after npm run build. The synthetic video never goes into the repository.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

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
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  await page.addInitScript(() =>
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined }),
  );
  await page.goto(
    pathToFileURL(resolve(process.argv[2] || "dist/index.html")).href,
  );
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true });
  const scan = page.locator(".videoScan");
  const results = scan.locator(".scanResults");
  const player = page.locator(".ml video");
  const position = () => player.evaluate((v) => v.currentTime);
  async function pick(name) {
    const chooser = page.waitForEvent("filechooser");
    await button(name).click();
    await (await chooser).setFiles(clip);
    await expect.poll(() => player.evaluate((v) => v.duration)).toBe(32);
    await expect(button("解析视频", scan)).toBeEnabled();
  }
  async function expectUnlinked() {
    await expect(page.locator(".ml-list")).toContainText("0 局 · 0 标记");
    await expect(page.locator(".profile")).toContainText("60 条记录");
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
  await expect(results).toBeVisible({ timeout: 30000 });
  await expect(button("重新解析", scan)).toBeEnabled();
  const frames = results.locator(".scanFrame");
  const cuts = results.locator(".scanCut");
  const segments = results.locator(".scanSegment");
  await expect(cuts).toHaveCount(2);
  await expect(segments).toHaveCount(3);
  expect(await frames.count()).toBeGreaterThanOrEqual(8);
  await expect.poll(position).toBe(0);
  await frames.last().click();
  await expect.poll(position).toBeGreaterThan(24);
  const near = (actual, expected) => Math.abs(actual - expected) < 1;
  for (const [i, time] of [12, 22].entries()) {
    await cuts.nth(i).click();
    await expect.poll(async () => near(await position(), time)).toBe(true);
    await expect.poll(() => player.evaluate((v) => !v.paused)).toBe(true);
  }
  const cutLoop = results.locator(".cutLoop").first();
  await cutLoop.click();
  await expect
    .poll(() =>
      player.evaluate(
        (v) => !v.paused && v.currentTime >= 10.5 && v.currentTime < 13.6,
      ),
    )
    .toBe(true);
  await player.evaluate((v) => (v.currentTime = 13.6));
  await expect
    .poll(() => player.evaluate((v) => v.currentTime < 12))
    .toBe(true);
  await cutLoop.click();
  await expect.poll(() => player.evaluate((v) => v.paused)).toBe(true);
  const middle = segments.nth(1);
  await button("循环预览", middle).click();
  await expect
    .poll(() =>
      player.evaluate(
        (v) => !v.paused && v.currentTime >= 12 && v.currentTime < 22,
      ),
    )
    .toBe(true);
  await player.evaluate((v) => (v.currentTime = 22.1));
  await expect
    .poll(() => player.evaluate((v) => v.currentTime < 14))
    .toBe(true);
  await button("停止预览", middle).click();
  await expect.poll(() => player.evaluate((v) => v.paused)).toBe(true);
  const before = await position();
  await button("重新解析", scan).click();
  await expect(button("重新解析", scan)).toBeEnabled({ timeout: 30000 });
  await expect(segments).toHaveCount(3);
  await expect.poll(position).toBe(before);

  await page.setViewportSize({ width: 390, height: 840 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await page.setViewportSize({ width: 1280, height: 900 });
  await button("关联对局", segments.nth(1)).click();
  const form = page.locator(".ml-form").filter({ has: button("保存关联") });
  const seconds = async (label) =>
    (await form.getByLabel(label, { exact: true }).inputValue())
      .split(":")
      .reduce((n, s) => n * 60 + Number(s), 0);
  expect(near(await seconds("视频起点"), 12)).toBe(true);
  expect(near(await seconds("视频终点"), 22)).toBe(true);
  await expectUnlinked();
  await button("取消", form).click();
  await expectUnlinked();
  await expect(page.locator(".local")).toContainText("已保存到本地");
  await page.reload();
  if (!(await page.locator(".ml").count()))
    await button("媒体").first().click();
  await expect(page.getByText("未连接本地文件", { exact: true })).toBeVisible();
  await pick("重连原文件");
  await expect(results).toHaveCount(0);
  await expect(frames).toHaveCount(0);
  await expectUnlinked();
  expect(errors).toEqual([]);
  console.log(
    "通过：离线解析、取消和重跑、缩略图及切点定位、分段预填、未自动归档、重载后无解析缓存。",
  );
} finally {
  try {
    await browser?.close();
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 3 });
  }
}

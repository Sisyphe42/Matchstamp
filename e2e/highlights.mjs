import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const output = resolve("test-results/highlights");
mkdirSync(output, { recursive: true });
const work = mkdtempSync(join(output, "media-"));
const sample = join(work, "sample.mp4");
const second = join(work, "second.mp4");
const reel = join(work, "reel.webm");
let browser, page;
try {
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=red:s=320x180:r=24:d=5[a];color=black:s=320x180:r=24:d=2[b];color=blue:s=320x180:r=24:d=6[c];[a][b][c]concat=n=3:v=1:a=0",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=600:duration=13",
    "-c:v",
    "libx264",
    "-g",
    "12",
    "-c:a",
    "aac",
    sample,
  ]);
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    sample,
    "-vf",
    "scale=240:180,setsar=1",
    "-c:v",
    "libx264",
    "-c:a",
    "copy",
    second,
  ]);
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  page = await browser.newPage({
    colorScheme: "dark",
    offline: true,
    viewport: { width: 1310, height: 980 },
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push("意外联网");
  });
  await page.addInitScript(() =>
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined }),
  );
  page.setDefaultTimeout(9500);
  await page.goto(
    pathToFileURL(resolve(process.argv[2] || "dist/index.html")).href,
    { timeout: 60000 },
  );
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();
  const click = async (name) => button(name).click();
  const tab = (name) => button(name, page.locator(".hl-tabs")).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  const dialog = page.getByRole("dialog");
  const rows = page.locator(".hl-entry");
  const picture = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: join(output, name + ".png"),
      fullPage: true,
    });
    const width = await page.evaluate(() =>
      Math.max(
        ...[
          document.documentElement,
          ...document.querySelectorAll(
            ".hl-detail,.hl-grid,.hl-edit,dialog[open],.hl-index,.hl-export",
          ),
        ].map((x) => x.scrollWidth - x.clientWidth),
      ),
    );
    expect(width).toBeLessThanOrEqual(1);
  };
  async function pick(name, source = sample) {
    const picker = page.waitForEvent("filechooser");
    await click(name);
    await (await picker).setFiles(source);
    await expect
      .poll(() => page.locator(".ml video").evaluate((v) => v.duration))
      .toBe(13);
  }
  async function edit(title, start, end) {
    await field("片段名称").fill(title);
    await field("高光开始").fill(start);
    await field("高光结束").fill(end);
    await click("确认收录");
    await expect(button("导出单段")).toBeEnabled();
    await click("加入集锦");
  }
  async function download(sound) {
    const pending = page.waitForEvent("download", { timeout: 25000 });
    await click("开始导出");
    const file = await pending;
    expect(file.suggestedFilename()).toMatch(/^Matchstamp-.*\.webm$/);
    const path = await file.path();
    const streams = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_streams",
        "-of",
        "json",
        path,
      ]),
    ).streams;
    expect(streams.filter((s) => s.codec_type === "audio").length).toBe(
      sound ? 1 : 0,
    );
    expect(streams.find((s) => s.codec_type === "video").codec_name).toBe(
      "vp8",
    );
    const pixels = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-i",
      path,
      "-vf",
      "fps=10,scale=1:1",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "-",
    ]);
    const count = pixels.length / 3;
    expect(count).toBeGreaterThanOrEqual(sound ? 17 : 8);
    expect(count).toBeLessThanOrEqual(sound ? 24 : 13);
    if (sound) {
      await file.saveAs(reel);
      expect(pixels[3 * 4 + 2]).toBeGreaterThan(190);
      const audio = execFileSync("ffmpeg", [
        "-v",
        "error",
        "-i",
        path,
        "-map",
        "0:a",
        "-f",
        "s16le",
        "-ac",
        "1",
        "-ar",
        "8000",
        "-",
      ]);
      const wave = new Int16Array(
        audio.buffer,
        audio.byteOffset,
        audio.length / 2,
      );
      for (const offset of [2400, 10400])
        expect(wave.slice(offset, offset + 800).some((x) => x > 1000)).toBe(
          true,
        );
    }
    expect(pixels[pixels.length - 9]).toBeGreaterThan(140);
    const url = await page.evaluate((bytes) => {
      const blob = new Blob(
        [Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))],
        { type: "video/webm" },
      );
      return URL.createObjectURL(blob);
    }, readFileSync(path).toString("base64"));
    const { seconds, duration } = await page.evaluate(async (url) => {
      try {
        const video = document.createElement("video");
        const metadata = new Promise((resolve, reject) => {
          video.onloadedmetadata = () => resolve(video.duration);
          video.onerror = () => reject(Error("无法读取导出文件"));
        });
        video.src = url;
        video.muted = true;
        const ended = new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error("导出回放超时")), 8000);
          video.onended = () => {
            clearTimeout(timer);
            resolve(video.currentTime);
          };
        });
        await video.play();
        return { seconds: await ended, duration: await metadata };
      } finally {
        URL.revokeObjectURL(url);
      }
    }, url);
    expect(duration).toBeCloseTo(sound ? 2 : 1, 2);
    expect(Math.abs(seconds - (sound ? 2 : 1))).toBeLessThan(0.45);
    console.log("导出回放", seconds, "秒，音轨", sound);
  }
  await click("媒体");
  await pick("打开录像或截图");
  await click("关联对局");
  await field("新对局名称").fill("测试第一局");
  await field("视频起点").fill("0");
  await field("视频终点").fill("6");
  await click("保存关联");
  await click("添加书签");
  await field("标题").fill("开局回看");
  await field("视频起点").fill("1");
  await click("保存标记");
  await page.locator(".hl-original button").first().click();
  await expect(page.locator(".hl-reasons")).toContainText("手动书签");
  await field("高光结束").fill("8");
  await expect(page.getByRole("alert")).toContainText("跨越");
  await expect(button("确认收录")).toBeDisabled();
  await field("高光结束").fill("2");
  await field("片段标签").fill("开局,推进");
  await field("片段手记").fill("第一段手记");
  await page
    .getByRole("combobox", { name: "引用此片段的对局手记" })
    .selectOption({ index: 1 });
  await edit("红色推进", "1", "2");
  await click("收藏片段");
  await expect(button("收藏片段")).toHaveAttribute("aria-pressed", "true");
  await click("播放片段");
  await expect(button("暂停片段")).toBeVisible();
  await expect(button("播放片段")).toBeVisible();
  await expect
    .poll(() => page.locator(".hl-video").evaluate((v) => v.currentTime))
    .toBeCloseTo(2, 0);
  await picture("dark");
  await click("切换到浅色模式");
  await picture("light");
  await page.setViewportSize({ width: 390, height: 850 });
  await picture("mobile");
  await page.setViewportSize({ width: 1310, height: 980 });
  await click("导出单段");
  await expect(dialog).toContainText("00:01 – 00:02");
  await download(false);
  await click("回到原录像");
  await expect
    .poll(() => page.locator(".ml video").evaluate((v) => v.currentTime))
    .toBeGreaterThanOrEqual(1);
  await pick("打开录像或截图", second);
  await expect(page.locator(".ml-file-title")).toContainText("second.mp4");
  await expect
    .poll(() => page.locator(".ml video").evaluate((v) => v.videoWidth))
    .toBe(240);
  await page.locator(".ml video").evaluate((v) => {
    v.pause();
    v.currentTime = 9;
  });
  await click("新建高光");
  await edit("蓝色回防", "9", "10");
  await field("筛选录像").selectOption("");
  await field("筛选标签").selectOption("推进");
  await expect(rows).toHaveCount(1);
  await field("筛选标签").selectOption("");
  await field("筛选对局").selectOption({ index: 1 });
  await expect(rows).toHaveCount(1);
  await field("筛选对局").selectOption("");
  await tab("集锦 · 2");
  await click("上移 蓝色回防");
  await expect(rows.first()).toContainText("蓝色回防");
  await click("导出集锦");
  await dialog.getByLabel("保留原声").check();
  await picture("reel");
  await button("预览全部", dialog).click();
  await expect(dialog.locator("video")).toHaveJSProperty("muted", false);
  await expect(dialog.locator('[aria-current="true"]')).toContainText(
    "红色推进",
  );
  await expect(button("预览全部", dialog)).toBeVisible();
  await click("开始导出");
  await click("取消导出");
  await expect(button("开始导出")).toBeEnabled();
  await download(true);
  await click("复盘");
  await page.locator(".hl-notes button").first().click();
  await expect(field("片段名称")).toHaveValue("红色推进");
  await page.keyboard.press("Control+k");
  const search = dialog.getByRole("textbox", { name: "搜索当前档案" });
  await search.fill("回防");
  await dialog.getByRole("button", { name: /蓝色回防/ }).click();
  await expect(field("片段名称")).toHaveValue("蓝色回防");
  await page.keyboard.press("Control+k");
  await search.fill("第一段手记");
  await dialog.getByRole("button", { name: /红色推进/ }).click();
  await expect(field("片段名称")).toHaveValue("红色推进");
  await click("资料与设置");
  const file = page.waitForEvent("download");
  await click("备份当前档案");
  const buffer = readFileSync(await (await file).path());
  const saved = JSON.parse(buffer).profile;
  expect(saved.highlightReel).toHaveLength(2);
  page.once("dialog", (d) => d.accept());
  await field("从备份恢复").setInputFiles({
    name: "archive.json",
    mimeType: "application/json",
    buffer,
  });
  await expect(page.locator(".profile")).toContainText("恢复");
  await click("媒体");
  await click("高光片段");
  await tab("集锦 · 2");
  await expect(rows.first()).toContainText("蓝色回防");
  await expect(page.locator(".hl-offline")).toBeVisible();
  await picture("offline");
  await pick("重连原文件", second);
  await tab("收藏");
  await pick("重连原文件");
  await expect(page.getByRole("textbox", { name: "片段手记" })).toHaveValue(
    "第一段手记",
  );
  page.once("dialog", (d) => d.accept());
  await click("删除片段");
  await expect(rows).toHaveCount(0);
  await click("素材库");
  await expect(page.locator(".ml video")).toBeVisible();
  await expect(
    page.locator(".ml-entry").filter({ hasText: "开局回看" }),
  ).toBeVisible();
  await click("切换游戏");
  await click("添加游戏");
  await dialog.getByLabel("游戏名称", { exact: true }).fill("高光自建");
  await click("创建并切换");
  await click("媒体");
  await click("高光片段");
  await expect(rows).toHaveCount(0);
  await picture("empty");
  await click("素材库");
  await pick("打开录像或截图");
  await click("解析视频");
  await expect(button("重新解析")).toBeVisible({ timeout: 30000 });
  await click("高光片段");
  await expect(page.locator(".hl-reasons")).toContainText("画面变化线索");
  await click("忽略");
  await click("素材库");
  await click("重新解析");
  await expect(button("重新解析")).toBeVisible({ timeout: 30000 });
  await click("高光片段");
  await expect(rows).toHaveCount(0);
  await tab("已忽略");
  await click("确认收录");
  await expect(rows).toHaveCount(1);
  await field("筛选游戏").selectOption("splatoon3");
  await expect(field("筛选档案").locator("option:checked")).toHaveText(
    saved.name + " · 恢复",
  );
  await field("筛选档案").selectOption({ label: saved.name });
  await expect(rows.filter({ hasText: "蓝色回防" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "红色推进" })).toHaveCount(1);
  await field("筛选档案").selectOption({ label: saved.name + " · 恢复" });
  await expect(rows.filter({ hasText: "红色推进" })).toHaveCount(0);
  await click("素材库");
  const importReel = page.waitForEvent("filechooser");
  await click("打开录像或截图");
  await (await importReel).setFiles(reel);
  await expect(page.locator(".ml-file-title")).toContainText("reel.webm");
  const player = page.locator(".ml video");
  await expect.poll(() => player.evaluate((v) => v.duration)).toBeCloseTo(2, 2);
  await player.evaluate((v) => {
    v.pause();
    v.currentTime = 1.5;
  });
  await expect
    .poll(() => player.evaluate((v) => (v.seeking ? 0 : v.currentTime)))
    .toBeCloseTo(1.5, 1);
  await click("解析视频");
  await expect(button("重新解析")).toBeVisible({ timeout: 30000 });
  expect(errors).toEqual([]);
  console.log("通过高光推荐、确认、手记、导出、重连、忽略、筛选和隔离验证");
} catch (error) {
  if (page) {
    await page
      .screenshot({ path: join(output, "error.png"), fullPage: true })
      .catch(() => {});
    console.error((await page.locator("body").innerText()).slice(-900));
  }
  throw error;
} finally {
  await browser?.close();
  rmSync(work, { recursive: true, force: true });
}

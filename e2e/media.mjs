// Run from the project root after npm run build. Requires ffmpeg and a Chromium browser.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
const parent = process.env.TEST_WORK || tmpdir();
mkdirSync(parent, { recursive: true });
const work = mkdtempSync(join(parent, "ink-media-"));
const video = join(work, "sample.mp4");
let browser;
try {
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=12",
    "-t",
    "30",
    "-vcodec",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    video,
  ]);
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  // Exercise the file-input fallback, including reattachment without persistent file permissions.
  await page.addInitScript(() =>
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined }),
  );
  page.setDefaultTimeout(6000);
  await page.goto(
    pathToFileURL(resolve(process.env.MEDIA_PAGE || "dist/index.html")).href,
  );
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function openLibrary() {
    if (!(await page.locator(".ml").count()))
      await button("媒体").first().click();
    await expect(button("打开录像或截图")).toBeVisible();
  }
  async function choose(name) {
    const [picker] = await Promise.all([
      page.waitForEvent("filechooser"),
      button(name).click(),
    ]);
    await picker.setFiles(video);
    await expect(page.locator("video")).toBeVisible();
    await expect
      .poll(() => page.locator("video").evaluate((v) => v.duration))
      .toBe(30);
  }
  await openLibrary();
  await choose("打开录像或截图");
  const screen = page.locator(".ml-screen"),
    movie = screen.locator("video");
  await expect(movie).toHaveJSProperty("controls", false);
  await button("播放").click();
  await expect
    .poll(() => movie.evaluate((v) => v.currentTime))
    .toBeGreaterThan(0);
  await button("暂停").click();
  await expect(movie).toHaveJSProperty("paused", true);
  await button("静音").click();
  await expect(movie).toHaveJSProperty("muted", true);
  await button("取消静音").click();
  await expect(movie).toHaveJSProperty("muted", false);
  const volume = screen.getByLabel("音量");
  await expect(volume).toHaveValue("1");
  await volume.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(movie).toHaveJSProperty("volume", 0.99);
  const speed = screen.getByLabel("播放速度");
  await speed.selectOption("1.5");
  await expect(movie).toHaveJSProperty("playbackRate", 1.5);
  await speed.selectOption("1");
  await button("指定播放时间").click();
  await page.getByLabel("指定视频时间").fill("00:09");
  await button("确认跳转").click();
  await expect
    .poll(() => movie.evaluate((v) => v.currentTime >= 9 && !v.paused))
    .toBe(true);
  await button("暂停").click();
  await screen.getByLabel("播放进度").click();
  await expect
    .poll(() => movie.evaluate((v) => Math.abs(v.currentTime - 15) < 0.2))
    .toBe(true);
  await button("全屏").click();
  await expect
    .poll(() => screen.evaluate((el) => document.fullscreenElement === el))
    .toBe(true);
  await button("退出全屏").click();
  await expect
    .poll(() => page.evaluate(() => !document.fullscreenElement))
    .toBe(true);
  await movie.evaluate((v) => (v.currentTime = 0));
  for (const [title, start, end] of [
    ["第一局", "00:00", "00:15"],
    ["第二局", "00:15", "00:30"],
  ]) {
    await button("关联对局").click();
    await page.getByLabel("新对局名称").fill(title);
    await page.getByLabel("视频起点", { exact: true }).fill(start);
    await page.getByLabel("视频终点", { exact: true }).fill(end);
    await page.getByLabel("视频起点对应的局内已过时间").fill("0");
    await button("保存关联").click();
    await expect(
      page.locator(".ml-entry").filter({ hasText: title }),
    ).toBeVisible();
  }
  await page.getByPlaceholder("局内已过时间", { exact: false }).fill("00:05");
  await page
    .locator(".ml-entry")
    .filter({ hasText: "第二局" })
    .getByRole("button", { name: "按局内时间跳转" })
    .click();
  const playingAt = async (start) => {
    await expect
      .poll(() =>
        page
          .locator("video")
          .evaluate(
            (v, s) => !v.paused && v.currentTime >= s && v.currentTime < s + 2,
            start,
          ),
      )
      .toBe(true);
    await page.locator("video").evaluate((v, s) => {
      v.pause();
      v.currentTime = s;
    }, start);
  };
  await playingAt(20);
  await expect(page.getByText("局内 00:05", { exact: true })).toBeVisible();
  await button("截取前 8 后 5 秒").click();
  await expect(page.getByLabel("视频起点", { exact: true })).toHaveValue(
    "00:15",
  );
  await expect(page.getByLabel("结束（选填）")).toHaveValue("00:25");
  await page.getByLabel("标题", { exact: true }).fill("防守回看");
  await page.getByLabel("标签", { exact: true }).fill("救场, 例外");
  await page.getByLabel("私人笔记", { exact: true }).fill("不应出现在导出中");
  await button("保存标记").click();
  await expect(page.getByText("#救场 #例外")).toBeVisible();
  await expect(screen.locator("[data-kind=link]")).toHaveCount(2);
  const marker = screen.locator("button[data-kind=mark]");
  await marker.hover();
  await expect(marker).toHaveAccessibleName(/防守回看/);
  await expect(screen.getByRole("tooltip")).toHaveCount(0);
  await expect(marker).not.toHaveAccessibleName("不应出现在导出中");
  await marker.click();
  await playingAt(15);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button("导出清单").click(),
  ]);
  const list = readFileSync(await download.path(), "utf8");
  expect(JSON.parse(list).marks[0]).toMatchObject({
    time: 15,
    end: 25,
    title: "防守回看",
    matchTime: 0,
  });
  expect(list).not.toContain("不应出现在导出中");
  await page.reload();
  await openLibrary();
  await expect(page.getByText("未连接本地文件", { exact: true })).toBeVisible();
  await expect(
    page.getByText("不应出现在导出中", { exact: true }),
  ).toBeVisible();
  await choose("重连原文件");
  await page.locator("button.ml-name").filter({ hasText: "防守回看" }).click();
  await playingAt(15);
  await page.locator(".ml-screen").focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => page.locator("video").evaluate((v) => v.currentTime))
    .toBe(20);
  await page.keyboard.press("m");
  await expect(page.getByLabel("视频起点", { exact: true })).toHaveValue(
    "00:20",
  );
  await button("取消").last().click();
  await expect(page.getByText(/2 局 · 1 标记/)).toBeVisible();
  if (process.env.MEDIA_SHOT)
    await page.screenshot({ path: process.env.MEDIA_SHOT, fullPage: true });
  await button("记回放码").click();
  await page.getByLabel("回放码", { exact: true }).fill("LOCAL-INDEX-ONLY");
  await button("保存回放码").click();
  await expect(page.locator(".ml-code")).toContainText("LOCAL-INDEX-ONLY");
  await expect(page.locator("video")).toHaveCount(0);
  await button("添加书签").click();
  await page.getByLabel("局内起点", { exact: true }).fill("1:30");
  await page.getByLabel("标题", { exact: true }).fill("主机回看");
  await button("保存标记").click();
  await expect(
    page.locator(".ml-entry").filter({ hasText: "主机回看" }),
  ).toContainText("01:30");
  const image = join(work, "still.png");
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    video,
    "-frames:v",
    "1",
    image,
  ]);
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"),
    button("打开录像或截图").click(),
  ]);
  await picker.setFiles(image);
  await expect(page.locator(".ml-preview img")).toBeVisible();
  await button("写笔记").click();
  await page.getByLabel("标题", { exact: true }).fill("截图验证");
  await button("保存标记").click();
  await expect(
    page.locator(".ml-entry").filter({ hasText: "截图验证" }),
  ).toBeVisible();
  await page.locator(".ml").getByLabel("搜索素材").fill("救场");
  await expect(page.locator(".ml-list button")).toHaveCount(1);
  await page.locator(".ml-list button").click();
  await expect(page.locator("video")).toBeVisible();
  await expect
    .poll(() => page.locator("video").evaluate((v) => v.duration))
    .toBe(30);
  const different = join(work, "different.mp4");
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    video,
    "-t",
    "10",
    "-c",
    "copy",
    different,
  ]);
  async function replaceSource(approve) {
    const [picker] = await Promise.all([
      page.waitForEvent("filechooser"),
      button("重连原文件").click(),
    ]);
    const d = page.waitForEvent("dialog");
    const chooser = picker.setFiles(different);
    const dialog = await d;
    expect(dialog.message()).toContain("指纹不同");
    if (approve) await dialog.accept();
    else await dialog.dismiss();
    await chooser;
  }
  await replaceSource(false);
  await expect(
    page.getByRole("heading", { name: "sample.mp4", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("button").filter({ hasText: "对应局内" }),
  ).toHaveCount(2);
  await replaceSource(true);
  await expect(
    page.getByRole("heading", { name: "different.mp4", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("button").filter({ hasText: "对应局内" }),
  ).toHaveCount(0);
  await expect(
    page.getByText("超出录像时长，请检查起止时间", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("不应出现在导出中", { exact: true }),
  ).toBeVisible();
  const unreadable = {
    name: "corrupt.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("not an mp4"),
  };
  const [errorPicker] = await Promise.all([
    page.waitForEvent("filechooser"),
    button("打开录像或截图").click(),
  ]);
  await errorPicker.setFiles(unreadable);
  await expect(page.getByText("无法读取这份素材")).toBeVisible();
  await expect(page.getByRole("button", { name: "重连原文件" })).toBeVisible();
  expect(errors).toEqual([]);
  await verifyCoopRecording(browser, page.url(), video);
  console.log(
    "PASS: video, two battles, calibration, clipped mark, private export, reload, reattach, keyboard, code, screenshot, tags, changed-file cancel/confirm, decode failure",
  );
} finally {
  await browser?.close();
  rmSync(work, { force: true, recursive: true });
}

async function verifyCoopRecording(browser, url, video) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.addInitScript(() =>
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined }),
  );
  await page.goto(url);
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true });
  const open = async () => {
    await button("对局", page.locator(".rail")).click();
    await page.locator(".recordTabs button").last().click();
    await page
      .locator(".coopRowOpen")
      .filter({ hasText: "头目联合" })
      .first()
      .click();
  };
  const detail = page.getByRole("dialog", { name: "打工详情" });
  const picker = page.getByRole("dialog", { name: "关联录像" });
  const hp = detail.locator(".coopKingHealth");
  await open();
  await expect(hp).toHaveCount(0);
  await expect(button("关联录像")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button("媒体", page.locator(".rail")).click();
  const [file] = await Promise.all([
    page.waitForEvent("filechooser"),
    button("打开录像或截图").click(),
  ]);
  await file.setFiles(video);
  await expect(page.locator(".ml-screen video")).toBeVisible();
  await open();
  await button("关联录像").click();
  await expect(picker.getByRole("spinbutton")).toHaveCount(0);
  await picker.getByRole("combobox").selectOption({ label: "sample.mp4" });
  await button("保存关联", picker).click();
  await expect(hp).toHaveCount(0);
  await button("编辑录像关联").click();
  const preview = picker.locator("video");
  await expect.poll(() => preview.evaluate((el) => el.duration)).toBe(30);
  await preview.evaluate((el) => {
    el.currentTime = 2.5;
  });
  await button("标记当前时间", picker).click();
  const first = picker.getByLabel("横纲剩余血量（%）");
  await first.fill("101");
  await button("保存关联", picker).click();
  await expect(picker).toBeVisible();
  await first.fill("0");
  await picker.getByLabel("巨颚剩余血量（%）").fill("37.5");
  await button("保存关联", picker).click();
  await expect(hp.locator("meter")).toHaveCount(2);
  await expect(hp).toContainText("0%");
  await expect(hp).toContainText("37.5%");
  await expect(hp).not.toContainText("辰龙");
  await button("编辑录像关联").click();
  await first.fill("80");
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(hp).toBeVisible();
  await expect(hp).not.toContainText("80%");
  await detail.locator(".coopRecording .btn").click();
  const movie = page.locator(".ml-screen video");
  await expect
    .poll(() => movie.evaluate((el) => el.currentTime))
    .toBeGreaterThanOrEqual(2.5);
  const entry = page
    .locator(".ml-entry")
    .filter({ hasText: "生筋子系统交流道遗址" });
  await expect(entry).toContainText("00:02.5");
  await expect(
    page.getByRole("button", { name: /00:02\.5 打工复盘 生筋子系统交流道遗址/ }),
  ).toBeVisible();
  await entry.locator(".ml-name").click();
  await expect(hp).toContainText("37.5%");
  await page.reload();
  await open();
  await expect(hp).toContainText("37.5%");
  await button("编辑录像关联").click();
  await first.fill("");
  await picker.getByLabel("巨颚剩余血量（%）").fill("");
  await button("保存关联", picker).click();
  await expect(hp).toHaveCount(0);
  await button("编辑录像关联").click();
  await first.fill("60");
  await button("保存关联", picker).click();
  await detail.locator(".coopRecording .btn").click();
  page.once("dialog", (prompt) => prompt.accept());
  await button("移除素材").click();
  await expect(entry).toHaveCount(0);
  await open();
  await expect(hp).toHaveCount(0);
  await expect(detail.locator(".coopRecording .btn")).toHaveCount(0);
  if (await button("关联录像").count()) {
    await button("关联录像").click();
    await expect(
      picker.locator("option").filter({ hasText: "sample.mp4" }),
    ).toHaveCount(0);
  }
  expect(errors).toEqual([]);
  await page.close();
  console.log("PASS: 打工录像、时间标记、头目联合血量、清空与解除关联");
}

import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 870 } });
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.message));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  p.setDefaultTimeout(5000);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const save = () => expect(p.locator(".local")).toHaveText("已保存到本地");
  await p.goto(
    pathToFileURL(resolve(process.argv[2] || "dist/index.html")).href,
  );
  await click("切换游戏");
  await click("添加游戏");
  await p.getByLabel("游戏名称").fill("公开练习赛");
  const input = p.getByLabel("选择封面", { exact: true });
  await input.setInputFiles({
    name: "invalid.png",
    mimeType: "image/png",
    buffer: Buffer.from("<svg/>"),
  });
  await expect(p.getByRole("alert")).toContainText("有效");
  await input.setInputFiles("plugins/splatoon3/assets/art/world-pc-description_img.png");
  await expect(p.locator(".coverPreview img")).toBeVisible();
  await p.locator(".coverPreview img").evaluate((img) => img.decode());
  const box = await p.locator(".coverPreview").boundingBox();
  await p.mouse.move(box.x + 65, box.y + 45);
  await p.mouse.down();
  await p.mouse.move(box.x + 80, box.y + 55);
  await p.mouse.up();
  await expect(p.getByLabel("水平焦点")).not.toHaveValue("50");
  await click("居中");
  await expect(p.getByLabel("水平焦点")).toHaveValue("50");
  await expect(p.getByLabel("垂直焦点")).toHaveValue("50");
  await p.getByLabel("水平焦点").press("End");
  await p.getByLabel("垂直焦点").press("Home");
  await click("创建并切换");
  const cover = p.locator(".ga-banner img.gameCover");
  await expect(cover).toHaveCSS("object-position", "100% 0%");
  const src = await cover.getAttribute("src");
  expect(src.startsWith("data:image/webp;base64,")).toBeTruthy();
  await save();
  await p.reload();
  await expect(cover).toHaveAttribute("src", src);
  await click("资料与设置");
  const saved = p.waitForEvent("download");
  await click("备份当前档案");
  const buffer = await readFile(await (await saved).path());
  const game = JSON.parse(buffer).profile.game;
  expect(game.cover).toEqual({ data: src, x: 100, y: 0 });
  await click("切换游戏");
  await expect(p.locator(".gameCard img.gameCover")).toHaveAttribute(
    "src",
    src,
  );
  await click("编辑公开练习赛");
  await p.setViewportSize({ width: 360, height: 805 });
  await expect(p.locator(".coverPreview")).toBeVisible();
  expect(
    await p.locator("dialog").evaluate((d) => d.scrollWidth - d.clientWidth),
  ).toBeLessThanOrEqual(1);
  await click("移除封面");
  await click("保存修改");
  await click("总览");
  await expect(cover).toHaveCount(0);
  await p.setViewportSize({ width: 1270, height: 870 });
  await click("切换游戏");
  await click("切换到斯普拉遁 3");
  await click("切换游戏");
  await click("编辑公开练习赛");
  p.once("dialog", (d) => d.accept());
  await click("删除游戏");
  await save();
  await click("资料与设置");
  p.once("dialog", (d) => d.accept());
  await p
    .getByLabel("从备份恢复")
    .setInputFiles({
      name: "restore.json",
      mimeType: "application/json",
      buffer,
    });
  await expect(cover).toHaveAttribute("src", src);
  await expect(cover).toHaveCSS("object-position", "100% 0%");
  expect(
    await cover.evaluate(
      (img) => img.naturalWidth > 0 && img.naturalWidth <= 1440,
    ),
  ).toBeTruthy();
  await save();
  expect(errors).toEqual([]);
  console.log("通过：无效封面拒收、焦点设置、窄屏、重载、移除和备份恢复。");
} finally {
  await browser.close();
}

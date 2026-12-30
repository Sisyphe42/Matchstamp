import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  const button = (name, root = p) =>
    root.getByRole("button", { name, exact: true });
  const click = (name, root = p) => button(name, root).click();
  const gallery = p.locator(".stageGallery");
  const matches = p.locator(".battleCard");
  const tile = gallery.locator(".mapTile");
  const select = gallery.locator("select");
  const preview = p.locator(".stageMoment");
  const fit = async () => {
    const width = await p.evaluate(() =>
      Math.max(
        ...[
          document.documentElement,
          ...document.querySelectorAll("dialog[open]"),
        ].map((el) => el.scrollWidth - el.clientWidth),
      ),
    );
    expect(width).toBeLessThanOrEqual(1);
  };
  await p.goto(
    pathToFileURL(resolve(process.argv[2] || "dist/index.html")).href,
  );
  await expect(tile).toHaveCount(3);
  await p.keyboard.press("Control+k");
  const finder = p.locator(".finder input");
  await expect(finder).toBeFocused();
  await finder.fill("海女");
  await expect(p.locator(".findStage").first()).toBeVisible();
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("ArrowDown");
  await expect(p.locator(".findMatch").first()).toBeFocused();
  await p.keyboard.press("Enter");
  await expect(p.locator(".matchScore")).toContainText("海女美术大学");
  await p.keyboard.press("Escape");
  await p.getByLabel("时间范围").selectOption("all");
  for (const width of [320, 390, 720, 1024, 1080, 1440]) {
    await p.setViewportSize({ width, height: 980 });
    await fit();
    expect(
      await p
        .locator(".timeline")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  await p.getByLabel("时间范围").selectOption("latest");
  await click("对局", p.locator(".rail"));
  await click("卡片");
  await expect(matches).toHaveCount(50);
  await p.reload();
  await click("对局", p.locator(".rail"));
  await expect(matches).toHaveCount(50);
  await matches.first().getByRole("checkbox").check();
  await click("表格");
  await expect(
    p.locator("tbody tr").first().getByRole("checkbox"),
  ).toBeChecked();
  await click("卡片");
  await expect(matches.first().getByRole("checkbox")).toBeChecked();
  await click("清空选择");
  await click("下一页");
  await expect(matches).toHaveCount(50);
  await click("总览", p.locator(".rail"));
  await p.getByLabel("时间范围").selectOption("latest");
  await click("展开", gallery);
  await expect(tile).toHaveCount(6);
  expect(
    await gallery
      .locator(".stageScenery")
      .evaluateAll((imgs) => new Set(imgs.map((x) => x.src)).size),
  ).toBe(6);
  const line = p.locator(".timeline button").first();
  await line.hover();
  await expect(preview).toContainText("竹蛏疏洪道");
  await expect(preview.locator(".momentPhoto")).toBeVisible();
  await p.mouse.move(0, 0);
  await expect(preview).toHaveCount(0);
  await click("收起", gallery);
  await select.selectOption("area");
  await expect(tile).toHaveCount(2);
  await expect(p.locator(".timeline button")).toHaveCount(30);
  await expect(tile.first()).toContainText("海女美术大学");
  await tile.first().click();
  await expect(matches).toHaveCount(4);
  await expect(matches.locator(".bcStage").first()).toBeVisible();
  const drillChips = p.locator(".drillBar .chip");
  await matches.first().locator(".bcLocation b button").click();
  await matches.first().locator(".bcMeta b button").click();
  await expect(drillChips).toHaveCount(2);
  await expect(drillChips.first()).toContainText("海女美术大学");
  await drillChips.last().click();
  await expect(matches).toHaveCount(4);
  await drillChips.first().click();
  await expect(matches).toHaveCount(4);
  await matches.first().locator(".bcOpen").click();
  const score = p.locator(".matchScore");
  await expect(score.locator(".scoreScene")).toBeVisible();
  await expect(score).toContainText("海女美术大学");
  await p.setViewportSize({ width: 360, height: 840 });
  await fit();
  await score.getByTitle("查看同一地图的对局").click();
  await expect(matches).toHaveCount(4);
  await fit();
  await click("返回总览");
  await expect(select).toHaveValue("area");
  await fit();
  await p.setViewportSize({ width: 1340, height: 900 });
  await click("分析", p.locator(".rail"));
  await click("地图矩阵", p.locator(".ia-analysis"));
  await expect(p.locator(".matrixPhoto")).toHaveCount(6);
  await click("切换游戏");
  await p.getByLabel("游戏主题", { exact: true }).uncheck();
  await p.keyboard.press("Escape");
  await expect(p.locator(".matrixPhoto").first()).toBeHidden();
  await click("对局", p.locator(".rail"));
  await expect(matches.first().locator(".bcStage")).toBeHidden();
  await click("总览", p.locator(".rail"));
  await expect(tile.first()).toBeVisible();
  await expect(gallery.locator(".stageScenery").first()).toBeHidden();
  await click("资料与设置", p.locator(".rail"));
  await p.getByLabel("对战地图", { exact: true }).uncheck();
  await click("总览", p.locator(".rail"));
  await expect(gallery).toHaveCount(0);
  await expect(p.locator(".local")).toHaveText("已保存到本地");
  expect(errors).toEqual([]);
  console.log(
    "通过：场景预览、规则筛选、地图与对局联动、卡片翻页和刷新、简洁模式、窄屏与模块隐藏。",
  );
} finally {
  await browser.close();
}

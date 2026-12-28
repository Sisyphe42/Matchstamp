import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const url = pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.url().startsWith("http")) errors.push(request.url());
  });
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  const guide = page.getByRole("dialog", { name: "回场入门" });
  const welcome = page.getByRole("region", { name: "入门指南" });
  const press = (key) => page.keyboard.press(key);
  const fits = async () => {
    const wide = await page
      .locator(
        "html, .guideWelcome, .guideChoices, dialog[open], .guide, .guideSteps, .guidePreview, .guideFooter",
      )
      .evaluateAll((els) =>
        els
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.className || el.tagName),
      );
    expect(wide).toEqual([]);
  };

  await page.goto(url);
  await expect(welcome).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button("回场入门", welcome).click();
  await expect(guide.getByRole("heading", { level: 3 })).toBeFocused();
  await press("Control+k");
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await button("切换游戏 斯普拉遁 3", guide).click();
  await expect(page.getByRole("dialog", { name: "切换游戏" })).toBeVisible();
  await press("Escape");
  await button("回场入门").click();
  await button("切换档案 演示档案", guide).click();
  await expect(page.getByRole("dialog", { name: "本地档案" })).toBeVisible();
  await press("Escape");
  await button("回场入门").click();
  await button("下一步", guide).click();
  await guide.getByRole("slider").focus();
  await press("ArrowRight");
  await press("m");
  await expect(guide.getByRole("status")).toContainText("已标记 00:49");
  await press("Escape");
  await expect(button("继续回场入门")).toBeFocused();
  await page.reload();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(button("继续回场入门")).toBeVisible();
  await fits();
  await button("继续回场入门").click();
  await expect(guide.getByRole("slider")).toBeVisible();
  await expect(guide.getByRole("status")).not.toContainText("已标记");
  await fits();
  await button("上一步", guide).click();
  await fits();
  await button("3 本地备份", guide).click();
  await fits();
  await button("查看备份与恢复", guide).click();
  await expect(button("备份当前档案")).toBeFocused();
  await button("软件设置").click();
  await button("回场入门").click();
  await expect(guide.getByRole("heading", { level: 3 })).toContainText(
    "先选游戏",
  );
  await button("跳过引导", guide).click();
  await button("总览").click();
  await expect(button("回场入门", welcome)).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log(
    "PASS: first run, archive shortcuts, bookmark practice, resume, replay and narrow layout",
  );
} finally {
  await browser.close();
}

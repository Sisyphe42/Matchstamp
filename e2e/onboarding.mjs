import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const preview = process.env.MATCHREEL_PREVIEW;
const url =
  preview || pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const errors = [];
async function openPage() {
  const page = await browser.newPage({
    offline: !preview,
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(/^https?:/, (route) => {
    const request = new URL(route.request().url());
    if (preview && request.origin === new URL(preview).origin) {
      if (request.pathname === "/__matchreel/stat-config")
        return route.fulfill({ json: { configured: false } });
      if (
        !request.pathname.startsWith("/__matchreel/") ||
        request.pathname.startsWith("/__matchreel/splat-assets/")
      )
        return route.continue();
    }
    errors.push("Unexpected request to " + request.pathname);
    return route.abort();
  });
  return page;
}
try {
  const page = await openPage();
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  const guide = page.getByRole("dialog", { name: "回场入门" });
  const game = page.getByRole("dialog", { name: "斯普拉遁 3 入门" });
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
  await expect(button("斯普拉遁 3 入门", welcome)).toBeVisible();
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
  await press("End");
  await expect(guide.getByRole("slider")).toHaveValue("180");
  await button("回到书签 00:49", guide).click();
  await expect(guide.getByRole("slider")).toHaveValue("49");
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
  await button("斯普拉遁 3 入门", welcome).click();
  await fits();
  const results = game.getByRole("toolbar").getByRole("button");
  await expect(results).toHaveCount(6);
  await results.first().focus();
  await press("ArrowRight");
  await expect(results.nth(1)).toBeFocused();
  await press("Enter");
  const match = page.getByRole("dialog", { name: /示例结算/ });
  await expect(match.getByRole("table")).toHaveCount(2);
  const member = match.getByRole("button", { name: /名牌与配装/ }).first();
  await member.click();
  await expect(page.locator(".playerCardDialog[open]")).toBeVisible();
  await fits();
  await press("Escape");
  await expect(member).toBeFocused();
  await press("Escape");
  await expect(results.nth(1)).toBeFocused();
  await button("下一步", game).click();
  await fits();
  const failed = game.getByRole("button", { name: /失败/ });
  await failed.click();
  const shift = page.getByRole("dialog", { name: /示例打工/ });
  await expect(shift.getByRole("row", { name: /WAVE 3.*失败/ })).toBeVisible();
  await expect(shift.getByRole("table", { name: "成员表现" })).toBeVisible();
  await fits();
  await press("Escape");
  await expect(failed).toBeFocused();
  await press("Escape");
  await page.reload();
  await button("继续斯普拉遁 3 入门", welcome).click();
  await expect(failed).toBeVisible();
  await button("下一步", game).click();
  await expect(game.getByText(/同步/)).toHaveCount(preview ? 2 : 0);
  await fits();
  await button("完成", game).click();
  await expect(welcome).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "总览", exact: true }),
  ).toBeFocused();
  await expect(page.locator(".local")).toHaveText("本地存储");
  await page.reload();
  await expect(page.locator(".homeGrid")).toBeVisible();
  await expect(welcome).toHaveCount(0);

  const settings = async () => {
    await button("资料与设置").click();
    await button("软件设置").click();
  };
  await page.setViewportSize({ width: 1280, height: 800 });
  await settings();
  await button("斯普拉遁 3 入门").click();
  await button("3 导入战绩", game).click();
  await game.getByRole("button", { name: /本地文件/ }).click();
  await expect(page.locator(".dt-destination")).toContainText("我的档案");
  await press("Escape");
  await expect(page.locator(".profile")).toContainText("0 条记录");
  if (preview) {
    for (const source of ["stat.ink 同步", "Splashcat 同步"]) {
      await settings();
      await button("斯普拉遁 3 入门").click();
      await button("3 导入战绩", game).click();
      await game.getByText(source, { exact: true }).click();
      await expect(button(source)).toHaveAttribute("aria-pressed", "true");
      await press("Escape");
    }
  }
  await settings();
  await button("斯普拉遁 3 入门").click();
  await button("3 导入战绩", game).click();
  await game.getByRole("button", { name: /手记一局/ }).click();
  await expect(page.getByRole("dialog", { name: "手记一局" })).toBeVisible();
  await press("Escape");
  await button("切换游戏").click();
  await button("添加游戏").click();
  await page.getByLabel("游戏名称").fill("引导测试");
  await button("创建并切换").click();
  await expect(page.locator(".ga-banner")).toBeVisible();
  await settings();
  await expect(button("斯普拉遁 3 入门")).toHaveCount(0);
  await button("回场入门").click();
  await expect(guide).toContainText("引导测试");
  await press("Escape");

  const folded = await openPage();
  await folded.goto(url);
  for (const title of ["回场入门", "斯普拉遁 3 入门"]) {
    await button(title, folded).click();
    await button("下一步", folded).click();
    await folded.keyboard.press("Escape");
  }
  await button("收起入门指南", folded).click();
  await folded.reload();
  await expect(folded.locator(".homeGrid")).toBeVisible();
  await expect(folded.locator(".guideWelcome")).toHaveCount(0);
  await button("资料与设置", folded).click();
  await button("软件设置", folded).click();
  await button("继续回场入门", folded).click();
  await expect(
    folded.getByRole("slider", { name: "练习录像进度" }),
  ).toBeVisible();
  await button("跳过引导", folded).click();
  await button("继续斯普拉遁 3 入门", folded).click();
  await expect(folded.getByRole("button", { name: /失败/ })).toBeVisible();
  await folded.close();

  const fresh = await openPage();
  await fresh.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("Unavailable");
      },
    }),
  );
  await fresh.goto(url);
  await button("斯普拉遁 3 入门", fresh).click();
  await button("跳过引导", fresh).click();
  await expect(button("回场入门", fresh)).toBeFocused();
  await button("回场入门", fresh).click();
  await button("下一步", fresh).click();
  await fresh.keyboard.press("Escape");
  await button("收起入门指南", fresh).click();
  await expect(fresh.locator(".guideWelcome")).toHaveCount(0);
  await button("资料与设置", fresh).click();
  await button("软件设置", fresh).click();
  await expect(button("斯普拉遁 3 入门", fresh)).toBeVisible();
  await button("继续回场入门", fresh).click();
  await expect(
    fresh.getByRole("slider", { name: "练习录像进度" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
  console.log(
    "PASS: independent guides, rehearsal, keyboard, resume, replay, imports, game isolation and storage fallback",
  );
} finally {
  await browser.close();
}

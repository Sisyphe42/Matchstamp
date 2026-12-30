import { chromium, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const url = pathToFileURL(resolve(process.argv[2] || "dist/index.html")).href;

try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 970 } });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url()))
      errors.push("Unexpected remote request: " + r.url());
  });
  await p.addInitScript(() =>
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined }),
  );
  const dialog = p.getByRole("dialog");
  const button = (name, scope = p) =>
    scope.getByRole("button", { name, exact: true });
  const saved = () => expect(p.locator(".local")).toHaveText("已保存到本地");
  const profile = p.locator(".profile");
  const games = () => button("切换游戏").click();
  const theme = dialog.getByLabel("游戏主题", { exact: true });
  const gameName = dialog.getByLabel("游戏名称", { exact: true });
  const ink = p.locator(".shell.ink-mode");
  const title = p.locator(".ga-banner h2");
  const token = "西湾冲线";
  const file = token + ".png";
  const driver = "二号车手";
  const custom = "环岛挑战";
  const renamed = "环岛锦标赛";
  const builtin = "斯普拉遁 3";

  async function switchGame(name) {
    await games();
    await button("切换到" + name, dialog).click();
    await expect(dialog).toHaveCount(0);
  }
  async function search(count) {
    await p.getByTitle("全局搜索").click();
    await dialog.locator("input").fill(token);
    await expect(
      dialog.getByText("素材与书签 · " + count, { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", {
        name: new RegExp("全部\\s*" + count + "\\s*场对局"),
      }),
    ).toBeVisible();
    await expect(button(file, dialog)).toHaveCount(count);
    await p.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  async function fits() {
    await p.evaluate(() => document.fonts.ready);
    const overflow = await p.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll("dialog[open]"),
      ].map((el) => el.scrollWidth - el.clientWidth),
    );
    expect(Math.max(...overflow)).toBeLessThanOrEqual(1);
  }

  await p.goto(url);
  await expect(ink).toBeVisible();
  await expect(p.locator(".hero .poster")).toBeVisible();
  await expect(p.locator(".hero .poster img")).toHaveCount(3);
  await expect(p.locator(".weaponPanel .weaponSticker")).toHaveCount(4);
  expect(
    await p
      .locator(".hero img,.weaponPanel img")
      .evaluateAll((images) =>
        images.every(
          (img) => img.src.startsWith("data:image/") && img.naturalWidth > 0,
        ),
      ),
  ).toBe(true);
  for (const result of ["win", "lose"]) {
    const bar = p.locator(".barChart i." + result).first();
    await expect(bar).toBeVisible();
    expect(
      await bar.evaluate((el) => getComputedStyle(el).backgroundColor),
    ).not.toBe("rgba(0, 0, 0, 0)");
  }
  await expect(profile).toContainText("演示档案");
  await expect(button("日程")).toBeVisible();
  await games();
  await expect(theme).toBeChecked();
  await expect(dialog.locator(".gameInfo")).toContainText("演示档案");
  await button("添加游戏", dialog).click();
  await gameName.fill(builtin);
  await button("创建并切换", dialog).click();
  await expect(dialog.getByRole("alert")).toContainText("内置");
  await gameName.fill(custom);
  for (const style of ["街机", "竞技", "战术", "竞速"]) {
    await button(style, dialog).click();
    await expect(button(style, dialog)).toHaveAttribute("aria-pressed", "true");
  }
  await button("创建并切换", dialog).click();
  await expect(title).toHaveText(custom);
  await expect(p.locator(".gameButton i")).toHaveAttribute(
    "data-skin",
    "racing",
  );
  await expect(ink).toHaveCount(0);
  await expect(button("日程")).toHaveCount(0);
  await expect(button("退出演示")).toHaveCount(0);
  await expect(profile).toContainText("0 条记录");
  await profile.click();
  await expect(dialog).not.toContainText("演示档案");
  p.once("dialog", (d) => d.accept(driver));
  await button("创建档案", dialog).click();
  await expect(profile).toContainText(driver);
  await expect(title).toHaveText(custom);

  await button("手记一局", p.locator(".ga-banner")).click();
  await dialog.getByLabel("标题", { exact: true }).fill(token);
  await dialog.getByLabel("地图 / 场地").fill("夜港");
  await dialog.getByLabel("结果").selectOption("win");
  await button("保存对局", dialog).click();
  await expect(p.locator(".ga-match")).toContainText(token);
  await expect(p.locator(".ga-banner")).toContainText("胜率 100%");
  // Use an actual PNG without requiring external media files or codecs.
  const buffer = await p.locator(".ga-banner").screenshot();
  await button("媒体", p.locator(".rail")).click();
  const [picker] = await Promise.all([
    p.waitForEvent("filechooser"),
    button("打开录像或截图").click(),
  ]);
  await picker.setFiles({ name: file, mimeType: "image/png", buffer });
  await expect(p.locator(".ml-list")).toContainText(file);
  await search(1);
  await saved();

  await switchGame(builtin);
  await expect(ink).toBeVisible();
  await expect(profile).toContainText("演示档案");
  await profile.click();
  await expect(dialog).not.toContainText(driver);
  await p.keyboard.press("Escape");
  await search(0);
  await button("媒体", p.locator(".rail")).click();
  await expect(p.locator(".ml")).toBeVisible();
  await expect(p.locator(".ml")).not.toContainText(file);
  await saved();
  await p.reload();
  await expect(profile).toContainText("演示档案");

  // The active custom profile is the second profile, not the fallback.
  await switchGame(custom);
  await expect(profile).toContainText(driver);
  await expect(p.locator(".ga-match")).toContainText(token);
  await search(1);
  await games();
  await button("编辑" + custom, dialog).click();
  await gameName.fill(renamed);
  await button("竞技", dialog).click();
  await button("保存修改", dialog).click();
  if (await dialog.count()) await p.keyboard.press("Escape");
  await expect(title).toHaveText(renamed);
  await saved();
  await p.reload();
  await expect(title).toHaveText(renamed);
  await expect(p.locator(".gameButton i")).toHaveAttribute(
    "data-skin",
    "arena",
  );
  await expect(profile).toContainText(driver);
  await expect(p.locator(".ga-match")).toContainText(token);
  await profile.click();
  const firstProfile = dialog.getByRole("button", { name: /^我的档案/ });
  await expect(firstProfile).toContainText("0 条记录");
  await firstProfile.click();
  await expect(title).toHaveText(renamed);
  await search(0);
  await profile.click();
  await dialog.getByRole("button", { name: new RegExp(driver) }).click();
  await search(1);

  await p.setViewportSize({ width: 375, height: 812 });
  await expect(title).toHaveText(renamed);
  await fits();
  await games();
  await fits();
  await button("切换到" + builtin, dialog).click();
  await expect(ink).toBeVisible();
  await fits();
  await games();
  await theme.uncheck();
  await expect(p.locator(".hero .poster")).toBeHidden();
  await expect(ink).toHaveCount(0);
  await p.keyboard.press("Escape");
  await fits();
  await saved();
  await p.reload();
  await expect(p.locator(".shell")).toBeVisible();
  await expect(ink).toHaveCount(0);
  await games();
  await expect(theme).not.toBeChecked();
  await theme.check();
  await expect(ink).toBeVisible();
  await button("编辑" + renamed, dialog).click();
  p.once("dialog", (d) => d.dismiss());
  await button("删除游戏", dialog).click();
  await expect(gameName).toHaveValue(renamed);
  p.once("dialog", (d) => d.accept());
  await button("删除游戏", dialog).click();
  await saved();
  await p.reload();
  await games();
  await expect(button("切换到" + renamed, dialog)).toHaveCount(0);
  await expect(button("切换到" + builtin, dialog)).toBeVisible();
  expect(errors).toEqual([]);
  console.log(
    "通过：跨游戏与档案隔离、手录和截图搜索、返回与重载记忆、改名、窄屏及主题开关。",
  );
} finally {
  await browser.close();
}

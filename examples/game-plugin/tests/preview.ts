import { expect, type Page } from "@playwright/test";

export async function testExample(page: Page, url: string) {
  page.setDefaultTimeout(6500);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const pluginSettings = async () => {
    await click("资料与设置");
    await click("插件设置");
  };
  const frame = page.frameLocator(".pluginPage iframe");
  const frameButton = (name: string) =>
    frame.getByRole("button", { name, exact: true });
  const read = page.locator("#plugin-read");
  const count = frame.locator("#count");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(url);
  await click("切换游戏");
  await click("添加游戏");
  await page.getByLabel("游戏名称").fill("联赛验收");
  await click("创建并切换");
  await pluginSettings();
  await page.locator("#plugin-picker").selectOption("league-kit");
  await click("总览");
  await page.locator(".pageStage .pluginShortcuts button").click();
  await frameButton("管理读取权限").click();
  await read.check();
  await page.locator("#plugin-mode").selectOption("训练赛");
  await page.locator("#plugin-pref-team").fill("半岛联合队");
  await page.locator("#plugin-pref-window").selectOption("最近 10 局");
  await click("训练清单");
  const task = frame.getByRole("textbox", { name: "训练任务" });
  await task.fill("确认两侧空档");
  await task.press("Enter");
  const check = frame.getByRole("checkbox", { name: "确认两侧空档" });
  await check.check();
  await expect(count).toContainText("1 / 1");
  await task.fill("二次传球");
  await frameButton("添加").click();
  await expect(count).toContainText("1 / 2");
  await frameButton("查看战报 ↗").click();
  await expect(frame.locator("#team")).toHaveText("半岛联合队");
  await expect(frame.locator("#subtitle")).toContainText(
    "最近 10 局 · 1 项训练待完成",
  );
  await frameButton("手记一局").click();
  const field = (name: string) =>
    page.locator('.ga-form [name="' + name + '"]');
  await expect(field("mode")).toHaveValue("训练赛");
  await field("title").fill("本机标题");
  await field("notes").fill("私密笔记");
  await field("stage").fill("公园球场");
  await field("result").selectOption("win");
  await field("ours").fill("3");
  await field("theirs").fill("1");
  await field("title").press("Enter");
  const match = frame.locator(".match");
  await expect(match).toContainText("公园球场");
  await expect(frame.locator("#metrics")).toContainText("100%");
  expect(
    await frame.locator("body").evaluate(
      () =>
        window.matchstamp.apiVersion === 2 &&
        Object.isFrozen(window.matchstamp) &&
        window.matchstamp === Reflect.get(window, "matchreel"),
    ),
  ).toBe(true);
  const records = await frame.locator("body").evaluate(
    () =>
      new Promise((resolve) => {
        const dispose = window.matchstamp.subscribe((c) => resolve(c.records));
        dispose();
      }),
  );
  expect(records).toEqual([
    expect.objectContaining({ stage: "公园球场", ours: 3, theirs: 1 }),
  ]);
  expect(JSON.stringify(records)).not.toMatch(/本机标题|私密笔记/);
  await match.click();
  await expect(field("title")).toHaveValue("本机标题");
  await click("关闭");
  await click("切换到浅色模式");
  const ink = await page
    .locator(".pluginPage")
    .evaluate((el) => getComputedStyle(el).getPropertyValue("--ink").trim());
  await expect
    .poll(() =>
      frame
        .locator("html")
        .evaluate((el) =>
          getComputedStyle(el).getPropertyValue("--mr-ink").trim(),
        ),
    )
    .toBe(ink);
  await pluginSettings();
  await read.uncheck();
  await click("赛季战报");
  await expect(frameButton("管理读取权限")).toBeVisible();
  await expect(match).toHaveCount(0);
  await page.reload();
  await click("训练清单");
  await expect(count).toContainText("1 / 2");
  await expect(check).toBeChecked();
  await pluginSettings();
  await read.check();
  await click("档案资料");
  await click("管理档案");
  page.once("dialog", (d) => d.accept("替补"));
  await click("创建档案");
  await pluginSettings();
  await expect(read).not.toBeChecked();
  await expect(page.locator("#plugin-pref-team")).toHaveValue("半岛联合队");
  await expect(page.locator("#plugin-pref-window")).toHaveValue("全部对局");
  await click("训练清单");
  await expect(frame.getByRole("checkbox")).toHaveCount(0);
  await expect(count).toContainText("小目标");
  expect(errors).toEqual([]);
}

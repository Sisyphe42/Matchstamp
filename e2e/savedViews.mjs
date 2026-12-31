import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
try {
  const p = await browser.newPage({ offline: true, reducedMotion: "reduce" });
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(
    pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href,
  );
  const picker = p.getByRole("combobox", { name: "我的视图" });
  const save = p.getByTitle("保存视图", { exact: true });
  const remove = p.getByTitle("删除视图", { exact: true });
  const locked = p.getByTitle("内置视图不能删除", { exact: true });
  const tools = p.locator(".scopeTools");
  const nav = (name) =>
    p.locator(".rail").getByRole("button", { name, exact: true });
  const saved = () => expect(p.locator(".local")).toHaveText("已保存到本地");
  const answer = async (target, response) => {
    const [dialog] = await Promise.all([
      p.waitForEvent("dialog"),
      target.click(),
      new Promise((resolve) =>
        p.once("dialog", async (d) => {
          if (response === false) await d.dismiss();
          else
            await d.accept(typeof response === "string" ? response : undefined);
          resolve();
        }),
      ),
    ]);
    return dialog.message();
  };
  const positions = () =>
    tools.evaluate((el) => {
      const bounds = (node) => {
        const rect = node.getBoundingClientRect();
        return [rect.x, rect.y, rect.width, rect.height].map(Math.round);
      };
      return [...el.querySelectorAll("select, button")].map(bounds);
    });
  const fit = async (width) => {
    await p.setViewportSize({ width, height: 920 });
    await p.evaluate(() => document.fonts.ready);
    const info = await tools.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const items = [...el.querySelectorAll("select, button")].map((e) =>
        e.getBoundingClientRect(),
      );
      return {
        gap: Math.max(
          items[3].left - items[2].right,
          items[3].top - items[2].bottom,
        ),
        fits: items.every(
          (r) => r.left >= rect.left - 1 && r.right <= rect.right + 1,
        ),
        overflow: el.scrollWidth - el.clientWidth,
        overlap: items.some((item, i) =>
          items
            .slice(i + 1)
            .some(
              (other) =>
                Math.min(other.right, item.right) >
                  Math.max(other.left, item.left) &&
                Math.min(other.bottom, item.bottom) >
                  Math.max(other.top, item.top),
            ),
        ),
      };
    });
    expect(info, String(width)).toMatchObject({ fits: true, overlap: false });
    expect(info.gap, String(width)).toBeGreaterThanOrEqual(9);
    expect(info.overflow, String(width)).toBeLessThanOrEqual(1);
  };

  await expect(picker.locator('optgroup[label^="内置"] option')).toHaveText([
    "复盘收藏",
    "KO 速胜",
  ]);
  await expect(remove).toBeDisabled();
  const name = "最近活跃日 · 对局和复盘".repeat(4);
  await answer(save, name);
  await saved();
  await expect(picker).toHaveAttribute("title", name);
  await expect(remove).toBeEnabled();
  await expect(
    picker.locator('optgroup[label="自定义视图"] option'),
  ).toHaveText([name]);
  for (const width of [320, 360, 390, 540, 768, 960, 1024, 1280, 1440]) {
    await fit(width);
    const before = await positions();
    await save.hover();
    await picker.focus();
    expect(await positions()).toEqual(before);
    await picker.selectOption({ label: "KO 速胜" });
    await expect(locked).toBeDisabled();
    expect(await positions(), "内置视图 " + width).toEqual(before);
    await picker.selectOption({ label: name });
    await expect(remove).toBeEnabled();
    expect(await positions(), "自定义视图 " + width).toEqual(before);
  }
  await answer(save, "复盘收藏");
  await expect(picker.locator('optgroup[label^="内置"] option')).toHaveCount(2);
  await expect(picker.locator("option")).toHaveCount(4);
  expect(await answer(remove, false)).toContain(name);
  await expect(picker).toHaveAttribute("title", name);
  await answer(remove, true);
  await saved();
  await expect(remove).toBeDisabled();
  await expect(picker.locator("option")).toHaveCount(3);
  await expect(p.getByLabel("时间范围", { exact: true })).toHaveValue("latest");
  await nav("对局").click();
  await picker.selectOption({ label: "复盘收藏" });
  await expect(locked).toBeDisabled();
  await expect(p.locator(".scopeBar .chip").first()).toContainText("收藏");
  await answer(save, "收藏副本");
  await saved();
  await expect(remove).toBeEnabled();
  await nav("资料与设置").click();
  await expect(p.locator(".settingListItem .viewLock")).toHaveCount(2);
  const row = p.locator(".settingListItem").filter({ hasText: "收藏副本" });
  await row.getByRole("button", { name: "设为默认" }).click();
  await saved();
  await p.evaluate(() =>
    history.replaceState(null, "", location.pathname + location.search),
  );
  await p.reload();
  await expect(picker).toHaveAttribute("title", "收藏副本");
  await p.getByRole("button", { name: "重置", exact: true }).first().click();
  await answer(save, "第二个视图");
  await saved();
  await nav("资料与设置").click();
  const del = row.getByRole("button", { name: "删除", exact: true });
  expect(await answer(del, false)).toContain("默认视图");
  await expect(del).toBeVisible();
  await answer(del, true);
  await saved();
  await p.evaluate(() =>
    history.replaceState(null, "", location.pathname + location.search),
  );
  await p.reload();
  await expect(picker).toHaveValue("");
  await expect(picker.locator("option")).toHaveCount(4);
  await expect(p.locator(".scopeBar .chip")).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log("通过筛选栏布局、内置视图保护、保存、取消、删除与默认视图恢复");
} finally {
  await browser.close();
}

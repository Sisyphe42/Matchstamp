// Run against the offline build in an isolated browser profile.
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    offline: true,
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href,
  );
  const home = page.locator(".homeGrid");
  const timeline = home.locator(".timeline button");
  const bars = home.locator(".barChart button");
  const metrics = home.locator(".totals button");
  const dialog = page.getByRole("dialog");
  const press = (key) => page.keyboard.press(key);
  const checkDialog = async (trigger) => {
    await press("Enter");
    await expect(dialog).toBeVisible();
    await press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  };
  const fits = async (locator) => {
    const overflow = await locator.evaluateAll((els) =>
      els
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className),
    );
    expect(overflow).toEqual([]);
  };

  await expect(timeline).toHaveCount(30);
  await expect(bars).toHaveCount(20);
  await expect(home.locator(".timeline [tabindex='0']")).toHaveCount(1);
  await home.locator(".sourceBtn").focus();
  await press("Tab");
  await expect(timeline.first()).toBeFocused();
  await expect(home.locator(".stageMoment")).toContainText("竹蛏疏洪道");
  await press("ArrowRight");
  await expect(timeline.nth(1)).toBeFocused();
  await expect(bars.nth(1)).toHaveClass(/isPreview/);
  await press("End");
  await expect(timeline.last()).toBeFocused();
  await press("ArrowLeft");
  await expect(timeline.nth(28)).toBeFocused();
  await checkDialog(timeline.nth(28));
  await press("Home");
  await expect(timeline.first()).toBeFocused();
  await press("Tab");
  await expect(home.locator(".timelineCaption button")).toBeFocused();

  await home.getByRole("button", { name: "查看较早对局" }).click();
  await bars.first().focus();
  await press("ArrowRight");
  await page.setViewportSize({ width: 320, height: 820 });
  await expect(home.locator(".plotPages")).toContainText("1–5 / 30 局");
  const readout = home.locator(".plotReadout");
  await expect(readout).toContainText(/胜.*真格蛤蜊.*金眼鲷美术馆/);
  await fits(readout);
  await checkDialog(bars.nth(1));
  await press("Tab");
  await expect(readout).toHaveText("从早到晚");
  await timeline.last().focus();
  await expect(bars.last()).toHaveAccessibleName(/第 30 局/);
  await bars.last().click();
  await expect(dialog).toBeVisible();
  await press("Escape");
  await expect(bars.last()).toBeFocused();

  await page.setViewportSize({ width: 360, height: 820 });
  await metrics.last().click();
  await expect(metrics.last()).toHaveAttribute("aria-pressed", "true");
  await expect(home.getByRole("heading", { name: "逐局涂地量" })).toBeVisible();
  await expect(bars.last()).toHaveAccessibleName(/第 30 局.*涂地量/);
  const earlier = home.getByRole("button", { name: "查看较早对局" });
  const later = home.getByRole("button", { name: "查看较新对局" });
  await expect(later).toBeDisabled();
  const scale = await home.locator(".yAxis").innerText();
  const indices = [];
  for (let i = 0; i < 20; i++) {
    expect(await home.locator(".yAxis").innerText()).toBe(scale);
    indices.unshift(...(await bars.locator("small").allTextContents()));
    if (await earlier.isDisabled()) break;
    await earlier.click();
  }
  expect(indices.map(Number)).toEqual(
    Array.from({ length: 30 }, (_, i) => i + 1),
  );
  await expect(earlier).toBeFocused();
  await later.click();
  await bars.first().focus();
  await press("ArrowRight");
  await expect(bars.nth(1)).toBeFocused();
  const selected = await bars.nth(1).getAttribute("aria-label");
  await timeline.last().hover();
  await expect(bars.nth(1)).toBeFocused();
  await page.mouse.move(0, 0);
  await expect(bars.nth(1)).toHaveAccessibleName(selected);
  await expect(bars.nth(1)).toHaveClass(/isPreview/);
  await checkDialog(bars.nth(1));
  await press("Tab");
  await home.locator(".sourceBtn").focus();
  await checkDialog(home.locator(".sourceBtn"));
  const recent = home.getByRole("table", { name: "最近对局" });
  await expect(recent.getByRole("columnheader")).toHaveCount(11);
  await expect(recent.getByRole("columnheader", { name: "收藏" })).toHaveCount(
    1,
  );
  const first = recent.getByRole("row").nth(1);
  await expect(first.getByRole("img", { name: "胜" })).toBeVisible();
  await expect(first).toContainText("632p");
  const favorite = first.getByRole("button", { name: /^收藏 .*金眼鲷美术馆/ });
  await expect(favorite).toHaveAttribute("aria-pressed", "false");
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await favorite.click();
  const match = first.getByRole("button", { name: /查看对局/ });
  await match.focus();
  await checkDialog(match);
  await expect(
    home.getByRole("rowheader", { name: "真格塔楼", exact: true }),
  ).toBeVisible();
  await expect(
    home.getByRole("button", { name: /真格塔楼 · KO 胜 · 1 局/ }),
  ).toBeVisible();
  await expect(
    home.locator(".mapTile").first().locator(".mapRun i"),
  ).toHaveText(["胜", "胜", "负", "胜", "胜", "胜", "胜"]);
  await page.getByLabel("时间范围").selectOption("all");
  await expect(timeline).toHaveCount(30);
  await home.locator(".plotActions summary").click();
  await expect(
    home.getByRole("table", { name: "逐局数据表" }).getByRole("row"),
  ).toHaveCount(31);
  for (const width of [320, 360, 390, 732, 768, 1061, 1280, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    await fits(
      page.locator(
        "html, .hero, .timeline, .totals, .totals button, .chartPanel, .homeTable, .recent, .recent tr, .ruleSummary, .mapRun",
      ),
    );
    for (const series of [timeline, bars]) {
      await expect
        .poll(() =>
          series.evaluateAll((buttons) =>
            Math.min(
              ...buttons.map((b) => Math.min(b.clientWidth, b.clientHeight)),
            ),
          ),
        )
        .toBeGreaterThanOrEqual(24);
    }
  }
  await page.getByRole("button", { name: "切换游戏" }).click();
  await page.getByRole("checkbox", { name: "游戏主题" }).uncheck();
  await press("Escape");
  await page.setViewportSize({ width: 320, height: 820 });
  await expect(page.locator(".shell.simple")).toBeVisible();
  await expect(home.locator(".mapRun").first()).toBeHidden();
  await expect(home.locator(".poster")).toBeHidden();
  await fits(
    page.locator("html, .homeTable, .recent, .timeline, .totals, .chartPanel"),
  );
  expect(errors).toEqual([]);
  console.log("总览通过 · 逐局预览、键盘定位、焦点回退、图表分页和窄屏尺寸");
} finally {
  await browser.close();
}

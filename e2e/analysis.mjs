// Build first, then run node e2e/analysis.mjs in an isolated Playwright profile.
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const app = pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const page = await browser.newPage({
  colorScheme: "dark",
  viewport: { width: 1410, height: 960 },
});
page.setDefaultTimeout(5000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const go = () =>
  page.getByRole("button", { name: "分析", exact: true }).first().click();
const view = page.locator(".ia-analysis");
const button = (name) => view.getByRole("button", { name, exact: true });
const run = async (name) => button(name).click();
const grid = view.locator(".ia-grid");
const tabSpecs = [
  { name: "表现趋势", heading: "个人表现" },
  { name: "规则与模式", heading: "模式 × 规则" },
  { name: "地图矩阵", heading: "地图 × 规则" },
  { name: "武器", heading: "武器使用情况" },
  { name: "终局", heading: "终局比分" },
  { name: "A/B 对比", heading: "对比范围" },
];
const tabNav = view.locator(".ia-sections nav");
const tabButtons = tabNav.locator("button");
const measureTabs = () =>
  tabButtons.evaluateAll((els) =>
    els.map((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        text: (el.textContent ?? "").trim(),
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        padding: style.padding,
        borderWidth: style.borderWidth,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        pressed: el.getAttribute("aria-pressed"),
      };
    }),
  );

async function verifyTabs(inkMode, color) {
  await expect(page.locator("html")).toHaveAttribute("data-color", color);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(tabButtons).toHaveCount(tabSpecs.length);
  const initial = await measureTabs();
  expect(initial.map((t) => t.text)).toEqual(tabSpecs.map((t) => t.name));

  for (const spec of tabSpecs) {
    const activeBtn = tabNav.getByRole("button", {
      name: spec.name,
      exact: true,
    });
    await activeBtn.click();
    await expect(
      view.getByRole("heading", { name: spec.heading, exact: true }),
    ).toBeVisible();

    const current = await measureTabs();
    const pressed = current.filter((t) => t.pressed === "true");
    expect(pressed).toHaveLength(1);
    expect(pressed[0].text).toBe(spec.name);

    for (let i = 0; i < initial.length; i++) {
      for (const prop of ["padding", "borderWidth", "fontSize", "fontWeight"]) {
        expect(current[i][prop]).toBe(initial[i][prop]);
      }
      for (const prop of ["x", "y", "width", "height"]) {
        expect(
          Math.abs(current[i][prop] - initial[i][prop]),
          `${color} ${inkMode ? "ink-mode" : "simple"} tab ${spec.name} shifted ${current[i].text}.${prop}: ${initial[i][prop]} -> ${current[i][prop]}`,
        ).toBeLessThanOrEqual(0.5);
      }
    }

    await activeBtn.hover();
    const expected = await activeBtn.evaluate((el, isInk) => {
      const style = getComputedStyle(el);
      const probe = document.createElement("span");
      probe.style.color = style.getPropertyValue(
        isInk ? "--on-solid" : "--accent",
      );
      probe.style.backgroundColor = style.getPropertyValue("--solid-hover");
      probe.style.display = "none";
      document.body.appendChild(probe);
      const { color, backgroundColor } = getComputedStyle(probe);
      probe.remove();
      return { color, backgroundColor };
    }, inkMode);
    await expect(activeBtn).toHaveCSS("color", expected.color);
    if (inkMode) {
      await expect(activeBtn).toHaveCSS(
        "background-color",
        expected.backgroundColor,
      );
    }
    const styles = await activeBtn.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, backgroundColor: cs.backgroundColor };
    });
    expect(styles.color).not.toBe(styles.backgroundColor);
    expect(styles.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(styles.backgroundColor).not.toBe("transparent");

    const noHorizontalOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    );
    expect(noHorizontalOverflow).toBe(true);
  }
}

async function verifyBothColors(inkMode) {
  const toggle = page.locator(".colorToggle");
  await verifyTabs(inkMode, "dark");
  await toggle.click();
  await verifyTabs(inkMode, "light");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-color", "dark");
}

try {
  await page.goto(app);
  await go();
  await expect(page.locator(".shell.ink-mode")).toHaveCount(1);
  await verifyBothColors(true);
  await run("表现趋势");
  await expect(view.locator(".ia-plot button")).toHaveCount(30);
  await run("按日");
  await expect(view.locator(".ia-plot button")).toHaveCount(1);
  await view.getByLabel("趋势指标").selectOption("deaths");
  await view.getByText("查看图表数据").click();
  await expect(view.locator("tbody tr")).toHaveCount(1);
  await run("累计");
  await expect(view.locator("tbody tr .ia-val")).toHaveText("141");
  await run("逐局");
  await view.locator(".ia-stats .ia-val").first().click();
  const modal = page.getByRole("dialog", { name: "指标口径" });
  await expect(modal).toContainText("Wilson");
  await expect(modal).toContainText("已纳入 30 局");
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await run("每分钟");
  await run("地图矩阵");
  await expect(grid.locator("tbody tr")).toHaveCount(6);
  const headers = grid.locator("th");
  const rules = ["真格区域", "真格塔楼", "真格鱼虎", "真格蛤蜊", "涂地对战"];
  const demoRules = [...rules, "活动比赛"];
  await expect(headers).toHaveText(["地图", "全部", ...demoRules]);
  await expect(grid.locator("tbody td[style]").first()).toHaveCSS(
    "box-shadow",
    /inset/,
  );
  const tip = view.getByRole("tooltip");
  await expect(tip).toBeHidden();
  await button("矩阵说明").hover();
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("50%");
  await button("矩阵说明").focus();
  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();
  await expect(button("矩阵说明")).toBeFocused();
  await page.mouse.move(0, 0);
  await button("矩阵说明").blur();
  await button("矩阵说明").focus();
  await expect(tip).toBeVisible();
  await run("显示规则");
  const controls = view.locator(".orderOptions");
  await controls
    .getByRole("button", { name: "真格塔楼" })
    .press("Alt+ArrowLeft");
  await controls.getByRole("button", { name: "真格鱼虎" }).click();
  await expect(headers).toHaveText([
    "地图",
    "全部",
    "真格塔楼",
    "真格区域",
    "真格蛤蜊",
    "涂地对战",
    "活动比赛",
  ]);
  await run("规则与模式");
  await expect(headers).toHaveText([
    "模式",
    "全部",
    "真格塔楼",
    "真格区域",
    "真格蛤蜊",
    "涂地对战",
    "活动比赛",
  ]);
  await run("恢复默认");
  await run("显示规则");
  await run("地图矩阵");
  await expect(headers).toHaveText(["地图", "全部", ...demoRules]);
  await view.getByLabel("矩阵指标").selectOption("ko");
  await expect(grid.locator("tbody .ia-val").first()).toContainText("%");
  await run("规则与模式");
  await expect(grid.locator("tbody .ia-link").nth(1)).toContainText("20 局");
  await run("武器");
  await expect(view.locator(".ia-share")).toHaveCount(4);
  await view.locator("tbody tr").nth(1).getByRole("button").first().click();
  await expect(view.locator("tbody tr").nth(1)).toHaveClass(/ia-active/);
  await run("终局");
  await view.getByLabel("终局规则").selectOption("area");
  await expect(view.locator("tbody tr")).toHaveCount(7);
  await run("A/B 对比");
  await expect(button("重合 · 30")).toBeEnabled();
  await run("最近 10 局与前 10 局");
  await expect(button("重合 · 0")).toBeDisabled();
  await expect(button("A · 10 局")).toBeEnabled();
  await expect(button("B · 10 局")).toBeEnabled();
  await run("复制 A 到 B");
  await expect(button("重合 · 10")).toBeEnabled();
  await view.getByRole("checkbox").check();
  await expect(view.getByRole("status")).toContainText("组无样本");
  await view.getByRole("checkbox").uncheck();
  await run("重置");
  await view.getByLabel("A规则", { exact: true }).selectOption("area");
  await expect(view.getByLabel("B规则", { exact: true })).toHaveValue("area");
  await run("规则锁定");
  await view.getByLabel("B规则", { exact: true }).selectOption("hoko");
  await expect(button("重合 · 0")).toBeDisabled();
  await run("地图矩阵");
  const cell = grid
    .locator("tbody tr")
    .first()
    .locator("td")
    .nth(1)
    .locator(".ia-link");
  const count = parseInt(await cell.innerText());
  expect(count).toBeGreaterThan(0);
  await cell.click();
  await expect(
    page.getByRole("heading", { name: "对局记录 · " + count, exact: true }),
  ).toBeVisible();
  const back = page.getByRole("button", { name: "返回分析" });
  await back.click();
  await expect(view.getByLabel("矩阵指标")).toHaveValue("ko");
  await expect(button("地图矩阵")).toHaveAttribute("aria-pressed", "true");
  await grid
    .locator("tbody tr")
    .first()
    .locator("td")
    .nth(1)
    .locator(".ia-link")
    .click();
  const picks = page.locator(".battleCard").getByRole("checkbox");
  await picks.nth(0).check();
  await page.getByRole("button", { name: "作为 A 组" }).click();
  await picks.nth(1).check();
  await page.getByRole("button", { name: "与 A 组 1 局比较" }).click();
  await expect(button("A · 1 局")).toBeEnabled();
  await expect(button("B · 1 局")).toBeEnabled();
  await expect(button("重合 · 0")).toBeDisabled();

  // Verify zero layout shift in simple theme mode as well, then restore ink-mode.
  await page.getByRole("button", { name: "切换游戏" }).click();
  await page.getByRole("checkbox", { name: "游戏主题" }).uncheck();
  await page.keyboard.press("Escape");
  await expect(page.locator(".shell.simple")).toHaveCount(1);
  await run("表现趋势");
  await verifyBothColors(false);
  await page.getByRole("button", { name: "切换游戏" }).click();
  await page.getByRole("checkbox", { name: "游戏主题" }).check();
  await page.keyboard.press("Escape");
  await expect(page.locator(".shell.ink-mode")).toHaveCount(1);

  await page.getByRole("button", { name: "退出演示" }).first().click();
  await go();
  await run("地图矩阵");
  await expect(headers).toHaveText(["地图", "全部", ...rules]);
  await expect(grid.locator("tbody tr")).toHaveCount(0);
  await expect(view.locator("table").last().locator("tbody tr")).toHaveCount(
    rules.length,
  );
  await run("显示规则");
  await controls.getByRole("button", { name: "真格区域" }).click();
  await controls
    .getByRole("button", { name: "真格蛤蜊" })
    .press("Alt+ArrowLeft");
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  await page.reload();
  await go();
  await run("规则与模式");
  await expect(headers).toHaveText([
    "模式",
    "全部",
    "真格塔楼",
    "真格蛤蜊",
    "真格鱼虎",
    "涂地对战",
  ]);
  expect(errors).toEqual([]);
  console.log(
    "分析通过 · 深浅双色双主题 Tab 零抖动、趋势、分母、交叉表、终局、A/B、地图下钻",
  );
} finally {
  await browser.close();
}

// Build first, then run node e2e/analysis.mjs in an isolated Playwright profile.
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const app = pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const page = await browser.newPage({ viewport: { width: 1410, height: 960 } });
page.setDefaultTimeout(5000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const go = () =>
  page.getByRole("button", { name: "分析", exact: true }).first().click();
const view = page.locator(".ia-analysis");
const button = (name) => view.getByRole("button", { name, exact: true });
const run = async (name) => button(name).click();
const grid = view.locator(".ia-grid");
try {
  await page.goto(app);
  await go();
  await expect(view.locator(".ia-plot button")).toHaveCount(20);
  await run("按日");
  await expect(view.locator(".ia-plot button")).toHaveCount(1);
  await view.getByLabel("趋势指标").selectOption("deaths");
  await view.getByText("查看图表数据").click();
  await expect(view.locator("tbody tr")).toHaveCount(1);
  await run("累计");
  await expect(view.locator("tbody tr .ia-val")).toHaveText("101");
  await run("逐局");
  await view.locator(".ia-stats .ia-val").first().click();
  const modal = page.getByRole("dialog", { name: "指标口径" });
  await expect(modal).toContainText("Wilson");
  await expect(modal).toContainText("已纳入 20 局");
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await run("每分钟");
  await run("地图矩阵");
  await expect(grid.locator("tbody tr")).toHaveCount(6);
  await view.getByLabel("矩阵指标").selectOption("ko");
  await expect(grid.locator("tbody .ia-val").first()).toContainText("%");
  await run("规则与队列");
  await expect(grid.locator("tbody .ia-link").nth(1)).toContainText("20 局");
  await run("武器");
  await expect(view.locator(".ia-share")).toHaveCount(4);
  await view.locator("tbody tr").nth(1).getByRole("button").first().click();
  await expect(view.locator("tbody tr").nth(1)).toHaveClass(/ia-active/);
  await run("终局");
  await view.getByLabel("终局规则").selectOption("area");
  await expect(view.locator("tbody tr")).toHaveCount(7);
  await run("A/B 对比");
  await expect(button("重合 · 20")).toBeEnabled();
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
  const picks = page.getByRole("checkbox", { name: /^选择 sample-/ });
  await picks.nth(0).check();
  await page.getByRole("button", { name: "作为 A 组" }).click();
  await picks.nth(1).check();
  await page.getByRole("button", { name: "与 A 组 1 局比较" }).click();
  await expect(button("A · 1 局")).toBeEnabled();
  await expect(button("B · 1 局")).toBeEnabled();
  await expect(button("重合 · 0")).toBeDisabled();
  expect(errors).toEqual([]);
  console.log("分析通过 · 趋势、分母、交叉表、终局、A/B、地图下钻");
} finally {
  await browser.close();
}

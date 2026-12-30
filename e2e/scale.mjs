// npm run build && node e2e/scale.mjs
// All records are synthetic. A new browser context isolates storage from user data.
import { chromium, expect } from "@playwright/test";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const count = 10_000;
const input = {
  name: "generated-scale.json",
  mimeType: "application/json",
  buffer: Buffer.from(
    JSON.stringify({
      format: "ink-archive/manual-1",
      battles: Array.from({ length: count }, (_, i) => ({
        id: String(i + 1),
        time: new Date(Date.UTC(2025, 0, 1) + i * 360_000).toISOString(),
        mode: ["area", "yagura", "asari", "hoko"][i % 4],
        lobby: "bankara_open",
        stage: "地图 " + (i % 19),
        weapon: "武器 " + (i % 73),
        result: i % 5 < 3 ? "win" : "lose",
        ko: i % 5 === 0,
        version: "12.0.1",
        confirmed: true,
        duration: i % 5 === 0 ? 150 : 300,
        kills: i % 10,
        deaths: i % 7,
        assists: i % 4,
        ink: 500 + (i % 600),
        specials: i % 3,
      })),
    }),
  ),
};
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(15_000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true }).first();
  const dialog = page.locator("dialog.dt-modal");
  const waitForText = (name, root = page) =>
    root.getByText(name, { exact: true }).first().waitFor();
  const tick = () =>
    page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
    );
  const measure = async (label, run) => {
    const start = performance.now();
    await run();
    await tick();
    console.log(label, Math.round(performance.now() - start) + " ms");
  };
  console.log(
    cpus()[0]?.model,
    "浏览器",
    browser.version(),
    "字节",
    input.buffer.byteLength,
  );
  await page.goto(pathToFileURL(resolve("dist/index.html")).href);
  await button("退出演示").click();
  await button("导入").click();
  const preview = async (type) => {
    await dialog.locator("input[type=file]").setInputFiles(input);
    await waitForText(type + " 10000", dialog);
  };
  await measure("模拟提交文件至预检可见", () => preview("新增"));
  await measure("确认导入至本地保存", async () => {
    await button("确认导入", dialog).click();
    await dialog.waitFor({ state: "detached" });
    await waitForText("已保存到本地");
  });
  await measure("打开万局对局表", async () => {
    await button("对局").click();
    await button("表格").click();
    await waitForText("对局记录 · 10000");
  });
  const visibleRows = page.locator("tbody tr");
  await expect(visibleRows).toHaveCount(50);
  await measure("翻到第 2 页", async () => {
    await button("下一页").click();
    await waitForText("51 – 100 / 10000");
  });
  await button("筛选").click();
  const query = page.getByPlaceholder("筛选标题、日期、武器、笔记");
  await measure("输入标题筛选", async () => {
    await query.fill("武器 72");
    await waitForText("对局记录 · 136");
  });
  await expect(visibleRows).toHaveCount(50);
  await query.fill("");
  await waitForText("对局记录 · 10000");
  await button("导入").click();
  await measure("重导至重复预检可见", () => preview("重复"));
  await expect(button("确认导入", dialog)).toBeDisabled();
  await button("取消", dialog).click();
  await measure("刷新并重新打开万局表", async () => {
    await page.reload();
    await button("对局").click();
    await waitForText("对局记录 · 10000");
  });
  await measure("万局趋势", async () => {
    await button("分析").click();
    await page.locator(".ia-plot").waitFor();
  });
  await expect(page.locator(".ia-stats .ia-val").first()).toHaveText("60.0%");
  await expect(page.locator(".ia-plot button")).toHaveCount(36);
  await measure("按日聚合", async () => {
    await button("按日").click();
    await expect(button("按日")).toHaveAttribute("aria-pressed", "true");
  });
  await measure("地图矩阵", async () => {
    await button("地图矩阵").click();
    await expect(page.locator(".ia-grid tbody tr")).toHaveCount(19);
  });
  await button("资料与设置").click();
  await button("批次与修订").click();
  const items = dialog.locator(".history-item");
  await measure("万局批次修订", async () => {
    await button("查看修订", dialog).click();
    await waitForText("10000 条", dialog);
    await expect(items).toHaveCount(30);
  });
  await button("再显示 50 条", dialog).click();
  await expect(items).toHaveCount(80);
  await measure("万局批次搜索", async () => {
    await dialog.getByLabel("搜索历史").fill("武器 72");
    await waitForText("136 条", dialog);
    await expect(items).toHaveCount(30);
    await expect(items.first()).toContainText("武器 72");
    await expect
      .poll(() => dialog.locator(".dt-body").evaluate((el) => el.scrollTop))
      .toBe(0);
  });
  await page.keyboard.press("Escape");
  await measure("万局撤销预览", async () => {
    await button("撤销批次", dialog).click();
    await expect(button("移除 10000", dialog)).toBeVisible();
    await expect(items).toHaveCount(30);
  });
  await button("取消", dialog).click();
  await button("关闭", dialog).click();
  await button("对局").click();
  await waitForText("对局记录 · 10000");
  expect(errors).toEqual([]);
  console.log(
    "万局验收通过。含 Playwright 动作等待与两次动画帧，单次观察，不设硬时延断言。",
  );
} finally {
  await browser.close();
}

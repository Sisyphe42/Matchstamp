import { chromium, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const url = pathToFileURL(resolve(process.argv[2] || "dist/index.html")).href;
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 970 },
});
const errors = [];
ctx.setDefaultTimeout(5000);
ctx.on("page", (p) => {
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url()))
      errors.push("Unexpected remote request: " + r.url());
  });
  p.on("dialog", (d) =>
    d.type() === "prompt" ? d.accept("我的视图 1") : d.accept(),
  );
});
const open = async () => {
  const p = await ctx.newPage();
  await p.goto(url);
  await p.locator(".rail").waitFor();
  return p;
};
const btn = (p, name) => p.getByRole("button", { name, exact: true }).first();
const saved = (p) => expect(p.locator(".local")).toHaveText("已保存到本地");
try {
  const p = await open();
  await expect(p.locator(".timeline button")).toHaveCount(30);
  await p.getByTitle("保存视图", { exact: true }).click();
  await saved(p);
  await btn(p, "对局").click();
  await btn(p, "表格").click();
  await p.getByLabel("我的视图").selectOption("0");
  await expect(p.locator("tbody tr")).toHaveCount(30);
  await btn(p, "重置").click();
  await expect(p.locator("tbody tr")).toHaveCount(50);
  const row = p.locator("tbody tr").first();
  await row.getByRole("checkbox").check();
  await btn(p.locator(".notice").last(), "收藏").click();
  await btn(row, "查看").click();
  const sheet = p.locator("dialog.sheet");
  await sheet.getByPlaceholder("标签，用空格分隔").fill("后来增加的标签");
  await btn(sheet, "保存笔记").click();
  await btn(sheet, "关闭").click();
  await btn(p, "撤销批量修改").click();
  await expect(btn(row, "收藏")).toBeVisible();
  await btn(row, "查看").click();
  await expect(sheet.getByPlaceholder("标签，用空格分隔")).toHaveValue(
    "后来增加的标签",
  );
  await btn(sheet, "关闭").click();
  await saved(p);
  await p.reload();
  await p.getByTitle("全局搜索").click();
  await p.locator("dialog input").fill("后来增加的标签");
  await expect(btn(p, "全部 1 场对局")).toBeVisible();
  await p.keyboard.press("Escape");
  await btn(p, "资料与设置").click();
  await p
    .getByLabel("从备份恢复")
    .setInputFiles({
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          type: "ink-archive",
          version: 1,
          profile: { prefs: { scope: { fields: { mode: 1 } } } },
        }),
      ),
    });
  await expect(p.getByRole("status")).toContainText("无效");
  const stale = await open();
  await btn(p, "重命名").click();
  await expect(p.locator(".profile span")).toContainText("我的视图 1");
  await saved(p);
  await btn(stale, "退出演示").click();
  await expect(stale.getByRole("alert")).toContainText("停止写入");
  const [backup] = await Promise.all([
    stale.waitForEvent("download"),
    stale.getByRole("button", { name: /备份 我的档案/ }).click(),
  ]);
  expect(await backup.failure()).toBeNull();
  await btn(stale, "重新载入已保存版本").click();
  await expect(stale.locator(".profile span")).toContainText("我的视图 1");
  expect(errors).toEqual([]);
  console.log(
    "通过：离线启动、保存视图、分页、批量撤销保留后改标签、搜索、损坏备份拒收、多窗口冲突停止与另存。",
  );
} finally {
  await browser.close();
}

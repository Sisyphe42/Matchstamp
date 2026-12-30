// npm run build, then node e2e/import.mjs path/to/stat-ink-list.json
// The optional input must match the 100-record public sample in the PRD.
// Without it we test the same workflow using synthetic, local fixtures.
import { chromium, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const team = Array.from({ length: 4 }, (_, i) => ({
  name: "队员 " + i,
  me: i === 0,
  disconnected: false,
}));
const sample = Array.from({ length: 100 }, (_, i) => ({
  id: i + 1,
  user: { id: 1 },
  our_team_members: team,
  their_team_members: team.map((p) => ({ ...p, me: false })),
  rule: { key: i === 36 ? "yagura" : "area" },
  lobby: { key: i < 36 ? "bankara_open" : "event" },
  result: i >= 77 ? "draw" : i % 2 ? "win" : "lose",
  weapon: { key: "demo-weapon" },
  stage: { key: "demo-map" },
  start_at: { time: 1700000000 + i * 600 },
  end_at: { time: 1700000300 + i * 600 },
  kill: 3,
  death: 1,
  assist: 2,
  special: 1,
  inked: 900,
}));
const input = process.argv[2]
  ? resolve(process.argv[2])
  : {
      name: "fixture.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(sample)),
    };
const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "msedge" }));
try {
  const page = await browser.newPage({
    viewport: { width: 1380, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", (dialog) => dialog.accept());
  page.setDefaultTimeout(4500);
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();
  const modal = page.locator("dialog.dt-modal");
  async function preview() {
    await button("导入").click();
    await modal.locator("input[type=file]").setInputFiles(input);
    await expect(modal.getByText("全部 100", { exact: true })).toBeVisible();
    await expect(modal.getByText(/文件中有 23 条仅归档/)).toBeVisible();
  }
  await page.goto(pathToFileURL(resolve("dist/index.html")).href);
  await button("退出演示").click();
  await preview();
  await page.reload();
  await expect(page.getByText(/上次导入可能中断/).first()).toBeVisible();
  await preview();
  await expect(button("确认导入", modal)).toBeEnabled();
  await button("取消", modal).click();
  await preview();
  await expect(modal.getByText("新增 100", { exact: true })).toBeVisible();
  const reason = modal
    .getByRole("group", { name: "按仅归档原因筛选" })
    .getByRole("button")
    .first();
  const total = Number((await reason.innerText()).split(" ").at(-1));
  await reason.click();
  await expect(modal.locator(".dt-record")).toHaveCount(total);
  await reason.click();
  await expect(modal.locator(".dt-record")).toHaveCount(23);
  await expect(modal.locator(".dt-save")).toContainText("将写入 100 条");
  await button("确认导入", modal).click();
  await expect(modal).toHaveCount(0);
  await button("对局").click();
  await button("表格").click();
  await expect(page.getByText("对局记录 · 100", { exact: true })).toBeVisible();
  if (!process.argv[2]) {
    await button("查看").click();
    await expect(page.locator(".metaLobby")).toContainText("活动比赛");
    await expect(page.locator(".matchScore")).toContainText("真格区域");
    await page.getByTitle("查看同一规则的对局").click();
    await expect(
      page.getByText("活动比赛 · 真格区域 · 63 局", { exact: true }),
    ).toBeVisible();
    await button("返回对局").click();
    await button("总览").click();
    await page.getByLabel("样本范围").selectOption("valid");
    await page.getByLabel("时间范围").selectOption("all");
    const rules = page.getByLabel("仅筛选对战地图的规则");
    await expect(rules.locator("option")).toHaveText([
      "全部规则",
      "活动比赛 · 41 局",
      "真格区域 · 36 局",
    ]);
    await rules.selectOption("event");
    await expect(page.locator(".mapTile")).toHaveCount(1);
    await expect(page.locator(".mapTile .modeTag")).toContainText("活动比赛");
    await button("对局").click();
    await page.getByLabel("样本范围").selectOption("archive");
  }
  await preview();
  await expect(modal.getByText("重复 100", { exact: true })).toBeVisible();
  await expect(button("确认导入", modal)).toBeDisabled();
  await button("取消", modal).click();
  await button("查看").first().click();
  await button("修订对局").click();
  await modal.getByPlaceholder("只填标题也能先记下来").fill("保留修订标题");
  await modal.getByLabel("笔记", { exact: true }).fill("撤销导入后仍在");
  await button("保存对局", modal).click();
  await expect(modal).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button("资料与设置").click();
  const download = page.waitForEvent("download");
  await button("备份当前档案").click();
  const buffer = await readFile(await (await download).path());
  const saved = JSON.parse(buffer.toString()).profile;
  expect(saved.battles.length).toBe(100);
  expect(saved.battles.filter((b) => !b.issue)).toHaveLength(77);
  expect(
    saved.battles.filter(
      (b) => !b.issue && ["bankara_open", "regular"].includes(b.lobby),
    ),
  ).toHaveLength(36);
  await page.getByLabel("从备份恢复").setInputFiles({
    name: "restore.json",
    mimeType: "application/json",
    buffer,
  });
  await button("资料与设置").click();
  await expect(
    page.getByRole("heading", { name: /恢复$/ }).first(),
  ).toBeVisible();
  await button("批次与修订").click();
  await modal.getByRole("button", { name: /字段修订/ }).click();
  await expect(modal.getByText(/保留修订标题/).first()).toBeVisible();
  await modal.getByLabel("搜索历史").fill("保留修订标题");
  await button("恢复修订前", modal).click();
  await expect(
    modal.getByRole("heading", { name: "核对恢复内容" }),
  ).toBeVisible();
  await button("取消", modal).click();
  await expect(modal.getByLabel("搜索历史")).toHaveValue("保留修订标题");
  await modal.getByRole("button", { name: /导入批次/ }).click();
  await button("撤销批次", modal).click();
  await expect(button("移除 99", modal)).toBeVisible();
  await button("转为手录 1", modal).click();
  await expect(modal.getByText(/保留修订标题/).first()).toBeVisible();
  await button("取消", modal).click();
  await button("撤销批次", modal).click();
  await button("确认撤销整批", modal).click();
  await expect(modal.getByText(/已撤销/).first()).toBeVisible();
  await button("关闭", modal).click();
  await button("对局").click();
  await expect(page.getByText("对局记录 · 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^查看对局 / }).click();
  await expect(page.getByPlaceholder("这局有哪些值得回看的地方？")).toHaveValue(
    "撤销导入后仍在",
  );
  await page.keyboard.press("Escape");
  await button("资料与设置").click();
  await button("批次与修订").click();
  await modal.getByRole("button", { name: /字段修订/ }).click();
  await button("恢复修订前", modal).click();
  await expect(modal.locator(".history-diff")).toContainText("保留修订标题");
  await button("确认恢复", modal).click();
  await expect(modal.getByText(/已恢复战绩/)).toBeVisible();
  await button("关闭", modal).click();
  const finalDownload = page.waitForEvent("download");
  await button("备份当前档案").click();
  const finalBuffer = await readFile(await (await finalDownload).path());
  const restored = JSON.parse(finalBuffer.toString()).profile;
  expect(restored.battles[0].notes).toBe("撤销导入后仍在");
  expect(restored.battles[0].title).not.toBe("保留修订标题");
  expect(restored.battles[0].source).toBe("手录");
  expect(restored.battles[0].sourceId).toBeUndefined();
  expect(restored.history.at(-1).label).toBe("恢复修订");
  expect(errors).toEqual([]);
  console.log(
    "Import workflow verified: 100 inputs, 23 archived, interruption, cancellation, deduplication, edits, backup, restore, undo.",
  );
} finally {
  await browser.close();
}

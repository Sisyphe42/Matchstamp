import { chromium, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const url = pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const context = await browser.newContext({
  offline: true,
  viewport: { width: 1320, height: 860 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const errors = [];
page.on("dialog", (dialog) => dialog.accept());
page.on("pageerror", (error) => errors.push(error.message));
page.setDefaultTimeout(7000);

const guide = (name) =>
  page.locator('[data-guide="' + name + '"]:visible').first();
const nav = (name) => guide("nav-" + name).click();
const button = (name) => page.getByRole("button", { name, exact: true });
const language = page.locator("#splatoon3-language");
async function change(value, label) {
  await button("资料与设置").click();
  await button("游戏设置").click();
  await language.selectOption(value);
  await expect(language).toHaveAccessibleName(label);
  await expect(language).toHaveValue(value);
  const [tab, title, count] = {
    en: ["Schedules", "Splatoon 3 basics", "media items"],
    ja: ["スケジュール", "スプラトゥーン3 入門", "メディア"],
    "zh-CN": ["日程", "斯普拉遁 3 入门", "项素材"],
  }[value];
  await expect(guide("nav-rotations")).toHaveAccessibleName(tab);
  await expect(page.locator('.guideEntry[data-course="splatoon3"]')).toHaveAccessibleName(title);
  await expect(page.locator(".gameSettings")).toContainText(count);
  await nav("home");
}
try {
  await page.goto(url);
  await expect(guide("import")).toHaveAccessibleName("导入");
  await guide("period").selectOption("n20");
  await change("en", "Plugin language");
  const course = page.locator('.guideEntry[data-course="splatoon3"]');
  await expect(course).toHaveAccessibleName("Splatoon 3 basics");
  await expect(guide("nav-rotations")).toHaveAccessibleName("Schedules");
  await expect(guide("period")).toHaveValue("n20");
  await expect(guide("period")).toHaveAccessibleName("Time range");
  await expect(page.locator(".heroTag")).toContainText("Win rate · 20 battles");
  await expect(page.locator(".timeline button").first()).toHaveText(/^[WL]$/);
  await expect(page.locator(".mapRun i").first()).toHaveText(/^[WL]$/);
  await page.reload();
  await expect(guide("import")).toHaveAccessibleName("Import");
  await expect(
    page.locator(".timeline button[aria-label*='Splattershot']").first(),
  ).toBeVisible();
  await nav("battles");
  await expect(guide("coop")).toContainText("Salmon Run");
  await guide("coop").click();
  await expect(page.locator(".coopView")).toContainText("Golden Eggs");
  await page.locator(".coopRowOpen").first().click();
  await expect(page.locator(".coopWaveTable").first()).toBeVisible();
  await page.keyboard.press("Escape");

  const peer = await context.newPage();
  await peer.goto(url);
  const peerImport = peer.locator('[data-guide="import"]:visible').first();
  await expect(peerImport).toHaveAccessibleName("Import");
  await change("ja", "プラグインの言語");
  await expect(peerImport).toHaveAccessibleName("取り込み");
  await expect(peer.locator('[data-guide="nav-rotations"]:visible').first())
    .toHaveAccessibleName("スケジュール");
  await peer.close();
  await expect(course).toHaveAccessibleName("スプラトゥーン3 入門");
  await expect(guide("nav-rotations")).toHaveAccessibleName("スケジュール");
  await expect(guide("period")).toHaveAccessibleName("期間");
  await expect(guide("import")).toHaveAccessibleName("取り込み");
  await expect(page.locator(".heroTag")).toContainText("勝率");
  await expect(
    page.locator(".timeline button[aria-label*='スプラシューター']").first(),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".heroTag")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1320, height: 860 });
  await change("zh-CN", "插件语言");
  await expect(course).toHaveAccessibleName("斯普拉遁 3 入门");
  await expect(guide("nav-rotations")).toHaveAccessibleName("日程");
  await expect(guide("period")).toHaveAccessibleName("时间范围");
  await expect(guide("import")).toHaveAccessibleName("导入");
  await button("退出演示").click();
  await change("en", "Plugin language");
  const modal = page.locator("dialog.dt-modal");
  await guide("manual").click();
  await modal
    .getByPlaceholder("Start with just a title")
    .fill("未知 · My battle");
  await modal
    .getByLabel("Notes", { exact: true })
    .fill("勝率 · 取り込み · $& {0}");
  await button("Save battle").click();
  await expect(modal).toHaveCount(0);
  await guide("import").click();
  await modal.locator("input[type=file]").setInputFiles({
    name: "fixture.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "ink-archive/manual-1",
        battles: [
          {
            id: "localized-1",
            title: "対戦",
            stage: "醋饭海洋世界",
            weapon: "斯普拉射击枪",
            mode: "area",
          },
        ],
      }),
    ),
  });
  await expect(modal).toContainText("Wahoo World");
  await button("Confirm import").click();
  await expect(modal).toHaveCount(0);
  await button("资料与设置").click();
  const download = page.waitForEvent("download");
  await button("备份当前档案").click();
  const backup = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  ).profile;
  expect(backup.battles).toHaveLength(2);
  expect(backup.battles.find((row) => row.source === "手录")).toMatchObject({
    title: "未知 · My battle",
    notes: "勝率 · 取り込み · $& {0}",
    scoreUnit: "分",
  });
  expect(backup.battles.find((row) => row.source === "手录模板")).toMatchObject(
    {
      title: "対戦",
      stage: "醋饭海洋世界",
      weapon: "斯普拉射击枪",
      mode: "area",
    },
  );
  expect(backup.batches[0].message).toContain("新增 1");
  expect(JSON.stringify(backup)).not.toContain("matchstamp:splatoon3:language");
  await button("Batches and edits").click();
  await button("Undo import").click();
  await button("Undo entire batch").click();
  await expect(modal.getByText("Undone", { exact: true })).toBeVisible();
  await modal.getByRole("button", { name: "Close", exact: true }).click();
  await nav("home");
  await change("ja", "プラグインの言語");
  await button("资料与设置").click();
  await button("取り込みと修正").click();
  await expect(modal.getByText("取り消し済み", { exact: true })).toBeVisible();
  await expect(button("取り込みを取り消す")).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log(
    "PASS: Splatoon languages, onboarding, filters, sync, import, backup and undo",
  );
} finally {
  await browser.close();
}

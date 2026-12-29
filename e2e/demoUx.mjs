// Run against dist/index.html (offline single-file build).
// Verifies rich demo data, Battle rich details & gear preview (360px fit),
// Salmon Run 12 shifts / stage filter / prev-next detail / wave bars (360px fit),
// Notes page battle + coop + bookmark jump, and theme switching.
import { chromium, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const url = pathToFileURL(resolve(process.argv[2] || "dist/index.html")).href;
const shotDir = process.env.DEMO_UX_SHOTS ? resolve(process.env.DEMO_UX_SHOTS) : "";
if (shotDir) mkdirSync(shotDir, { recursive: true });

const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "msedge" }));

try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1380, height: 920 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push("unexpected remote: " + r.url());
  });
  page.on("dialog", (d) => d.accept());
  page.setDefaultTimeout(6000);

  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();

  const fitDialog = async () => {
    const overflow = await page.evaluate(() =>
      Math.max(
        0,
        ...[
          document.documentElement,
          ...document.querySelectorAll("dialog[open]"),
        ].map((el) => el.scrollWidth - el.clientWidth),
      ),
    );
    expect(overflow).toBeLessThanOrEqual(1);
  };

  await page.goto(url);

  // 1. Home page shows rich Salmon Run summary card out of the box
  const coopCard = page.locator(".coopCard");
  await expect(coopCard).toBeVisible();
  await expect(coopCard).toContainText("12");
  if (shotDir) {
    await coopCard.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shotDir, "01-home-coop-card.png") });
    await page.evaluate(() => window.scrollTo(0, 0));
  }

  // 2. Battles view: cards show rich tags, detail shows richStrip + gear summary preview
  await button("对局", page.locator(".rail")).click();
  await button("卡片").click();
  await expect(page.locator(".bcRich").first()).toBeVisible();
  await page.locator(".battleCard .bcOpen").first().click();

  const detail = page.locator("dialog.sheet[open]");
  await expect(detail.locator(".richStrip")).toBeVisible();
  await expect(detail.locator(".richMedal").first()).toBeVisible();
  await expect(detail.locator(".rosterTeamOutcome").first()).toContainText(/WIN!|LOSE\.\.\./);
  await detail.locator(".rosterPlayerBtn").first().click();
  const playerCard = page.locator("dialog.playerCardDialog[open]");
  await expect(playerCard).toBeVisible();
  await expect(playerCard.locator(".pcBanner")).toBeVisible();
  await expect(playerCard.locator(".pcKitSlot").first()).toBeVisible();
  await expect(playerCard.locator(".pcGearCol").first()).toBeVisible();
  await expect(playerCard.locator(".pcTallySection")).toContainText("词条统计");
  await playerCard.getByRole("button", { name: "关闭" }).click();
  await expect(playerCard).toHaveCount(0);

  if (shotDir) {
    await page.screenshot({ path: join(shotDir, "02-battle-rich-detail.png") });
  }

  // Narrow viewport fit for enriched battle detail
  await page.setViewportSize({ width: 360, height: 840 });
  await fitDialog();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1380, height: 920 });

  // 3. Salmon Run view: 12 shifts, stage performance filter, favorites, prev/next & wave bars
  await page.locator(".recordTabs button", { hasText: "打工" }).click();
  const coopView = page.locator(".coopView");
  await expect(coopView).toBeVisible();
  await expect(coopView.locator(".coopRowOpen")).toHaveCount(12);
  await expect(coopView.locator(".coopStages")).toBeVisible();

  // Click a stage card to filter, then click again to clear
  const firstStage = coopView.locator(".coopStageCard").first();
  await firstStage.click();
  await expect(firstStage).toHaveAttribute("aria-pressed", "true");
  const stageCount = await coopView.locator(".coopRowOpen").count();
  expect(stageCount).toBeGreaterThan(0);
  expect(stageCount).toBeLessThan(12);
  await firstStage.click();
  await expect(coopView.locator(".coopRowOpen")).toHaveCount(12);

  // Favorites filter
  await button("仅收藏", coopView).click();
  const favCount = await coopView.locator(".coopRowOpen").count();
  expect(favCount).toBeGreaterThanOrEqual(3);
  await button("重置筛选", coopView).click();
  await expect(coopView.locator(".coopRowOpen")).toHaveCount(12);

  if (shotDir) {
    await page.screenshot({ path: join(shotDir, "03-coop-overview.png") });
  }

  // Open shift detail, verify Wave progress bar & prev/next stepping & 360px fit
  await coopView.locator(".coopRowOpen").first().click();
  const coopModal = page.locator("dialog.sheet[open]");
  await expect(coopModal.locator(".coopWaveBar").first()).toBeVisible();
  const firstTitle = await coopModal.locator(".scoreLinks button b").innerText();
  await coopModal.getByTitle("下一个打工").click();
  const secondTitle = await coopModal.locator(".scoreLinks button b").innerText();
  expect(secondTitle).not.toBe("");
  await coopModal.getByTitle("上一个打工").click();
  await expect(coopModal.locator(".scoreLinks button b")).toHaveText(firstTitle);

  await page.setViewportSize({ width: 360, height: 840 });
  await fitDialog();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1380, height: 920 });

  // 4. Notes page: battle notes + coop notes jump + replay code bookmarks
  await button("复盘", page.locator(".rail")).click();
  await expect(page.locator(".noteItem").first()).toBeVisible();
  await expect(page.locator(".coopNoteItem").first()).toBeVisible();
  await expect(page.locator(".bookmarkItem").first()).toBeVisible();
  if (shotDir) {
    await page.screenshot({ path: join(shotDir, "04-notes-and-bookmarks.png") });
  }

  // Click a Salmon Run note -> jumps to CoopView and opens that shift detail modal
  await page.locator(".coopNoteItem").first().click();
  await expect(page.locator(".coopView")).toBeVisible();
  await expect(page.locator("dialog.sheet[open]")).toBeVisible();
  await page.keyboard.press("Escape");

  // 5. Profile controls and game-specific tools live in separate sections.
  await button("资料与设置", page.locator(".rail")).click();
  await expect(button("重置演示数据")).toBeVisible();
  await expect(page.getByLabel("游戏主题", { exact: true })).toHaveCount(0);
  await button("游戏设置").click();
  const sync = page.getByRole("heading", { name: "stat.ink 战绩检查" });
  await expect(sync).toBeVisible();
  await expect(button("斯普拉遁 3 入门")).toBeVisible();

  // 6. Global App Settings page via settings tab (no sidebar shortcut)
  await expect(
    page.locator(".rail").getByRole("button", { name: "软件设置", exact: true }),
  ).toHaveCount(0);
  await button("软件设置", page.locator(".desk")).click();
  await expect(sync).toHaveCount(0);
  await page.getByLabel("游戏主题", { exact: true }).uncheck();
  await expect(page.locator(".shell")).toHaveClass(/simple/);
  await page.getByLabel("游戏主题", { exact: true }).check();
  await expect(page.getByRole("heading", { name: "外观与导航" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "全局存储与维护" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "关于局刻 · Matchstamp" }),
  ).toBeVisible();

  const motionGroup = page.getByRole("group", { name: "动态效果" });
  await expect(motionGroup).toBeVisible();
  await expect(button("开启", motionGroup)).toBeVisible();
  await expect(button("关闭", motionGroup)).toBeVisible();
  await expect(button("跟随设备", motionGroup)).toBeVisible();

  await button("关闭", motionGroup).click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
  await button("开启", motionGroup).click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "on");

  await button("悬浮展开").click();
  await expect(page.locator(".shell")).toHaveAttribute("data-rail", "floating");
  await button("固定收起").click();
  await expect(page.locator(".shell")).toHaveAttribute("data-rail", "compact");
  await button("恢复默认界面设置").click();
  await expect(page.locator(".shell")).toHaveAttribute("data-rail", "pinned");
  await expect(page.locator(".shell")).not.toHaveClass(/simple/);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "auto");

  expect(errors).toEqual([]);
  console.log(
    "Verified rich demo data, battle rich detail/gear preview (360px fit), Salmon Run 12 shifts/stage filter/prev-next/wave bars (360px fit), notes coop jump, bookmarks, theme toggle, and global app settings.",
  );
} finally {
  await browser.close();
}

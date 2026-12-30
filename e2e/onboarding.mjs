import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const preview = process.env.MATCHSTAMP_PREVIEW ?? process.env.MATCHREEL_PREVIEW;
const url =
  preview || pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const errors = [];
async function openPage(touch = false) {
  const page = await browser.newPage({
    offline: !preview,
    hasTouch: touch,
    isMobile: touch,
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(/^https?:/, (route) => {
    const request = new URL(route.request().url());
    if (preview && request.origin === new URL(preview).origin) {
      if (request.pathname === "/__matchstamp/stat-config")
        return route.fulfill({ json: { configured: false } });
      if (
        !request.pathname.startsWith("/__matchstamp/") ||
        request.pathname.startsWith("/__matchstamp/splat-assets/")
      )
        return route.continue();
    }
    errors.push("Unexpected request to " + request.pathname);
    return route.abort();
  });
  return page;
}

const btn = (p, name) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
const layer = (p) => p.locator(".tourLayer");
const click = (p, sel) => p.locator(sel).first().click();
async function step(p, id) {
  await expect(layer(p)).toHaveAttribute("data-step", id);
  await expect(layer(p)).toHaveAttribute("data-lost", "false");
  await expect(p.locator(".tourCoach")).toBeInViewport({ ratio: 0.99 });
  expect(
    await layer(p).evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return (
        rect.top === 0 &&
        rect.left === 0 &&
        rect.bottom >= innerHeight &&
        rect.right >= document.documentElement.clientWidth &&
        getComputedStyle(el).borderRadius === "0px"
      );
    }),
    id + " should cover the whole viewport",
  ).toBe(true);
  expect(
    await p
      .locator("dialog[open]")
      .evaluateAll((dialogs) =>
        dialogs
          .filter(
            (d) =>
              getComputedStyle(d, "::backdrop").backgroundColor !==
              "rgba(0, 0, 0, 0)",
          )
          .map((d) => d.className),
      ),
    id + " should have a single scrim",
  ).toEqual([]);
  expect(
    await p
      .locator("html,.tourSurface,.tourFoot,.tourHead,.guideWelcome")
      .evaluateAll((nodes) =>
        nodes
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.className || el.tagName),
      ),
  ).toEqual([]);
}
async function act(p, id, sel) {
  await step(p, id);
  await click(p, sel);
}
async function jump(p, title, id) {
  await btn(p, "查看全部步骤").click();
  await p.locator(".tourContents button").filter({ hasText: title }).click();
  await step(p, id);
}
async function settings(p, section = "软件设置") {
  await btn(p, "资料与设置").click();
  await btn(p, section).click();
}
async function observeWrites(p) {
  await p.addInitScript(() => {
    window.practiceWrites = [];
    for (const name of ["put", "add", "delete", "clear"]) {
      const original = IDBObjectStore.prototype[name];
      IDBObjectStore.prototype[name] = function (...args) {
        if (document.querySelector("[data-practice]"))
          window.practiceWrites.push(name);
        return original.apply(this, args);
      };
    }
  });
}
async function appFlow(p) {
  await observeWrites(p);
  await p.goto(url);
  await expect(p.locator(".guideWelcome")).toBeVisible();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await btn(p, "Matchstamp 入门").click();
  await step(p, "games");
  await p.mouse.move(1100, 600);
  await expect(p.locator(".tourCompass")).toBeVisible();
  await p.locator(".gameButton").hover();
  await expect(p.locator(".tourCompass")).toBeHidden();
  await btn(p, "收起提示").click();
  await expect(p.locator(".tourBody")).toBeHidden();
  await btn(p, "展开提示").click();
  await p.keyboard.press("Control+k");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await btn(p, "查看全部步骤").click();
  await p.keyboard.press("Control+k");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await step(p, "games");
  await btn(p, "媒体").click();
  await step(p, "games");
  await expect(p.locator(".toolbar h1")).toHaveText("总览");
  await act(p, "games", ".gameButton");
  await step(p, "choose");
  await expect(p.locator("dialog[open] .tourCoach")).toBeVisible();
  await p.keyboard.press("Enter");
  await act(p, "profiles", ".profile:visible, .compactSwitch:visible");
  await act(p, "profile", '[data-guide="active-profile"]');
  await step(p, "page-help");
  await expect(p.locator(".tourBody")).toContainText("按 ?");
  await expect(p.locator(".tourBody")).toContainText("Esc");
  await p.keyboard.press("?");
  await expect(p.locator(".lensTip")).toBeVisible();
  await expect(layer(p)).toHaveCount(0);
  await p.locator(".toolbar .search").focus();
  await expect(p.locator(".lensTip")).toContainText("搜索当前档案");
  await p.locator(".toolbar .search").click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await expect(p.locator(".lensTip")).toHaveCount(0);
  await act(p, "edit", '[data-guide="manual"]');
  await step(p, "title");
  await expect(p.locator(".tourNext")).toBeDisabled();
  await p.locator('[data-guide="match-title"]').fill("月光之战");
  await click(p, ".tourNext");
  await step(p, "search");
  await p.keyboard.press("Control+k");
  await step(p, "query");
  await p.locator("[data-search-input]").fill("不存在的项目");
  await expect(p.locator(".tourNext")).toBeDisabled();
  await p.locator("[data-search-input]").fill("月光");
  await expect(p.locator(".findMatch")).toHaveCount(1);
  await p.keyboard.press("Enter");
  await act(p, "media", "[data-guide=nav-media]");
  await step(p, "scrub");
  await p.locator(".guidePlayback input").press("ArrowRight");
  await step(p, "mark");
  await p.keyboard.press("m");
  await step(p, "mark-title");
  await p.locator("[data-guide=mark-title]").fill("反打练习");
  await click(p, ".tourNext");
  await act(p, "notes", "[data-guide=nav-notes]");
  await act(p, "jump", "[data-guide=bookmark][data-fresh=true]");
  await step(p, "return");
  await expect(p.locator(".guidePlayback input")).toHaveValue("40");
  await click(p, ".tourNext");
  await act(p, "highlights", '[data-guide="highlights"]');
  await act(p, "accept-highlight", '[data-guide="accept-highlight"]');
  await act(p, "add-reel", '[data-guide="toggle-reel"]');
  await expect(p.locator(".hl-tabs button", { hasText: "集锦 · 1" })).toBeVisible();
  await act(p, "settings", "[data-guide=nav-settings]");
  await act(p, "backup", ".tourNext");
  await act(p, "prefs", "[data-guide=preferences]");
  await act(p, "app-end", ".tourNext");
  await expect(layer(p)).toHaveCount(0);
  await expect(p.locator(".profile")).toContainText("112 条记录");
  expect(await p.evaluate(() => window.practiceWrites)).toEqual([]);
  await expect(btn(p, "Matchstamp 入门")).toHaveCount(0);
  await expect(btn(p, "斯普拉遁 3 入门")).toBeFocused();
}
async function gameFlow(p) {
  const light = btn(p, "切换到浅色模式");
  if (await light.count()) await light.click();
  await expect(p.locator(':root[data-color="light"] .ink-mode')).toBeVisible();
  await btn(p, "斯普拉遁 3 入门").click();
  await step(p, "period");
  await p.locator("[data-guide=period]").selectOption("n20");
  await expect(p.locator(".tourFeedback")).toContainText("全部日期");
  await p.locator("[data-guide=period]").press("End");
  await step(p, "loss");
  await expect(p.locator("[data-guide=period]")).toHaveValue("all");
  const results = p.locator(".hero .timeline button");
  await results.first().focus();
  await p.keyboard.press("ArrowRight");
  await expect(results.nth(1)).toBeFocused();
  await click(p, ".hero .timeline .win");
  await expect(p.locator(".tourFeedback")).toContainText("胜局");
  const lost = p.locator(".hero .timeline .lose").first();
  await lost.hover();
  await expect(p.locator(".tourFeedback")).toContainText("负");
  await lost.click();
  await step(p, "roster");
  await p.locator(".rosterPlayerBtn").first().focus();
  await expect(p.locator(".tourFeedback")).toContainText("击倒");
  await p.keyboard.press("Enter");
  await step(p, "gear");
  await expect(p.locator(".playerCardDialog .tourCoach")).toBeVisible();
  await click(p, ".tourNext");
  await act(p, "close-match", "dialog.sheet .sheetTitle button");
  await act(p, "analysis", "[data-guide=nav-analysis]");
  await act(p, "trend", "[data-guide=daily]");
  await act(p, "matrix", "[data-guide=matrix]");
  await act(p, "bucket", ".ia-grid tbody .ia-link");
  await act(p, "back-analysis", ".drillBar button");
  await step(p, "rotations");
  await expect(p.locator("[data-guide=matrix]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await click(p, "[data-guide=nav-rotations]");
  await step(p, "rotation-stage");
  const stageMap = p
    .locator(
      '.rotationTimeline > li:first-child .rotationSlot[data-group="bankara_challenge"] .rotationMap',
    )
    .first();
  await stageMap.hover();
  await expect(p.locator(".tourFeedback")).toContainText("场地数据");
  await stageMap.click();
  await step(p, "stage-card");
  await expect(p.locator("dialog[open] .stageCard")).toBeVisible();
  await expect(p.locator("dialog[open] .tourCoach")).toBeVisible();
  const stageRule = p.locator('.stageLine > button[data-selected="true"]').first();
  await stageRule.hover();
  await expect(p.locator(".tourFeedback")).toContainText("真格区域");
  await stageRule.click();
  await expect(p.locator(".stageRecords")).toBeVisible();
  await step(p, "stage-card");
  await click(p, ".tourNext");
  await step(p, "rotation-mode");
  await p.locator("[data-guide=rotation-mode]").selectOption("regular");
  await expect(p.locator(".tourFeedback")).toContainText("活动比赛");
  await p.locator("[data-guide=rotation-mode]").selectOption("event");
  await step(p, "rotation-coop");
  await expect(p.locator(".eventSchedule").first()).toBeVisible();
  await click(p, "[data-guide=rotation-coop]");
  await step(p, "battles");
  await expect(p.locator(".rotationSupply").first()).toBeVisible();
  await click(p, "[data-guide=nav-battles]");
  await act(p, "cards", "[data-guide=cards]");
  await act(p, "coop", "[data-guide=coop]");
  await act(p, "failed", "[data-guide=failed]");
  await act(p, "shift", ".coopList .coopRowOpen");
  await step(p, "wave");
  await p.locator("[data-quota]").first().press("Enter");
  await expect(p.locator(".tourFeedback")).toContainText("达标");
  await p.locator("[data-quota]").last().focus();
  await expect(p.locator(".tourFeedback")).toContainText("还差");
  await p.keyboard.press("Enter");
  await act(p, "crew", ".coopCrewTable .rosterPlayerBtn");
  await step(p, "kit");
  const weapons = p.locator(".coopWeapons .pcGearVisual");
  await weapons.first().focus();
  await expect(p.locator(".tourFeedback")).toContainText("WAVE 1");
  await weapons.last().hover();
  await expect(p.locator(".tourFeedback")).toContainText("WAVE 3");
  await expect(p.locator(".tourFeedback")).toContainText(
    await weapons.last().locator(".pcGearPieceName").innerText(),
  );
  await act(p, "kit", ".tourNext");
  await act(p, "close-shift", "dialog.sheet .sheetTitle button");
  await act(p, "import", "[data-guide=import]");
  await act(p, "sample", ".dt-drop");
  await act(p, "duplicates", "[data-guide=repeat]");
  await expect(p.locator(".dt-save")).toContainText("将写入 1 条");
  await act(p, "confirm", ".dt-save .primary");
  await step(p, "game-end");
  await expect(p.locator(".profile")).toContainText("113 条记录");
  await expect(p.locator(".tourActions button")).toHaveCount(preview ? 4 : 2);
  await click(p, ".tourNext");
  await expect(p.locator(".guideWelcome")).toHaveCount(0);
  expect(await p.evaluate(() => window.practiceWrites)).toEqual([]);
  await p.reload();
  await expect(p.locator(".profile")).toContainText("112 条记录");
  await expect(p.locator(".guideWelcome")).toHaveCount(0);
  await expect(
    await p.evaluate(() => localStorage.getItem("matchstamp:schedules:v1")),
  ).toBeNull();
  await click(p, ".hero .timeline button");
  const detail = p.locator("dialog.sheet[open]");
  await expect(detail).toBeVisible();
  expect(
    await detail.evaluate(
      (d) => getComputedStyle(d, "::backdrop").backgroundColor,
    ),
  ).not.toBe("rgba(0, 0, 0, 0)");
  await p.keyboard.press("Escape");
}
async function restartFlow() {
  const p = await openPage(true);
  await p.setViewportSize({ width: 320, height: 568 });
  await p.goto(url);
  await btn(p, "Matchstamp 入门").tap();
  await jump(p, "试试随页讲解", "page-help");
  await btn(p, "随页讲解").tap();
  await expect(p.locator(".lensTip")).toBeVisible();
  await btn(p, "媒体").tap();
  await expect(p.locator(".toolbar h1")).toHaveText("总览");
  await btn(p, "退出随页讲解").tap();
  await step(p, "edit");
  await jump(p, "拖到想回看", "scrub");
  await p.locator(".guidePlayback input").tap({ position: { x: 120, y: 12 } });
  await step(p, "mark");
  await btn(p, "暂停引导").tap();
  await expect(btn(p, "继续 Matchstamp 入门")).toBeFocused();
  await btn(p, "继续 Matchstamp 入门").tap();
  await jump(p, "把片段加入集锦", "add-reel");
  await btn(p, "上一步").tap();
  await step(p, "accept-highlight");
  await btn(p, "暂停引导").tap();
  await btn(p, "斯普拉遁 3 入门").tap();
  await jump(p, "对照各规则胜率与原局", "stage-card");
  await btn(p, "上一步").tap();
  await step(p, "rotation-stage");
  await jump(p, "看看主、副技能", "gear");
  await btn(p, "上一步").tap();
  await step(p, "roster");
  await jump(p, "核对每波的武器", "kit");
  await expect(p.locator(".tourFeedback")).toContainText("WAVE 1");
  await p.keyboard.press("Tab");
  await expect(p.locator(".tourFeedback")).toContainText("WAVE 2");
  await jump(p, "哪一波没交够", "wave");
  await btn(p, "查看全部步骤").tap();
  await p.keyboard.press("Escape");
  await step(p, "wave");
  await p.keyboard.press("Escape");
  await btn(p, "收起入门指南").tap();
  await p.reload();
  await expect(p.locator(".homeGrid")).toBeVisible();
  await expect(p.locator(".guideWelcome")).toHaveCount(0);
  await settings(p);
  await btn(p, "继续 Matchstamp 入门").tap();
  await step(p, "accept-highlight");
  await btn(p, "查看全部步骤").tap();
  await btn(p, "跳过引导").tap();
  await expect(btn(p, "Matchstamp 入门")).toBeFocused();
  await btn(p, "游戏设置").tap();
  await btn(p, "继续斯普拉遁 3 入门").tap();
  await step(p, "wave");
  await p.setViewportSize({ width: 667, height: 320 });
  await step(p, "wave");
  await p.locator("[data-quota]").last().tap();
  await step(p, "crew");
  await jump(p, "确认只写入", "confirm");
  await btn(p, "上一步").tap();
  await step(p, "duplicates");
  await btn(p, "暂停引导").tap();
  await expect(btn(p, "继续斯普拉遁 3 入门")).toBeVisible();
  await p.close();
}
async function launchFlow(p) {
  for (const source of [
    "本地文件",
    ...(preview ? ["stat.ink 同步", "Splashcat 同步"] : []),
    "手记一局",
  ]) {
    await settings(p, "游戏设置");
    await btn(p, "斯普拉遁 3 入门").click();
    await jump(p, "记录自己的对局", "game-end");
    await btn(p, source).filter({ visible: true }).last().click();
    if (source === "手记一局")
      await expect(p.getByRole("dialog", { name: source })).toBeVisible();
    else {
      await expect(p.locator(".dt-destination")).toContainText("我的档案");
      if (preview)
        await expect(btn(p, source)).toHaveAttribute("aria-pressed", "true");
    }
    await p.keyboard.press("Escape");
    await expect(p.locator(".profile")).toContainText("0 条记录");
  }
  await btn(p, "切换游戏").click();
  await btn(p, "添加游戏").click();
  await p.getByLabel("游戏名称").fill("引导测试");
  await btn(p, "创建并切换").click();
  await settings(p, "游戏设置");
  await expect(btn(p, "斯普拉遁 3 入门")).toHaveCount(0);
  await btn(p, "软件设置").click();
  await expect(btn(p, "斯普拉遁 3 入门")).toHaveCount(0);
  await btn(p, "Matchstamp 入门").click();
  await step(p, "games");
  await expect(p.locator(".gameButton")).toContainText("引导测试");
  await jump(p, "开始自己的第一次复盘", "app-end");
  await btn(p, "查看备份与恢复").click();
  await expect(btn(p, "备份当前档案")).toBeFocused();
}
async function blockedStorage() {
  const p = await openPage();
  await p.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("Unavailable");
      },
    }),
  );
  await p.goto(url);
  await btn(p, "Matchstamp 入门").click();
  await jump(p, "写下下次要看", "mark-title");
  await p.keyboard.press("Escape");
  await btn(p, "继续 Matchstamp 入门").click();
  await step(p, "mark-title");
  await p.close();
}
async function exploreFlow(touch) {
  const p = await openPage(touch);
  if (touch) await p.setViewportSize({ width: 390, height: 740 });
  await p.goto(url);
  const toggle = btn(p, "随页讲解");
  const tip = p.locator(".lensTip");
  const activate = (target) => (touch ? target.tap() : target.click());
  const peek = async (selector, text) => {
    const target = p.locator(selector).first();
    if (touch) await target.tap();
    else await target.hover();
    await expect(tip).toContainText(text);
    await expect(tip).toBeInViewport({ ratio: 0.99 });
    await expect(p.locator(".lensHighlight")).toBeVisible();
  };
  await expect(toggle).toBeVisible();
  if (touch) await toggle.tap();
  else await p.keyboard.press("?");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await activate(p.locator("[data-guide=import]"));
  await expect(tip).toContainText("导入战绩");
  await p.keyboard.press("Control+k");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  if (!touch) {
    await p.locator(".toolbar .search").focus();
    await expect(tip).toContainText("搜索当前档案");
    await p.keyboard.press("Tab");
    await expect(tip).toContainText("手记一局");
  }
  await peek(".hero .timeline button", "第 1 局");
  await activate(btn(p, "分析"));
  await peek(".ia-stats .ia-val", "指标口径");
  await activate(p.locator("[data-guide=matrix]"));
  await peek(".ia-grid td:first-child .ia-link", "交叉比较");
  await activate(btn(p, "日程"));
  await peek(".rotationFilters", "切换日程类型");
  await peek(".rotationSource", "排班更新时间");
  await activate(btn(p, "对局"));
  await peek(".bcTime [data-filter=time]", "筛选日期");
  await peek(".bcTime [data-filter=session]", "筛选场次");
  await peek(".bcInfo [data-filter=duration]", "前后各 15 秒");
  await peek(".bcSpecial [data-filter=specialWeapon]", "按特殊武器筛选");
  await peek(".bcSpecial [data-filter=specials]", "按大招次数筛选");
  await peek(".bcMedals button", "按徽章筛选");
  await activate(p.locator(".bcMeta [data-filter=weapon]").first());
  await expect(p.locator(".scopeBar .chip")).toHaveCount(0);
  await activate(btn(p, "表格"));
  await activate(p.locator(".battleColumns summary"));
  await peek(".battleColumns .orderOptions button", "长按");
  await peek(".battleTable thead button", "Shift");
  await peek(".btCheckCol input", "全选此页");
  await peek(".battleTable tbody .btTimeCell button", "筛选日期");
  await peek("[data-battle-help=density]", "悬停");
  await activate(btn(p, "卡片"));
  await activate(p.locator("[data-guide=coop]"));
  await peek(".coopGradeBadge", "99 点");
  await peek(".coopStageCard", "场地表现");
  await expect(p.locator(".coopRow")).toHaveCount(12);
  await peek("[data-battle-help=scales]", "鳞片");
  await peek(".coopRowGrade", "打工后的评价");
  await peek(".coopRowStatus", "逐波复盘");
  await activate(btn(p, "媒体"));
  await peek(".ml-import button", "添加素材");
  await activate(p.locator("[data-guide=highlights]"));
  await peek(".hl-index", "整理高光");
  await activate(btn(p, "复盘"));
  await peek(".noteList button", "笔记与收藏");
  await activate(btn(p, "资料与设置"));
  await peek("[data-guide=backup]", "备份当前档案");
  await activate(btn(p, "游戏设置"));
  await expect(tip).toContainText(
    url.includes("/dist-web/") ? "战绩导入和社区查询方式" : "stat.ink 战绩检查",
  );
  await peek(".gameSettings .settingRow", "我的档案");
  await activate(btn(p, "档案资料"));
  await expect(tip).toContainText("当前档案的名称");
  if (touch) await btn(p, "退出随页讲解").tap();
  else await p.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await activate(btn(p, "软件设置"));
  await activate(btn(p, "Matchstamp 入门"));
  await step(p, "games");
  await p.close();
}
try {
  const p = await openPage();
  await appFlow(p);
  await gameFlow(p);
  await restartFlow();
  await launchFlow(p);
  await blockedStorage();
  await exploreFlow(false);
  await exploreFlow(true);
  expect(errors).toEqual([]);
  console.log(
    "PASS: live pages, pointer, keyboard, touch, progress, import rehearsal, archive isolation and page help",
  );
} finally {
  await browser.close();
}

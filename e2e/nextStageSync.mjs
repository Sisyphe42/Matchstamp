// Run against local demo preview server on http://127.0.0.1:4173.
// Verifies auto-sync notice, incremental sync, backfill partial-failure resume,
// enriched battle details (including 360px narrow viewport), and Salmon Run E2E.
import { chromium, expect } from "@playwright/test";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";

const origin = "http://127.0.0.1:4173";
const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "msedge" }));

try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 860 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  page.setDefaultTimeout(6000);

  const uuid1 = "11111111-1111-4111-8111-111111111111";
  const uuid2 = "22222222-2222-4222-8222-222222222222";
  const coopUuid1 = "33333333-3333-4333-8333-333333333333";

  let failPage2 = false;
  const makePlayers = (mine) =>
    Array.from({ length: 4 }, (_, i) => ({
      name: (mine ? "队友" : "对手") + i,
      me: mine && i === 0,
      weapon: { key: "sshooter", name: { zh_CN: "斯普拉射击枪" } },
      kill: 6 - i,
      assist: 2,
      death: 3,
      special: 2,
      inked: 980,
      disconnected: false,
      number: mine && i === 0 ? "0421" : "100" + i,
      splashtag_title: mine && i === 0 ? "超强 涂地达人" : undefined,
      crown_type: mine && i === 0 ? "x" : undefined,
      gears:
        mine && i === 0
          ? {
              head: {
                gear: { name: { zh_CN: "工作帽" } },
                primary_ability: { name: { zh_CN: "回归" } },
                secondary_abilities: [
                  { name: { zh_CN: "游泳速度提升" } },
                  { name: { zh_CN: "超级跳跃时间缩短" } },
                ],
              },
              clothing: {
                gear: { name: { zh_CN: "复刻夹克" } },
                primary_ability: { name: { zh_CN: "忍者鱿鱼" } },
                secondary_abilities: [{ name: { zh_CN: "副武器影响减轻" } }],
              },
              shoes: {
                gear: { name: { zh_CN: "高帮球鞋" } },
                primary_ability: { name: { zh_CN: "隐身跳跃" } },
                secondary_abilities: [{ name: { zh_CN: "对手墨汁影响减轻" } }],
              },
            }
          : undefined,
    }));

  const richBattle = (id, uuid, ts, xAfter) => ({
    id,
    uuid,
    user: { id: 9, screen_name: "encrust_test" },
    rule: { key: "area", name: { zh_CN: "真格区域" } },
    lobby: { key: "xmatch", name: { zh_CN: "X 比赛" } },
    stage: { key: "amabi", name: { zh_CN: "海女美术大学" } },
    weapon: { key: "sshooter", name: { zh_CN: "斯普拉射击枪" } },
    game_version: { tag: "9.3.0" },
    cash_before: 0,
    cash_after: 125,
    user_agent: { name: "TestCollector", version: "1.1" },
    result: "win",
    knockout: true,
    kill: 9,
    assist: 2,
    kill_or_assist: 11,
    death: 3,
    special: 3,
    inked: 1240,
    our_team_count: 100,
    their_team_count: 25,
    start_at: { time: ts },
    end_at: { time: ts + 240 },
    rank_before: { key: "s+" },
    rank_before_s_plus: 4,
    rank_after: { key: "s+" },
    rank_after_s_plus: 5,
    rank_exp_change: -15,
    rank_up_battle: true,
    x_power_before: 2140.5,
    x_power_after: xAfter,
    replay_code: "R123-4567-89AB-CDEF",
    medals: [
      { name: { zh_CN: "最多涂地面积第一名" } },
      { name: { zh_CN: "最多击倒第一名" } },
    ],
    our_team_theme: "未来派",
    their_team_theme: "现在派",
    our_team_color: "#22c55e",
    their_team_color: "#a855f7",
    our_team_win_streak: 4,
    our_team_members: makePlayers(true),
    their_team_members: makePlayers(false),
  });

  const singleId = "017ad001-15ce-4313-8322-38185566aced";
  const coopStatRows = [
    {
      id: "coop-stat-1",
      uuid: coopUuid1,
      user: { id: 9, screen_name: "encrust_test" },
      stage: { key: "shakeup", name: { zh_CN: "麦年海洋发电所" } },
      big_run: false,
      eggstra_work: false,
      danger_rate: 332.9,
      title_after: { name: { zh_CN: "传说" } },
      title_exp_before: 120,
      title_exp_after: 140,
      clear_waves: 3,
      golden_eggs: 118,
      power_eggs: 3420,
      king_salmonid: { name: { zh_CN: "横纲" } },
      clear_extra: true,
      bronze_scale: 8,
      silver_scale: 3,
      gold_scale: 1,
      start_at: { time: 1735000000 },
      waves: [
        {
          tide: { key: "normal" },
          event: null,
          golden_quota: 25,
          golden_delivered: 36,
          golden_appearances: 50,
        },
        {
          tide: { key: "high" },
          event: { name: { zh_CN: "雾" } },
          golden_quota: 28,
          golden_delivered: 42,
          golden_appearances: 55,
        },
        {
          tide: { key: "low" },
          event: null,
          golden_quota: 30,
          golden_delivered: 40,
          golden_appearances: 52,
        },
      ],
      players: [
        {
          name: "我",
          me: true,
          weapons: [{ name: { zh_CN: "斯普拉射击枪" } }],
          golden_eggs: 34,
          golden_assist: 5,
          power_eggs: 980,
          rescue: 4,
          rescued: 1,
          defeat_boss: 14,
          disconnected: false,
        },
      ],
      bosses: {
        bakudan: {
          boss: { name: { zh_CN: "炸弹鱼" } },
          appearances: 6,
          defeated: 5,
          defeated_by_me: 2,
        },
      },
    },
    {
      id: "coop-stat-2",
      uuid: "44444444-4444-4444-8444-444444444444",
      user: { id: 9, screen_name: "encrust_test" },
      big_stage: { key: "amabi", name: { zh_CN: "海女美术大学" } },
      big_run: true,
      eggstra_work: false,
      danger_rate: 210,
      clear_waves: 2,
      fail_reason: { name: { zh_CN: "全员阵亡" } },
      golden_eggs: 64,
      power_eggs: 2100,
      start_at: { time: 1734990000 },
    },
  ];

  await page.route("**/*", async (route) => {
    const req = route.request();
    if (!req.url().startsWith(origin + "/")) {
      errors.push("external: " + req.url());
      return route.abort();
    }
    if (req.url() === origin + "/__matchstamp/stat-config") {
      return route.fulfill({
        json: { configured: true, username: "encrust_test" },
      });
    }
    if (req.url() !== origin + "/__matchstamp/read") return route.continue();
    const h = await req.allHeaders();
    const path = h["x-matchstamp-path"];
    if (path === "/api/v3/salmon/" + singleId) {
      expect(h.authorization).toBeUndefined();
      expect(h["x-matchstamp-local-key"]).toBeUndefined();
      return route.fulfill({
        json: {
          ...coopStatRows[0],
          id: singleId,
          uuid: undefined,
          private: true,
          job_point: 901,
          note: "海风模拟演练",
          king_salmonid: null,
          clear_extra: null,
          guessed_king_salmonid: { name: { zh_CN: "辰龙" } },
          title_before: { name: { zh_CN: "达人" } },
          title_exp_before: 420,
          title_exp_after: 40,
        },
      });
    }
    if (path === "/api/v3/s3s/uuid-list") {
      return route.fulfill({ json: [uuid1, uuid2] });
    }
    if (path === "/api/v3/salmon/uuid-list") {
      return route.fulfill({ json: [coopUuid1] });
    }
    if (path === "/@encrust_test/salmon3.json?page=1") {
      return route.fulfill({ json: coopStatRows });
    }
    if (path === "/@encrust_test/spl3/index.json?page=1") {
      // Return 100 items on page 1 when backfill test needs page 2, else 2 items
      if (failPage2) {
        const page1 = [
          richBattle("b-rich-1", uuid1, 1735010000, 2168.4),
          richBattle("b-rich-2", uuid2, 1735009000, 2152.0),
          ...Array.from({ length: 98 }, (_, i) =>
            richBattle(
              "b-hist-" + (i + 3),
              "55555555-5555-4555-8555-" + String(i + 3).padStart(12, "0"),
              1735008000 - i * 300,
              2100,
            ),
          ),
        ];
        return route.fulfill({ json: page1 });
      }
      return route.fulfill({
        json: [
          richBattle("b-rich-1", uuid1, 1735010000, 2168.4),
          richBattle("b-rich-2", uuid2, 1735009000, 2152.0),
        ],
      });
    }
    if (path === "/@encrust_test/spl3/index.json?page=2") {
      if (failPage2) {
        return route.fulfill({ status: 502, body: "null" });
      }
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: [] });
  });

  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();

  await page.goto(origin);
  await button("退出演示").click();

  // 1. Auto-sync notice detects 2 new matches
  const notice = page.locator(".syncNotice");
  await expect(notice).toContainText("检测到 2 局新记录");
  await button("去同步", notice).click();

  const modal = page.locator("dialog.dt-modal");
  await expect(modal.getByText("自动检查新局")).toBeVisible();

  // 2. Incremental sync imports 2 enriched battles
  await modal.getByLabel("读取范围").selectOption("incremental");
  await button("同步预览", modal).click();
  await expect(button("新增 2", modal)).toBeVisible();
  await button("确认导入", modal).click();

  // Coverage is independent for battles and shifts.
  await expect(notice).toContainText("1 班新打工");
  await expect(notice).not.toContainText("局新记录");

  // 3. Re-running incremental sync reports up-to-date in place
  await button("导入").click();
  await button("stat.ink 同步", modal).click();
  await modal.getByLabel("读取范围").selectOption("incremental");
  await button("同步预览", modal).click();
  await expect(modal.locator(".dt-uptodate")).toContainText(
    "已全部在当前档案中",
  );

  // 4. Backfill partial failure preserves page 1 and records resume cursor
  failPage2 = true;
  await modal.getByLabel("读取范围").selectOption("backfill");
  await button("同步预览", modal).click();
  await expect(modal.locator(".dt-partial")).toContainText("第 2 页读取失败", {
    timeout: 15000,
  });
  await button("先预览已读记录", modal).click();
  await expect(modal.locator(".dt-partial-banner")).toContainText("第 2 页");
  await button("确认导入", modal).click();
  failPage2 = false;

  // Verify resume cursor appears when opening backfill again
  await button("导入").click();
  await button("stat.ink 同步", modal).click();
  await modal.getByLabel("读取范围").selectOption("backfill");
  await expect(modal.locator(".dt-backfill-card")).toContainText(
    "上次已补录至第 1 页 · 累计 100 条",
  );
  await expect(modal.locator(".dt-backfill-card")).toContainText(
    "从第 1 页继续",
  );
  await button("关闭", modal).click();

  // 5. Enriched battle details + Ctrl+K search + 360px narrow viewport fit
  await page.keyboard.press("Control+k");
  const finder = page.locator(".finder input");
  await finder.fill("TestCollector");
  await expect(page.locator(".findMatch").first()).toBeVisible();
  await finder.fill("R123-4567-89AB-CDEF");
  await expect(page.locator(".findMatch").first()).toBeVisible();
  await page.locator(".findMatch").first().click();

  const detail = page.locator("dialog.sheet[open]");
  await expect(detail).toContainText("0 → 125");
  await expect(detail.locator(".detailSource")).toContainText(
    "TestCollector 1.1",
  );
  await expect(detail).toContainText("S+4 → S+5");
  await expect(detail).toContainText("-15");
  await expect(detail).toContainText("升段战");
  await expect(detail).toContainText("2168.4");
  await expect(detail).toContainText("最多涂地面积第一名");
  await expect(detail.locator(".teamBar")).toHaveCount(0);
  await expect(detail.locator(".rosterTeamName")).toHaveText([
    "我方 · 未来派",
    "对方 · 现在派",
  ]);
  await detail.locator(".rosterPlayerBtn").first().click();
  const playerCard = page.locator("dialog.playerCardDialog[open]");
  await expect(playerCard).toBeVisible();
  await expect(playerCard).toContainText("超强 涂地达人");
  await expect(playerCard).toContainText("忍者鱿鱼");
  await expect(playerCard).toContainText("词条统计");
  await playerCard.getByRole("button", { name: "关闭" }).click();
  await expect(playerCard).toHaveCount(0);

  await page.setViewportSize({ width: 360, height: 840 });
  const detailOverflow = await detail.evaluate(
    (el) => el.scrollWidth - el.clientWidth,
  );
  expect(detailOverflow).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 860 });

  // 6. Salmon Run sync via stat.ink + local s3si.ts COOP file import
  await button("导入").click();
  await button("stat.ink 同步", modal).click();
  await button("打工", modal).click();
  await modal.getByLabel("读取范围").selectOption("backfill");
  await expect(modal.locator(".dt-backfill-card")).toHaveCount(0);
  await button("同步预览", modal).click();
  await expect(modal).toContainText("麦年海洋发电所");
  await expect(modal).toContainText("海女美术大学");
  await button("确认导入", modal).click();

  await expect(notice).toHaveCount(0);
  await button("导入").click();
  await button("stat.ink 同步", modal).click();
  await button("打工", modal).click();
  await modal.getByLabel("读取范围").selectOption("backfill");
  await expect(modal.locator(".dt-backfill-card")).toContainText("已到末页");
  await button("关闭", modal).click();

  const richer = structuredClone(coopStatRows[0]);
  richer.job_point = 333;
  richer.players[0].uniform = { name: { zh_CN: "橙色工作服" } };
  await button("导入").click();
  await modal.locator("input[type=file]").setInputFiles({
    name: "extra.jsonl.gz",
    mimeType: "application/gzip",
    buffer: gzipSync(
      JSON.stringify(richer) + "\n" + JSON.stringify(coopStatRows[1]),
    ),
  });
  await expect(modal).toContainText("补全");
  await button("确认导入", modal).click();
  await page.keyboard.press("Control+k");
  await finder.fill("橙色工作服");
  await page
    .locator(".finder button.item", { hasText: "麦年海洋发电所" })
    .click();
  await expect(page.locator("dialog.sheet[open]")).toContainText("333");
  await page.keyboard.press("Escape");

  // Import local s3si.ts COOP file (1 new shift)
  const localCoop = {
    type: "COOP",
    data: {
      type: "CoopInfo",
      detail: {
        id: btoa(
          "CoopHistoryDetail-u-localacct:20260103T120000_99999999-9999-4999-8999-999999999999",
        ),
        rule: "REGULAR",
        playedTime: "2026-01-03T12:00:00Z",
        dangerRate: 3.33,
        resultWave: 0,
        coopStage: { name: "新卷堡" },
        afterGrade: { name: "传说" },
        afterGradePoint: 80,
        myResult: {
          player: {
            name: "我",
            species: "OCTOLING",
            nameplate: {
              background: { id: btoa("NameplateBackground-2303") },
              badges: [{ id: btoa("Badge-5210000") }],
            },
          },
          weapons: [{ name: "洗洁精" }],
          deliverCount: 28,
          goldenAssistCount: 4,
          deliverPowerCount: 820,
          rescueCount: 3,
          rescuedCount: 0,
          defeatEnemyCount: 11,
        },
        memberResults: [],
        waveResults: [
          {
            waveNumber: 1,
            waterLevel: 1,
            deliverNorm: 20,
            teamDeliverCount: 31,
            goldenPopCount: 40,
          },
          {
            waveNumber: 2,
            waterLevel: 2,
            deliverNorm: 22,
            teamDeliverCount: 30,
            goldenPopCount: 42,
          },
          {
            waveNumber: 3,
            waterLevel: 0,
            deliverNorm: 24,
            teamDeliverCount: 32,
            goldenPopCount: 45,
          },
        ],
        enemyResults: [],
      },
    },
  };
  await button("导入").click();
  await modal.locator("input[type=file]").setInputFiles({
    name: "coop-local.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(localCoop)),
  });
  await expect(modal).toContainText("新卷堡");
  await button("确认导入", modal).click();

  // Home shows Salmon Run summary card -> click through to CoopView
  await button("总览", page.locator(".rail")).click();
  await expect(page.locator(".coopCard")).toContainText("3");
  await expect(page.locator(".coopCard .isMax")).toContainText("333%");
  await button("查看打工记录").click();

  // CoopView displays 3 shifts, filter + detail modal + notes
  await expect(page.locator(".coopView")).toContainText("麦年海洋发电所");
  await expect(page.locator(".coopView")).toContainText("新卷堡");
  await expect(page.locator(".coopBoard .hazardMaxIcon")).toHaveCount(1);
  await expect(page.locator(".coopRowHazard.isMax")).toContainText("MAX");
  await page.locator(".coopRowOpen", { hasText: "新卷堡" }).click();
  await expect(page.locator(".coopScore .isMax")).toContainText("333%");
  await page.locator(".coopCrewTable .rosterPlayerBtn").first().click();
  await expect(page.locator(".coopDetailBody .pcBannerImg")).toBeVisible();
  await expect(page.locator(".coopDetailBody .pcNplBadge")).toHaveCount(1);
  const rescues = page.locator(".coopPlayerStats .rescueIcon");
  await expect(rescues).toHaveCount(2);
  await expect
    .poll(() =>
      rescues.evaluateAll((icons) => icons.map((img) => img.naturalWidth)),
    )
    .toEqual([140, 120]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(".coopRowOpen", { hasText: "麦年海洋发电所" }).click();
  await expect(page.locator(".coopScore .coopHazard")).toContainText("332.9%");
  await expect(page.locator(".coopScore .isMax")).toHaveCount(0);
  const coopModal = page.locator("dialog.sheet[open]");
  await expect(coopModal).toContainText("横纲");
  await expect(coopModal).toContainText("炸弹鱼");
  await coopModal.locator("textarea").fill("满潮雾天优先清炸弹鱼");
  await button("保存笔记", coopModal).click();
  await page.keyboard.press("Escape");

  // 7. Undo a Salmon Run batch in HistoryPanel & export valid backup
  await button("资料与设置", page.locator(".rail")).click();
  await button("批次与修订").click();
  await expect(modal).toContainText("coop-local.json");
  await expect(
    modal.locator(".history-tag", { hasText: "打工" }).first(),
  ).toBeVisible();
  const coopBatchCard = modal
    .locator(".history-item", { hasText: "coop-local.json" })
    .first();
  await button("撤销本批", coopBatchCard).click();
  await button("确认撤销整批", modal).click();
  await expect(
    modal.getByRole("status").filter({ hasText: "已撤销" }),
  ).toBeVisible();
  const patch = modal
    .locator(".history-item", { hasText: "extra.jsonl.gz" })
    .first();
  await button("撤销本批", patch).click();
  await button("确认撤销整批", modal).click();
  await expect(patch).toHaveCount(0);
  await button("关闭", modal).click();

  const download = page.waitForEvent("download");
  await button("备份当前档案").click();
  const backupText = await readFile(await (await download).path(), "utf8");
  const backup = JSON.parse(backupText);
  expect(backup.profile.coops).toHaveLength(2);
  const kept = backup.profile.coops.find(
    (row) => row.sourceId === "coop-stat-1",
  );
  expect(kept.notes).toBe("满潮雾天优先清炸弹鱼");
  expect(kept.jobPoint).toBeUndefined();
  expect(kept.players[0].uniform).toBeUndefined();
  expect(backup.profile.battles.length).toBeGreaterThanOrEqual(2);

  await button("导入").click();
  await button("stat.ink 同步", modal).click();
  await button("打工", modal).click();
  await modal.getByLabel("读取范围").selectOption("single");
  await modal.getByLabel("单局链接或服务端 UUID").fill(singleId);
  await button("同步预览", modal).click();
  await expect(modal).toContainText("公开打工详情");
  await expect(modal).toContainText("私人 · 麦年海洋发电所");
  await button("确认导入", modal).click();
  await button("导入").click();
  await button("stat.ink 同步", modal).click();
  await button("打工", modal).click();
  await modal.getByLabel("读取范围").selectOption("audit");
  await button("同步预览", modal).click();
  await expect(modal).toContainText("公开列表未见 1 条本地关联记录");
  await button("关闭", modal).click();

  await page.keyboard.press("Control+k");
  await finder.fill("海风模拟演练");
  await page
    .locator(".finder button.item", { hasText: "麦年海洋发电所" })
    .click();
  await expect(detail).toContainText("私人");
  await expect(detail).toContainText("排班预计头目");
  await expect(detail).toContainText("达人 420 → 传说 40");
  await expect(detail).not.toContainText("-380");
  await page.keyboard.press("Escape");
  await expect(page.locator(".coopBoard")).toContainText("获得点数合计 901p");
  await expect(page.locator(".coopBoard")).toContainText("出现 0 次");
  await button("公开打工").click();
  await expect(page.locator(".coopBoard")).not.toContainText("901p");
  expect(errors).toEqual([]);
  console.log(
    "Verified auto-sync notice, incremental sync, backfill partial resume, enriched details (360px fit), Ctrl+K search, Salmon Run dual-source import/view/undo, and backup.",
  );
} finally {
  await browser.close();
}

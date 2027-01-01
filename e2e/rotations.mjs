import { chromium, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { webNavigation } from "./webNavigation.mjs";

const edge = Date.parse("2026-12-31T16:00:00Z");
const hour = 3600000;
const time = (offset, length = 2) => ({
  startTime: new Date(edge + offset * hour).toISOString(),
  endTime: new Date(edge + (offset + length) * hour).toISOString(),
});
const name = (name) => ({ name });
const match = (rule, stage = "Wahoo World") => ({
  vsStages: [name(stage), name("MakoMart")],
  vsRule: { rule },
});
const coop = (offset, weapons, boss) => ({
  ...time(offset, 40),
  setting: {
    coopStage: name("Sockeye Station"),
    weapons,
    boss: boss && name(boss),
  },
});
const weapons = [
  "Splat Roller",
  "Splat Charger",
  "Splatana Wiper",
  "Random",
].map(name);
const response = {
  data: {
    regularSchedules: {
      nodes: [-2, 0, 2].map((t, i) => ({
        ...time(t),
        regularMatchSetting: match(
          "TURF_WAR",
          i ? "Lemuria Hub" : "Wahoo World",
        ),
      })),
    },
    bankaraSchedules: {
      nodes: [
        {
          ...time(-1),
          bankaraMatchSettings: [
            { bankaraMode: "OPEN", ...match("GOAL", "Mahi-Mahi Resort") },
            {
              bankaraMode: "CHALLENGE",
              ...match("AREA", "Inkblot Art Academy"),
            },
          ],
        },
      ],
    },
    xSchedules: { nodes: [{ ...time(-1), xMatchSetting: match("LOFT") }] },
    eventSchedules: {
      nodes: [
        {
          timePeriods: [23, 11, 3, 15, 7, 27].map((n) => time(n)),
          leagueMatchSetting: {
            ...match("CLAM"),
            leagueMatchEvent: { leagueMatchEventId: "PairCup" },
          },
        },
        {
          timePeriods: [time(-0.5, 0.5), time(4)],
          leagueMatchSetting: {
            ...match("AREA", "Inkblot Art Academy"),
            leagueMatchEvent: { leagueMatchEventId: "DeepFog" },
          },
        },
      ],
    },
    festSchedules: {
      nodes: [
        {
          ...time(12),
          festMatchSettings: [
            { festMode: "REGULAR", ...match("TURF_WAR") },
            { festMode: "CHALLENGE", ...match("TURF_WAR") },
          ],
        },
      ],
    },
    currentFest: {
      ...time(12, 48),
      midtermTime: time(36).startTime,
      tricolorStage: name("Wahoo World"),
    },
    coopGroupingSchedule: {
      regularSchedules: {
        nodes: [
          coop(-12, weapons, "Megalodontia"),
          coop(28, Array(4).fill(name("Random")), "Triumvirate"),
        ],
      },
      bigRunSchedules: {
        nodes: [
          coop(
            68,
            Array(4).fill({
              ...name("Random"),
              __splatoon3ink_id: "6e17fbe20efecca9",
            }),
            "Cohozuna",
          ),
        ],
      },
      teamContestSchedules: { nodes: [] },
    },
    currentPlayer: { userIcon: { url: "must-not-persist" } },
  },
};
const button = (p, name) => p.getByRole("button", { name, exact: true });
const region = (p, name) => p.getByRole("region", { name, exact: true });

async function checkFonts(p, themed, shifts = false) {
  await p.evaluate(() => document.fonts.ready);
  const session = await p.context().newCDPSession(p);
  const chinese = "DFPZongYiW7-GB";
  const latin = "Splatoon2";
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const selectors = shifts
      ? [
          ["[data-group=coop] h3", [chinese]],
          [".rotationMap b", [chinese]],
          [".rotationKing h4", [chinese]],
          [".rotationKing strong", [chinese]],
          [".rotationWeapons li > span:last-child", []],
        ]
      : [
          [".rotationFilters button", [chinese]],
          [".rotationWhen strong", [chinese]],
          ["[data-group=regular] h3", [chinese]],
          [".eventSchedule h2", [chinese]],
          [".eventRange .eventClock", [latin]],
          [".eventSession b", [chinese]],
          ["[data-group=bankara_challenge] h3", [chinese]],
          [".rotationRule", [chinese]],
          [".rotationQueue", [chinese]],
          ["[data-group=xmatch] h3", [chinese, latin]],
          ["[data-group=bankara_open] .rotationMap b", [chinese, latin]],
          [".stageCover h3", [chinese]],
          [".stageLine button span:first-child", []],
          [".stageLine button strong", []],
        ];
    for (const [selector, expected] of selectors) {
      const { nodeId } = await session.send("DOM.querySelector", {
        nodeId: root.nodeId,
        selector,
      });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", {
        nodeId,
      });
      expect(fonts.length, selector).toBeGreaterThan(0);
      if (themed && expected.length) {
        expect(fonts.map((f) => f.postScriptName).sort(), selector).toEqual(
          expected,
        );
        expect(
          fonts.every((f) => f.isCustomFont),
          selector,
        ).toBe(true);
      } else {
        expect(
          fonts.some((f) => f.isCustomFont),
          selector,
        ).toBe(false);
      }
    }
  } finally {
    await session.detach();
  }
}

const layout = async (p) =>
  expect(
    await p
      .locator(".rotations")
      .evaluate((el) =>
        [
          el,
          ...el.querySelectorAll(
            "section,button,li,header,dialog,.rotationTools,.rotationSource,.rotationSupply,.rotationWeapons,.rotationKing,.eventTimes,.eventRange,.eventSession,.eventBreak",
          ),
        ]
          .filter((x) => x.scrollWidth > x.clientWidth + 1)
          .map((x) => x.className),
      ),
  ).toEqual([]);

export async function checkWebRotations(browser, hosted) {
  const site = hosted || ["https:", "", "matchstamp.test", ""].join("/");
  const context = await browser.newContext({
    colorScheme: "dark",
    timezoneId: "Asia/Singapore",
    reducedMotion: "reduce",
    viewport: { width: 1330, height: 840 },
  });
  const errors = [];
  let calls = 0,
    direct = 0;
  const header = JSON.parse(
    readFileSync("vercel.json", "utf8"),
  ).headers[0].headers.find((x) => x.key === "Content-Security-Policy");
  await context.route(/^https?:/, async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (req.resourceType() === "document" && req.url() === site)
      return hosted
        ? route.continue()
        : route.fulfill({
            path: "dist-web/index.html",
            contentType: "text/html",
            headers: { [header.key]: header.value },
          });
    const headers = await req.allHeaders();
    const shared =
      url.origin === new URL(site).origin && url.pathname === "/api/schedules";
    if (
      url.protocol !== "https:" ||
      (!shared &&
        (url.host !== "splatoon3.ink" ||
          url.pathname !== "/data/schedules.json")) ||
      url.search ||
      req.method() !== "GET" ||
      req.postData() ||
      ["authorization", "cookie", "referer", "x-matchstamp-local-key"].some(
        (k) => headers[k],
      )
    ) {
      errors.push(req.method() + " " + url.host + url.pathname);
      return route.abort();
    }
    if (shared) {
      calls++;
      if (calls === 1) return route.fulfill({ status: 404 });
      if (calls === 2)
        return route.fulfill({
          status: 422,
          headers: { "Retry-After": "3600" },
        });
      if (calls === 3)
        return route.fulfill({
          json: {
            ...JSON.parse(file.toString()).snapshot,
            updated: edge + 2 * hour,
            provider: "spla3",
          },
        });
      return route.fulfill({ status: 429, headers: { "Retry-After": "7200" } });
    }
    direct++;
    const cors = { "Access-Control-Allow-Origin": "*" };
    return route.fulfill({ json: response, headers: cors });
  });
  const p = await context.newPage();
  p.setDefaultTimeout(9000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.install({ time: edge - 120000 });
  await p.clock.pauseAt(edge - 30000);
  const navigation = webNavigation(hosted);
  await p.goto(site, navigation);
  const open = () => button(p, "日程").click();
  expect(calls).toBe(0);
  await open();
  const regular = region(p, "一般比赛").first();
  const challenge = region(p, "蛮颓比赛（挑战）");
  const periods = p.locator(".rotationTimeline > li");
  const filters = p.getByLabel("日程模式");
  const stage = p.getByRole("dialog", { name: "场地数据" });
  const zone = p.locator(".rotationZone:visible");
  const source = p.locator(".rotationSource");
  await expect(
    p.locator('[data-guide="nav-analysis"] + [data-guide="nav-rotations"]'),
  ).toHaveCount(1);
  await expect(zone).toHaveText("UTC+8");
  await expect(regular).toContainText("醋饭海洋世界");
  await expect(regular.locator("h3")).toHaveText("一般比赛");
  const turf = regular.locator("h3 > img.lobbyIcon:first-child");
  await expect(turf).toBeVisible();
  expect(await turf.evaluate((img) => img.naturalWidth)).toBeGreaterThanOrEqual(
    128,
  );
  await expect(regular.locator(".rotationRule")).toHaveCount(0);
  await expect(regular).not.toContainText("占地对战");
  await expect(periods.first()).toContainText(
    "2026-12-31 22:00 – 2027-01-01 00:00",
  );
  await expect(
    periods.locator(".rotationWhen time:first-of-type").first(),
  ).toHaveAttribute("datetime", time(-2).startTime);
  await expect(periods.nth(1).locator(".rotationSlot")).toHaveCount(3);
  const times = await periods.evaluateAll((items) =>
    items.map((el) => [
      el.querySelector("time").dateTime,
      el.getBoundingClientRect().top,
    ]),
  );
  expect(times.length).toBeGreaterThan(3);
  for (let i = 1; i < times.length; i++) {
    expect(Date.parse(times[i][0])).toBeGreaterThanOrEqual(
      Date.parse(times[i - 1][0]),
    );
    expect(times[i][1]).toBeGreaterThan(times[i - 1][1]);
  }
  for (const [group, label] of [
    ["蛮颓比赛（挑战）", "真格区域"],
    ["蛮颓比赛（开放）", "真格鱼虎对战"],
    ["X 比赛", "真格塔楼"],
    ["祭典比赛（挑战）", "占地对战"],
    ["祭典比赛（开放）", "占地对战"],
    ["三色夺宝比赛", "三色夺宝对战"],
  ]) {
    const first = region(p, group).first();
    await expect(first).toContainText(label);
    const icon = first.locator("img.ruleIcon");
    await expect(icon).toBeVisible();
    expect(await icon.evaluate((el) => el.naturalWidth)).toBeGreaterThanOrEqual(
      128,
    );
    await expect(icon).toHaveCSS("image-rendering", "auto");
    const [title, queue] = group.split(/[（）]/);
    await expect(first.locator("h3")).toHaveText(title);
    await expect(first.getByRole("heading", { name: group })).toBeVisible();
    const tag = first.locator(".rotationRule .rotationQueue");
    if (queue) {
      await expect(tag).toHaveText(queue);
      await expect(tag).toBeVisible();
    } else {
      await expect(tag).toHaveCount(0);
    }
  }
  const events = region(p, "活动比赛");
  const pair = events.filter({ hasText: "最强搭档争夺战" });
  const fog = events.filter({ hasText: "迷雾之战" });
  await expect(events).toHaveCount(2);
  await expect(pair.locator(".rotationRule")).toHaveText("真格蛤蜊");
  await expect(pair.locator(".ruleIcon")).toBeVisible();
  await expect(pair.locator(".rotationMap")).toHaveCount(2);
  await expect(pair.locator(".eventTimes li")).toHaveCount(6);
  await expect(pair.locator(".eventDate")).toHaveCount(2);
  await expect(pair.locator(".eventRange").first()).toHaveText("03:00 – 05:00");
  await expect(pair.locator(".eventRange").nth(4)).toHaveText(
    "23:00 – 2027-01-02 01:00",
  );
  const active = fog.locator('[aria-current="time"]');
  await expect(active).toContainText("进行中");
  await expect(active.locator(".eventStamp")).toContainText("现在 23:59");
  await expect(active.locator(".rotationLeft")).toHaveText("剩余 1 分钟");
  await expect(active.locator(".rotationProgress")).toBeVisible();
  await expect(fog.locator(".eventBreak")).toHaveCount(0);
  await expect(fog.getByText("下一场", { exact: true })).toHaveCount(1);
  await expect(region(p, "一般比赛")).toHaveCount(3);
  await expect(
    region(p, "一般比赛").last().locator(".rotationMap img"),
  ).toHaveCount(2);
  await p.getByLabel("跳到时段").selectOption("3");
  await expect(periods.nth(3).locator("h2")).toBeFocused();
  await expect(periods.nth(3).locator("h2")).toBeInViewport();
  await expect(filters).toBeInViewport();
  await filters.selectOption("event");
  await expect(periods).toHaveCount(2);
  await expect(periods.first().locator("h2")).toBeInViewport();
  const types = p.getByRole("group", { name: "日程类型" });
  await expect(types.getByRole("button")).toHaveCount(2);
  await expect(button(types, "对战")).toHaveAttribute("aria-pressed", "true");
  await expect(filters).toHaveValue("event");
  await p.getByLabel("跳到活动").selectOption("1");
  await expect(pair.locator("h2")).toBeFocused();
  await button(pair, "场地数据 · 醋饭海洋世界").click();
  await expect(stage.locator("[data-selected=true]")).toHaveCount(0);
  await expect(stage).toContainText("活动比赛、私人比赛和三色夺宝不计入");
  await p.keyboard.press("Escape");
  await expect(fog.getByRole("button", { name: /历史/ })).toHaveCount(0);
  await expect(fog.locator(".rotationMap").first()).toBeVisible();
  await button(p, "对战").click();
  const jump = p.locator(".rotationJump");
  const jumpLayout = () =>
    jump.evaluate((el) => [
      el.offsetLeft,
      el.offsetTop,
      el.offsetWidth,
      el.offsetHeight,
    ]);
  const jumpBounds = await jumpLayout();
  await filters.selectOption("bankara");
  await expect(jump).toBeDisabled();
  expect(await jumpLayout()).toEqual(jumpBounds);
  await expect(periods).toHaveCount(1);
  await expect(periods.locator(".rotationSlot")).toHaveCount(2);
  await filters.selectOption("bankara_open");
  await expect(periods.locator(".rotationSlot")).toHaveCount(1);
  await expect(challenge).toHaveCount(0);
  await layout(p);
  await filters.selectOption("all");
  await layout(p);
  await expect(jump).toBeEnabled();
  const photo = button(challenge, "场地数据 · 海女美术大学");
  await photo.press("Enter");
  await expect(stage).toContainText("演示档案");
  await expect(stage.locator(".stageCover img")).toBeVisible();
  await checkFonts(p, true);
  await expect(stage.locator(".stageLine")).toHaveCount(5);
  await expect(
    stage.locator(".stageLine button > span:first-child"),
  ).toHaveText([
    "真格区域",
    "真格塔楼",
    "真格鱼虎对战",
    "真格蛤蜊",
    "占地对战",
  ]);
  await expect(stage.getByText("占地对战", { exact: true })).toBeVisible();
  const area = button(stage, "真格区域 6 胜 5 负 54.5%");
  await expect(area).toHaveAttribute("data-selected", "true");
  await expect(button(stage, "真格塔楼 暂无记录 —")).toBeDisabled();
  await area.click();
  await expect(stage.locator(".rotationRecord")).toHaveCount(11);
  await area.click();
  await expect(stage.locator(".rotationRecord")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await expect(photo).toBeFocused();
  await photo.click();
  await area.click();
  await stage.locator(".rotationRecord").first().click();
  await expect(p.getByRole("dialog", { name: "对局详情" })).toBeVisible();
  await p.keyboard.press("Escape");
  const longest = region(p, "蛮颓比赛（开放）");
  for (const width of [1200, 840, 470, 412, 380, 360, 320]) {
    await p.setViewportSize({ width, height: 760 });
    await layout(p);
    await expect(longest.locator(".lobbyIcon")).toBeVisible();
    await expect(
      p.locator(".rotations").getByRole("button", { name: /历史/ }),
    ).toHaveCount(0);
    await expect(zone).toHaveText("UTC+8");
    const narrow = await p
      .locator(".rotations")
      .evaluate((el) => el.clientWidth <= 760);
    if (narrow) {
      await expect(source.locator(".rotationFresh")).toBeHidden();
      const tabRect = await types.boundingBox();
      const lastRect = await jump.boundingBox();
      expect(tabRect.x + tabRect.width).toBeCloseTo(
        lastRect.x + lastRect.width,
        0,
      );
      const centers = await source
        .locator("time, .rotationZone, .rotationExport")
        .evaluateAll((nodes) =>
          nodes.map((el) => {
            const rect = el.getBoundingClientRect();
            return rect.y + rect.height / 2;
          }),
        );
      expect(centers, "单行时间栏 · " + width).toHaveLength(3);
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(4);
    } else {
      await expect(source.locator(".rotationFresh")).toBeVisible();
      await expect(p.locator(".rotationTools > .rotationZone")).toBeVisible();
    }
    expect(
      await longest.locator("header").evaluate((el) => {
        const top = (s) => el.querySelector(s).getBoundingClientRect().top;
        return Math.abs(top(".rotationQueue") - top("h3"));
      }),
      "日程标题换行 · " + width,
    ).toBeLessThan(14);
  }
  await photo.click();
  await layout(p);
  const ruleHeights = await stage
    .locator(".stageLine button > span:first-child")
    .evaluateAll((labels) => labels.map((el) => el.clientHeight));
  expect(
    Math.max(...ruleHeights),
    "320 像素下规则名保持单行",
  ).toBeLessThanOrEqual(26);
  await button(stage, "去对局").click();
  await expect(stage).toHaveCount(0);
  await expect(p.locator(".scopeBar .chip")).toHaveText("海女美术大学 ×");
  await expect(p.getByLabel("样本范围")).toHaveValue("archive");
  await expect(p.locator(".battleCard")).toHaveCount(11);
  await expect(p.locator(".battleCard .bcLocation b button")).toHaveText(
    Array(11).fill("海女美术大学"),
  );
  await p.locator(".battleCard .bcOpen").first().click();
  await expect(p.getByRole("dialog", { name: "对局详情" })).toBeVisible();
  await p.keyboard.press("Escape");
  await p.locator(".scopeBar .chip").click();
  await expect(p.locator(".scopeBar .chip")).toHaveCount(0);
  await p.setViewportSize({ width: 1330, height: 840 });
  await open();
  await button(regular, "场地数据 · 醋饭海洋世界").click();
  await p.clock.fastForward(30000);
  await expect(stage.locator(".stageCover")).toHaveText("醋饭海洋世界");
  await p.keyboard.press("Escape");
  await expect(periods.locator('[data-group="regular"]').first()).toContainText(
    "龙宫转运站",
  );
  await expect(
    periods.filter({ has: region(p, "一般比赛") }).first(),
  ).toHaveAttribute("data-phase", "now");
  await expect(regular).not.toContainText("醋饭海洋世界");
  expect(calls).toBe(1);
  await filters.selectOption("event");
  await expect(fog.locator(".eventBreak")).toContainText("现在 00:00");
  await expect(fog.locator(".eventBreak")).toContainText("距下一场 4 小时");
  await expect(pair.locator(".eventBreak")).toHaveCount(0);
  await expect(fog.locator(".rotationProgress")).toHaveCount(0);
  await expect(fog.locator(".eventTimes li")).toHaveCount(2);
  await expect(events.first()).toContainText("最强搭档争夺战");
  await expect(fog).toContainText("已结束");
  await expect(fog.getByText("下一场", { exact: true })).toHaveCount(1);
  await expect(events.locator('[aria-current="time"]')).toHaveCount(0);
  for (const width of [1100, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 820 });
    await layout(p);
    expect(
      await pair
        .locator(".eventDate > span")
        .evaluateAll((dates) =>
          dates.every((date) => date.getClientRects().length === 1),
        ),
    ).toBe(true);
    expect(
      await pair
        .locator(".eventRange")
        .first()
        .evaluate((el) => {
          const [a, b] = el.querySelectorAll("time");
          return (
            a.getBoundingClientRect().top === b.getBoundingClientRect().top
          );
        }),
    ).toBe(true);
  }
  await p.setViewportSize({ width: 1330, height: 840 });

  await button(p, "打工").click();
  await button(p, "切换到浅色模式").click();
  const shifts = region(p, "平时的打工");
  await expect(shifts.first()).toContainText("随机 ×1");
  await expect(shifts.last()).toContainText("随机 ×4");
  await expect(shifts.last()).toContainText("头目联合");
  await expect(shifts.first()).toContainText("巨颚");
  await expect(shifts.first().locator(".rotationWeapons li")).toHaveCount(4);
  await expect(shifts.first().locator(".randomWeaponMark")).toHaveCount(1);
  await expect(
    shifts.last().locator(".randomWeaponMark:not(.gold)"),
  ).toHaveCount(4);
  await expect(shifts.first().locator("img.coopStageBadge")).toBeVisible();
  const boss = shifts.first().locator(".rotationKing img.salmometerIcon");
  await expect(boss).toBeVisible();
  expect(await boss.evaluate((img) => img.naturalWidth)).toBeGreaterThanOrEqual(
    128,
  );
  await checkFonts(p, true, true);
  await expect(region(p, "大型跑")).toContainText("熊先生印章武器");
  await expect(
    region(p, "大型跑").locator(".randomWeaponMark.gold"),
  ).toHaveCount(4);
  await expect(
    p.locator(".rotationMissing").filter({ hasText: "团队打工竞赛" }),
  ).toContainText("当前没有排期");
  await filters.selectOption("eggstra_work");
  await expect(periods).toHaveCount(0);
  await button(p, "查看全部打工日程").click();
  await expect(filters).toHaveValue("all");
  await layout(p);
  await p.setViewportSize({ width: 390, height: 844 });
  await layout(p);
  await p.setViewportSize({ width: 320, height: 760 });
  await layout(p);
  const [from, to] = await periods
    .first()
    .locator(".rotationWhen time")
    .evaluateAll((nodes) => nodes.map((e) => e.getBoundingClientRect().top));
  expect(to).toBe(from);
  await shifts
    .first()
    .locator("h3")
    .evaluate((title) => {
      title.scrollIntoView({ block: "start", behavior: "instant" });
    });
  const timeOnTop = await shifts
    .first()
    .locator("h3")
    .evaluate((button) => {
      const { left, top, width, height } = button.getBoundingClientRect();
      const hit = document.elementFromPoint(left + width / 2, top + height / 2);
      return !!hit?.closest(".rotationWhen");
    });
  expect(timeOnTop, "滚动时吸顶时间应盖住班次标题").toBe(true);
  await p.setViewportSize({ width: 1280, height: 820 });
  await button(shifts.first(), "场地数据 · 新卷堡").click();
  await expect(stage).toContainText("通关率");
  await expect(stage.locator(".stageLine")).toHaveCount(3);
  await stage.locator(".stageLine button:not(:disabled)").first().click();
  await expect(stage.locator(".rotationRecord").first()).toBeVisible();
  await expect(
    shifts.first().getByRole("button", { name: /历史/ }),
  ).toHaveCount(0);
  await button(stage, "去对局").click();
  await expect(p.getByLabel("场地筛选")).toHaveValue("新卷堡");
  await expect(p.locator(".coopRowOpen").first()).toContainText("新卷堡");
  await p.locator(".coopRowOpen").first().click();
  await expect(p.getByRole("dialog", { name: "打工详情" })).toBeVisible();
  await p.keyboard.press("Escape");
  await open();
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    button(p, "导出排班").click(),
  ]);
  const file = readFileSync(await download.path());
  expect(file.toString()).not.toMatch(
    /must-not-persist|演示档案|userIcon|profiles/,
  );
  await expect(p.locator(".profile")).toContainText("112 条记录");

  await button(p, "退出演示").first().click();
  await open();
  await regular.locator(".rotationMap").first().click();
  await expect(stage).toContainText("此档案还没有可计入该场地胜率的对战记录");
  await expect(stage.locator(".stageLine button:disabled")).toHaveCount(5);
  await expect(stage).not.toContainText("%");
  await button(stage, "去对局").click();
  await expect(p.locator(".scopeBar .chip")).toContainText("龙宫转运站");
  await expect(p.locator(".battleCard")).toHaveCount(0);
  await open();
  await button(p, "打工").click();
  await button(shifts.first(), "场地数据 · 新卷堡").click();
  await button(stage, "去对局").click();
  await expect(p.getByLabel("场地筛选")).toHaveValue("新卷堡");
  await expect(p.locator(".coopSummary > div")).toHaveCount(6);
  await button(p, "重置筛选").click();
  await expect(p.locator(".coopView")).toContainText("还没有打工记录");
  await expect(p.locator(".profile")).toContainText("0 条记录");
  await p.reload(navigation);
  await open();
  await expect(regular).toBeVisible();
  expect(calls).toBe(1);
  await p.clock.fastForward(hour);
  await expect(p.locator(".rotationSource")).toContainText("格式异常");
  await expect(p.locator(".rotationSource")).toContainText("已过期");
  await expect(regular).toContainText("醋饭海洋世界");
  await expect(region(p, "一般比赛").nth(1)).toContainText("龙宫转运站");
  await expect(p.locator("[data-phase=now]")).toHaveCount(0);
  await expect(events).toHaveCount(2);
  await expect(events.locator(".eventBreak, .eventProgress")).toHaveCount(0);
  await expect(events.locator(".eventTimes b, .eventTimes small")).toHaveCount(
    0,
  );
  await context.setOffline(true);
  await expect(p.locator(".rotationSource")).toContainText("当前离线");
  await context.setOffline(false);
  expect(calls).toBe(2);
  await p.clock.fastForward(hour + 1000);
  await expect(p.locator(".rotationSource")).toContainText("缓存有效");
  expect(calls).toBe(3);
  await expect(p.locator(".rotationSource")).not.toContainText(
    /Spla3|Splatoon3\.ink|备用来源/,
  );
  expect(
    await p.evaluate(
      () =>
        JSON.parse(localStorage.getItem("matchstamp:schedules:v1")).snapshot
          .provider,
    ),
  ).toBe("spla3");
  await p.evaluate(() => localStorage.removeItem("matchstamp:schedules:v1"));
  await p.reload(navigation);
  await open();
  await expect(p.locator(".rotationSource")).toContainText("请求过于频繁");
  await expect(p.locator(".rotationBlank")).toContainText("没有可用的排班缓存");
  await p.reload(navigation);
  await open();
  await p.clock.fastForward(hour + 1000);
  await expect(p.locator(".rotationSource")).toContainText("请求过于频繁");
  expect(calls).toBe(4);
  expect(direct).toBe(1);
  expect(errors).toEqual([]);
  await context.close();
  return file;
}

async function checkShiftVariants(page, file, load) {
  const extra = JSON.parse(file.toString());
  const regular = extra.snapshot.slots.find((s) => s.group === "coop");
  extra.snapshot.slots.push(
    {
      ...regular,
      rule: "eggstra_work",
      group: "eggstra_work",
      stages: ["生筋子系统交流道遗址"],
      weapons: [
        "斯普拉蓄力狙击枪",
        "R-PEN/5H",
        "灭熄FF",
        "专业模型枪MG",
        "邦普V",
      ],
      boss: undefined,
      start: edge + 108 * hour,
      end: edge + 148 * hour,
    },
    {
      ...regular,
      stages: [],
      weapons: ["新武器", ...regular.weapons.slice(1)],
      boss: undefined,
      start: edge + 148 * hour,
      end: edge + 188 * hour,
    },
  );
  const big = extra.snapshot.slots.find((s) => s.group === "big_run");
  big.stages = ["各地同时发生"];
  big.boss = "随机";
  await load(Buffer.from(JSON.stringify(extra)));
  await button(page, "打工").click();
  const team = region(page, "团队打工竞赛");
  const run = region(page, "大型跑");
  const unknown = region(page, "平时的打工").last();
  await expect(team.locator(".rotationWeapons img")).toHaveCount(5);
  await expect(team.locator(".rotationKing")).toHaveCount(0);
  await expect(run.locator(".rotationUnknown")).toHaveText("各地同时发生");
  await expect(run.locator(".rotationMap")).toHaveCount(0);
  await expect(run.locator(".rotationKing strong")).toHaveText("随机");
  await expect(run.locator(".rotationKing img")).toHaveCount(0);
  await expect(unknown.locator(".rotationUnknown")).toHaveText("场地尚未公布");
  await expect(unknown.locator(".rotationKing strong")).toHaveText("尚未公布");
  await expect(unknown.locator(".rotationKing img")).toHaveCount(0);
  await expect(unknown.locator(".rotationWeapons li").first()).toHaveText(
    "新武器",
  );
  await expect(
    unknown.locator(".rotationWeapons li").first().locator("img"),
  ).toHaveCount(0);
  for (const width of [320, 390, 768, 1100, 1320]) {
    await page.setViewportSize({ width, height: 864 });
    await layout(page);
  }
  await button(team, "场地数据 · 生筋子系统交流道遗址").click();
  await expect(page.getByRole("dialog", { name: "场地数据" })).toContainText(
    "团队打工竞赛",
  );
  await page.keyboard.press("Escape");
  await button(page, "对战").click();
  await load(file);
}

async function checkEventSwitch(page, file, load) {
  const plan = JSON.parse(file.toString());
  const { slots } = plan.snapshot;
  const event = slots.find((s) => s.group === "event");
  const minute = 60_000;
  plan.snapshot.slots = [
    ...slots.filter((s) => s.group !== "event"),
    { ...event, start: edge, end: edge + 6 * minute },
    { ...event, start: edge + 9 * minute, end: edge + 12 * minute },
  ];
  await page.clock.pauseAt(edge + 5 * minute);
  await load(Buffer.from(JSON.stringify(plan)));
  const mode = page.getByLabel("日程模式");
  await mode.selectOption("event");
  const card = region(page, "活动比赛");
  const times = card.locator(".eventTimes li");
  const stageButton = card.locator(".rotationMap").first();
  await expect(card).toHaveCount(1);
  await expect(times).toHaveCount(2);
  await expect(times.first()).toHaveAttribute("aria-current", "time");
  await expect(times.first()).toContainText("剩余 1 分钟");
  await stageButton.focus();
  await page.clock.fastForward(minute);
  await expect(times.first()).toContainText("已结束");
  await expect(stageButton).toBeFocused();
  await expect(card.locator(".eventBreak")).toContainText("距下一场 3 分钟");
  await page.clock.fastForward(2 * minute);
  await expect(card.locator(".eventBreak")).toContainText("距下一场 1 分钟");
  await page.clock.fastForward(minute);
  await expect(card.locator(".eventBreak")).toHaveCount(0);
  await expect(times.last()).toHaveAttribute("aria-current", "time");
  await expect(times.last()).toContainText("剩余 3 分钟");
  await expect(card.getByText("下一场", { exact: true })).toHaveCount(0);
  await expect(stageButton).toBeFocused();
  await page.clock.fastForward(3 * minute);
  await expect(card).toHaveCount(0);
  await expect(page.locator(".rotationMissing")).toContainText("尚未公布");
  await mode.selectOption("all");
  await load(file);
}

async function checkOffline(browser, file) {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    timezoneId: "America/New_York",
  });
  const external = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) external.push(r.url());
  });
  await page.clock.install({ time: edge });
  await page.goto(pathToFileURL(resolve("dist/index.html")).href);
  await button(page, "日程").click();
  await expect(page.locator(".rotationBlank")).toContainText(
    "没有可用的排班缓存",
  );
  await expect(page.locator(".rotationSource")).toContainText("此入口不联网");
  await expect(page.locator(".rotationZone:visible")).toHaveText("UTC-5");
  const input = page.getByLabel("排班文件", { exact: true });
  const load = (buffer) =>
    input.setInputFiles({
      name: "schedule.json",
      mimeType: "application/json",
      buffer,
    });
  await load(file);
  const periods = page.locator(".rotationTimeline > li");
  await expect(periods.first()).toContainText("12/31 10:00");
  await expect(region(periods.first(), "蛮颓比赛（挑战）")).toBeVisible();
  await expect(periods.nth(1)).toContainText("12/31 11:00");
  await expect(region(periods.nth(1), "一般比赛")).toBeVisible();
  const photo = region(periods.nth(1), "一般比赛")
    .locator(".rotationMap")
    .first();
  await photo.click();
  await expect(page.getByRole("dialog", { name: "场地数据" })).toContainText(
    "龙宫转运站",
  );
  await checkFonts(page, true);
  await page.keyboard.press("Escape");
  await checkEventSwitch(page, file, load);
  await checkShiftVariants(page, file, load);
  await button(page, "切换游戏").click();
  await page.getByLabel("游戏主题", { exact: true }).uncheck();
  await page.keyboard.press("Escape");
  await photo.click();
  await checkFonts(page, false);
  await page.keyboard.press("Escape");
  await button(page, "打工").click();
  await checkFonts(page, false, true);
  await layout(page);
  await button(page, "对战").click();
  await load(Buffer.from("{}"));
  await expect(page.locator(".rotationSource")).toContainText("无法读取");
  await page.reload();
  await button(page, "日程").click();
  await expect(region(page, "一般比赛").first()).toContainText("龙宫转运站");
  await page.clock.fastForward(hour);
  await expect(page.locator(".rotationSource")).toContainText("已过期");
  await expect(page.locator(".rotations")).not.toContainText("进行中");
  const dst = JSON.parse(file.toString());
  const slot = dst.snapshot.slots.find((s) => s.group === "regular");
  dst.snapshot.slots = [slot];
  slot.start = Date.parse("2027-11-07T05:00:00Z");
  slot.end = Date.parse("2027-11-07T07:00:00Z");
  await load(Buffer.from(JSON.stringify(dst)));
  await expect(page.locator(".rotationWhen").first()).toContainText(
    "01:00 UTC-4 – 02:00 UTC-5",
  );
  expect(external).toEqual([]);
  await page.close();
}

if (import.meta.main) {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL ?? "msedge",
  });
  try {
    await checkOffline(browser, await checkWebRotations(browser));
    console.log(
      "日程通过，已验证时区、切换、场地直达对局、异常回退与离线文件。",
    );
  } finally {
    await browser.close();
  }
}

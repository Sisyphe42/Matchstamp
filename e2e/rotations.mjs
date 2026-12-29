import { chromium, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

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
            { bankaraMode: "OPEN", ...match("LOFT") },
            {
              bankaraMode: "CHALLENGE",
              ...match("AREA", "Inkblot Art Academy"),
            },
          ],
        },
      ],
    },
    xSchedules: { nodes: [{ ...time(-1), xMatchSetting: match("GOAL") }] },
    eventSchedules: {
      nodes: [
        {
          timePeriods: [time(3), time(7)],
          leagueMatchSetting: {
            ...match("CLAM"),
            leagueMatchEvent: { leagueMatchEventId: "PairCup" },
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
const layout = async (p) =>
  expect(
    await p
      .locator(".rotations")
      .evaluate((el) =>
        [el, ...el.querySelectorAll("section,button")]
          .filter((x) => x.scrollWidth > x.clientWidth + 1)
          .map((x) => x.className),
      ),
  ).toEqual([]);

export async function checkWebRotations(browser, hosted) {
  const site = hosted || ["https:", "", "matchstamp.test", ""].join("/");
  const context = await browser.newContext({
    timezoneId: "Asia/Singapore",
    reducedMotion: "reduce",
    viewport: { width: 1330, height: 840 },
  });
  const errors = [];
  let calls = 0;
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
    if (
      url.protocol !== "https:" ||
      url.host !== "splatoon3.ink" ||
      url.pathname !== "/data/schedules.json" ||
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
    calls++;
    const cors = { "Access-Control-Allow-Origin": "*" };
    if (calls === 2)
      return route.fulfill({ json: { data: {} }, headers: cors });
    if (calls === 4)
      return route.fulfill({
        status: 429,
        headers: {
          ...cors,
          "Retry-After": "7200",
          "Access-Control-Expose-Headers": "Retry-After",
        },
      });
    return route.fulfill({ json: response, headers: cors });
  });
  const p = await context.newPage();
  p.setDefaultTimeout(9000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.install({ time: edge - 120000 });
  await p.goto(site, { timeout: 60000 });
  await p.clock.pauseAt(edge - 30000);
  const open = () => button(p, "轮换").click();
  expect(calls).toBe(0);
  await open();
  const regular = region(p, "一般比赛");
  await expect(regular).toContainText("醋饭海洋世界");
  await expect(regular).toContainText("2026-12-31 22:00 – 2027-01-01 00:00");
  await expect(region(p, "蛮颓比赛（挑战）")).toContainText("真格区域");
  await expect(region(p, "蛮颓比赛（开放）")).toContainText("真格塔楼");
  await expect(region(p, "X 比赛")).toContainText("真格鱼虎对战");
  await expect(region(p, "祭典比赛（挑战）")).toContainText("占地对战");
  await expect(region(p, "祭典比赛（开放）")).toContainText("占地对战");
  await expect(region(p, "三色夺宝比赛")).toContainText("三色夺宝对战");
  await expect(region(p, "活动比赛")).toContainText("最强搭档争夺战");
  await expect(region(p, "活动比赛").locator(".rotationSlot")).toHaveCount(2);
  await p.getByLabel("轮换模式").selectOption("event");
  await expect(p.locator(".rotationGroup")).toHaveCount(1);
  await expect(region(p, "活动比赛")).toContainText("当前没有排期");
  await p.getByLabel("轮换模式").selectOption("all");
  await button(regular, "全部 3 轮").click();
  await expect(regular.locator(".rotationSlot")).toHaveCount(3);
  await layout(p);
  await region(p, "蛮颓比赛（挑战）").locator(".rotationSlot").first().click();
  const history = p.getByRole("dialog", { name: "演示档案历史" });
  await expect(history.locator(".rotationRecord").first()).toBeVisible();
  await button(history, "同场地 · 海女美术大学").click();
  await button(history, "同规则 · 真格区域").click();
  await history.locator(".rotationRecord").first().click();
  await expect(p.getByRole("dialog", { name: "对局详情" })).toBeVisible();
  await p.keyboard.press("Escape");
  await p.clock.fastForward(30000);
  await expect(regular.locator("[data-phase=now]")).toContainText("龙宫转运站");
  await expect(regular).not.toContainText("醋饭海洋世界");
  expect(calls).toBe(1);

  await button(p, "打工").click();
  await button(p, "切换到浅色模式").click();
  const shifts = region(p, "平时的打工");
  await expect(shifts).toContainText("随机 ×1");
  await expect(shifts).toContainText("随机 ×4");
  await expect(shifts).toContainText("头目联合");
  await expect(shifts).toContainText("巨颚");
  await expect(region(p, "大型跑")).toContainText("熊先生印章武器");
  await expect(
    region(p, "大型跑").locator(".randomWeaponMark.gold"),
  ).toHaveCount(4);
  await expect(region(p, "团队打工竞赛")).toContainText("当前没有排期");
  await layout(p);
  await p.setViewportSize({ width: 390, height: 844 });
  await layout(p);
  await p.setViewportSize({ width: 1280, height: 820 });
  await shifts.locator(".rotationSlot").first().click();
  await expect(button(history, "同班次")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(history, "同规则 · 平时的打工").click();
  await history.locator(".rotationRecord").first().click();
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
  await expect(p.locator(".profile")).toContainText("72 条记录");

  await button(p, "退出演示").first().click();
  await open();
  await regular.locator(".rotationSlot").first().click();
  await expect(p.getByRole("dialog", { name: "个人历史" })).toContainText(
    "没有符合条件的记录",
  );
  await p.keyboard.press("Escape");
  await expect(p.locator(".profile")).toContainText("0 条记录");
  await p.reload({ timeout: 60000 });
  await open();
  await expect(regular).toBeVisible();
  expect(calls).toBe(1);
  await p.clock.fastForward(hour);
  await expect(p.locator(".rotationSource")).toContainText("格式异常");
  await expect(p.locator(".rotationSource")).toContainText("已过期");
  await expect(regular).toContainText("龙宫转运站");
  await expect(p.locator("[data-phase=now]")).toHaveCount(0);
  await context.setOffline(true);
  await expect(p.locator(".rotationSource")).toContainText("当前离线");
  await context.setOffline(false);
  expect(calls).toBe(2);
  await p.clock.fastForward(hour + 1000);
  await expect(p.locator(".rotationSource")).toContainText("缓存有效");
  expect(calls).toBe(3);
  await p.evaluate(() => localStorage.removeItem("matchstamp:schedules:v1"));
  await p.reload({ timeout: 60000 });
  await open();
  await expect(p.locator(".rotationSource")).toContainText("来源限流");
  await expect(p.locator(".rotationBlank")).toContainText("没有可用的排班缓存");
  await p.reload({ timeout: 60000 });
  await open();
  await p.clock.fastForward(hour + 1000);
  await expect(p.locator(".rotationSource")).toContainText("来源限流");
  expect(calls).toBe(4);
  expect(errors).toEqual([]);
  await context.close();
  return file;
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
  await button(page, "轮换").click();
  await expect(page.locator(".rotationBlank")).toContainText(
    "没有可用的排班缓存",
  );
  await expect(page.locator(".rotationSource")).toContainText("此入口不联网");
  const input = page.getByLabel("排班文件", { exact: true });
  const load = (buffer) =>
    input.setInputFiles({
      name: "schedule.json",
      mimeType: "application/json",
      buffer,
    });
  await load(file);
  await expect(region(page, "一般比赛")).toContainText("12/31 11:00");
  await load(Buffer.from("{}"));
  await expect(page.locator(".rotationSource")).toContainText("无法读取");
  await page.reload();
  await button(page, "轮换").click();
  await expect(region(page, "一般比赛")).toContainText("龙宫转运站");
  await page.clock.fastForward(hour);
  await expect(page.locator(".rotationSource")).toContainText("已过期");
  await expect(page.locator(".rotations")).not.toContainText("进行中");
  const dst = JSON.parse(file.toString());
  const slot = dst.snapshot.slots.find((s) => s.group === "regular");
  dst.snapshot.slots = [slot];
  slot.start = Date.parse("2027-11-07T05:00:00Z");
  slot.end = Date.parse("2027-11-07T07:00:00Z");
  await load(Buffer.from(JSON.stringify(dst)));
  await expect(region(page, "一般比赛")).toContainText(
    "01:00 GMT-4 – 02:00 GMT-5",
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
    console.log("轮换通过，已验证时区、切换、个人历史、异常回退与离线文件。");
  } finally {
    await browser.close();
  }
}

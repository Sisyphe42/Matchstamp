import test from "node:test";
import assert from "node:assert/strict";
import { groups, parseSchedule, phase, rules } from "../src/rotations/schedule";
import {
  cacheKey,
  createScheduleCache,
  fresh,
  hour,
  readResponse,
  readSnapshot,
  ReadFailure,
  retryAfter,
} from "../src/rotations/cache";
import { supplyMode } from "../src/coopRotation";

const start = Date.parse("2026-12-31T15:00:00Z");
const time = (offset = 0) => ({
  startTime: new Date(start + offset * hour).toISOString(),
  endTime: new Date(start + (offset + 2) * hour).toISOString(),
});
const name = (name: string) => ({ name });
const match = (rule: string) => ({
  vsRule: { rule },
  vsStages: [name("Wahoo World"), name("Scorch Gorge")],
});
const shift = (weapons: object[]) => ({
  ...time(),
  setting: {
    coopStage: name("Spawning Grounds"),
    weapons,
    boss: name("Triumvirate"),
  },
});
const random = name("Random");
const single = shift([
  name("Ballpoint Splatling"),
  name("Splat Roller"),
  name("Splat Charger"),
  random,
]);
const sample = {
  currentPlayer: { userIcon: { url: "ignored" } },
  regularSchedules: {
    nodes: [
      { ...time(2), regularMatchSetting: match("TURF_WAR") },
      { ...time(), regularMatchSetting: match("TURF_WAR") },
    ],
  },
  bankaraSchedules: {
    nodes: [
      {
        ...time(),
        bankaraMatchSettings: [
          { bankaraMode: "OPEN", ...match("AREA") },
          { bankaraMode: "CHALLENGE", ...match("LOFT") },
        ],
      },
    ],
  },
  xSchedules: { nodes: [{ ...time(), xMatchSetting: match("GOAL") }] },
  eventSchedules: {
    nodes: [
      {
        leagueMatchSetting: {
          ...match("CLAM"),
          leagueMatchEvent: { leagueMatchEventId: "PairCup" },
        },
        timePeriods: [time(12), time(6)],
      },
    ],
  },
  festSchedules: {
    nodes: [
      { ...time(), festMatchSettings: null },
      {
        ...time(10),
        festMatchSettings: [
          { festMode: "REGULAR", ...match("TURF_WAR") },
          { festMode: "CHALLENGE", ...match("TURF_WAR") },
        ],
      },
    ],
  },
  currentFest: {
    midtermTime: time(11).startTime,
    endTime: time(12).endTime,
    tricolorStages: [name("MakoMart"), name("Lemuria Hub")],
  },
  coopGroupingSchedule: {
    regularSchedules: {
      nodes: [single, { ...shift(Array(4).fill(random)), ...time(2) }],
    },
    bigRunSchedules: {
      nodes: [
        shift(
          Array(4).fill({ ...random, __splatoon3ink_id: "747937841598fff7" }),
        ),
      ],
    },
    teamContestSchedules: {
      nodes: [
        {
          ...shift(Array(4).fill(name("Splat Roller"))),
          setting: { ...single.setting, boss: null },
          __splatoon3ink_king_salmonid_guess: "Horrorboros",
        },
      ],
    },
  },
};
const snapshot = (updated = start) => ({
  ...parseSchedule({ data: sample }),
  updated,
});
function storage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => map.set(key, value),
  };
}
test("解析比赛分组、非连续活动、祭典与三色夺宝，丢弃无关数据", () => {
  const s = snapshot();
  assert.deepEqual(new Set(s.known), new Set(Object.keys(groups)));
  assert.deepEqual(new Set(s.slots.map((x) => x.group)), new Set(s.known));
  assert.ok(!JSON.stringify(s).includes("ignored"));
  assert.equal(s.slots.find((x) => x.group === "bankara_open")?.rule, "area");
  assert.equal(
    s.slots.find((x) => x.group === "bankara_challenge")?.rule,
    "yagura",
  );
  assert.equal(s.slots.find((x) => x.group === "xmatch")?.rule, "hoko");
  assert.deepEqual(s.slots[0].stages, ["醋饭海洋世界", "温泉花大峡谷"]);
  assert.deepEqual(s.slots.find((x) => x.group === "tricolor")?.stages, [
    "座头购物中心",
    "龙宫转运站",
  ]);
  const events = s.slots.filter((x) => x.group === "event");
  assert.deepEqual(
    events.map((e) => e.start),
    [start + 6 * hour, start + 12 * hour],
  );
  assert.ok(
    events.every(
      (e) =>
        e.kind === "battle" &&
        e.event === "最强搭档争夺战" &&
        rules[e.rule] === "真格蛤蜊",
    ),
  );
  assert.ok(!events.some((e) => phase(e, start + 8 * hour) === "now"));
  const alternate = parseSchedule({
    data: {
      currentFest: {
        ...sample.currentFest,
        tricolorStages: [],
        tricolorStage: name("MakoMart"),
      },
    },
  });
  assert.deepEqual(alternate.slots[0].stages, ["座头购物中心"]);
});

test("打工沿用问号识别，只展示已公布的头目", () => {
  const shifts = snapshot().slots.filter((s) => s.kind === "coop");
  assert.deepEqual(
    shifts.map((s) => supplyMode(s.weapons)),
    ["random1", "grizzco", "random1", "random4"],
  );
  assert.deepEqual(shifts[0].weapons, [
    "圆珠笔",
    "斯普拉滚筒",
    "斯普拉蓄力狙击枪",
    "随机武器",
  ]);
  assert.deepEqual(shifts[0].stages, ["鲑坝"]);
  assert.deepEqual(
    shifts.map((s) => s.boss),
    ["头目联合", "头目联合", undefined, "头目联合"],
  );
  for (const __splatoon3ink_id of ["6e17fbe20efecca9", "747937841598fff7"]) {
    const s = shift(Array(4).fill({ ...random, __splatoon3ink_id }));
    const [slot] = parseSchedule({
      data: { coopGroupingSchedule: { regularSchedules: { nodes: [s] } } },
    }).slots;
    assert.ok(slot.kind === "coop" && supplyMode(slot.weapons) === "grizzco");
  }
});
test("本地跨日与 UTC 偏移均以同一瞬间切换，包含起点不含终点", () => {
  const s = parseSchedule({
    data: {
      regularSchedules: {
        nodes: [
          {
            startTime: "2026-12-31T23:00:00+08:00",
            endTime: "2027-01-01T01:00:00+08:00",
            regularMatchSetting: match("TURF_WAR"),
          },
        ],
      },
      festSchedules: { nodes: [] },
    },
  });
  assert.ok(!s.known.includes("event") && s.known.includes("splatfest_open"));
  assert.deepEqual(
    [start - 1, start, start + 2 * hour - 1, start + 2 * hour].map((t) =>
      phase(s.slots[0], t),
    ),
    ["next", "now", "now", "past"],
  );
  const regular = snapshot().slots.filter((x) => x.group === "regular");
  assert.deepEqual(
    regular.map((x) => phase(x, start + 2 * hour)),
    ["past", "now"],
  );
});
test("异常响应、错误日期、损坏的缓存不能作为排班", async () => {
  for (const data of [
    {},
    { regularSchedules: { nodes: [] } },
    { ...sample, festSchedules: {} },
    {
      ...sample,
      regularSchedules: { nodes: [{ ...time(), regularMatchSetting: {} }] },
    },
    { ...sample, eventSchedules: { nodes: [{ timePeriods: [] }] } },
    {
      ...sample,
      coopGroupingSchedule: { regularSchedules: { nodes: [shift([random])] } },
    },
    ...["2026-02-30T12:00:00Z", "2026-12-31T15:00:00", time().endTime].map(
      (startTime) => ({
        ...sample,
        regularSchedules: {
          nodes: [
            { ...time(), startTime, regularMatchSetting: match("TURF_WAR") },
          ],
        },
      }),
    ),
  ])
    await assert.rejects(readResponse(Response.json({ data })), ReadFailure);
  assert.throws(() => parseSchedule({ data: sample, errors: [{}] }));
  await assert.rejects(readResponse(new Response("invalid")), ReadFailure);
  await assert.rejects(
    readResponse(Response.json("a".repeat(1024 * 1024))),
    ReadFailure,
  );
  assert.throws(() => readSnapshot({ ...snapshot(), slots: [{}] }, start));
  assert.throws(() => readSnapshot(snapshot(start + hour), start));
});
test("请求合并、跨窗口复用和整小时失效，坏响应不会替换旧排班", async () => {
  const disk = storage();
  let now = start,
    calls = 0;
  const load = async () => {
    calls++;
    return snapshot(now);
  };
  const cache = createScheduleCache(load, disk, () => now);
  await Promise.all([cache.refresh(), cache.refresh()]);
  now += hour - 1;
  const second = createScheduleCache(load, disk, () => now);
  const hit = await second.refresh();
  assert.equal(calls, 1);
  assert.ok(fresh(hit.snapshot!, now));
  now++;
  assert.ok(!fresh(hit.snapshot!, now));
  const truncated = createScheduleCache(
    async () => ({
      ...snapshot(now),
      slots: snapshot(now).slots.filter((x) => x.group !== "xmatch"),
    }),
    disk,
    () => now,
  );
  const bad = await truncated.refresh();
  assert.equal(bad.error, "invalid");
  assert.equal(bad.snapshot?.updated, start);
  assert.deepEqual((await cache.refresh()).snapshot, bad.snapshot);
  now += hour;
  assert.equal((await second.refresh()).snapshot?.updated, now);
  assert.equal(calls, 2);
  assert.ok(disk.getItem(cacheKey));
});
test("网络中断、超时、限流分别退避，恢复后重置失败计数", async () => {
  const disk = storage();
  let now = start,
    calls = 0;
  const cache = createScheduleCache(
    async () => {
      calls++;
      if (calls === 1) throw new TypeError();
      if (calls === 2) throw new DOMException("", "TimeoutError");
      if (calls === 3) throw new ReadFailure("limit", now + 2 * hour);
      return snapshot(now);
    },
    disk,
    () => now,
  );
  for (const [error, delay] of [
    ["network", 60000],
    ["timeout", 120000],
    ["limit", 2 * hour],
  ] as const) {
    const state = await cache.refresh();
    assert.equal(state.error, error);
    assert.equal(state.retry, now + delay);
    assert.equal(state.snapshot, undefined);
    now += delay - 1;
    assert.equal((await cache.refresh()).error, error);
    now++;
  }
  assert.equal((await cache.refresh()).failures, 0);
  assert.equal(calls, 4);
  assert.equal(retryAfter("7200", start), start + 2 * hour);
  assert.equal(
    retryAfter(new Date(start + hour).toUTCString(), start),
    start + hour,
  );
});
test("存储禁用时仍可复用内存，来源失效后保留最近一次更新时间", async () => {
  let now = start;
  const cache = createScheduleCache(
    async () => {
      if (now > start) throw Error();
      return snapshot();
    },
    {
      getItem: () => "{",
      setItem: () => {
        throw Error();
      },
    },
    () => now,
  );
  await cache.refresh();
  assert.equal(cache.persistent(), false);
  now += hour;
  const failed = await cache.refresh();
  assert.equal(failed.snapshot?.updated, start);
  assert.equal(failed.error, "network");
  assert.equal(fresh(failed.snapshot!, now), false);
});

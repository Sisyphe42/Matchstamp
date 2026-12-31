import "../src/bootstrapCore";
import { once } from "node:events";
import { createServer } from "node:http";
import { createScheduleReader } from "../plugins/splatoon3/rotations/reader";
import { communityServer } from "../plugins/splatoon3/server/proxy";
import {
  history,
  sameShift,
  stageStats,
} from "../plugins/splatoon3/rotations/history";
import { utcOffset } from "../plugins/splatoon3/rotations/time";
import { modes, timeline } from "../plugins/splatoon3/rotations/timeline";
import { battleStageName } from "../plugins/splatoon3/model/stageNames";
import { blank } from "../src/core";
import { filterRows } from "../plugins/splatoon3/model/workspaceCore";
import { dimValue, measure, scoped } from "../plugins/splatoon3/model/metrics";
import { analyze } from "../src/runtime/records";
import type { CoopShift } from "../src/model";
import test from "node:test";
import assert from "node:assert/strict";
import { groups, parseSchedule, phase, rules } from "../plugins/splatoon3/rotations/schedule";
import {
  cacheKey,
  createScheduleCache,
  fresh,
  hour,
  readResponse,
  readSnapshot,
  ReadFailure,
  retryAfter,
} from "../plugins/splatoon3/rotations/cache";
import { supplyMode } from "../plugins/splatoon3/model/coopRotation";

const start = Date.parse("2026-12-31T15:00:00Z");
test("日程时区只显示当地 UTC 偏移，保留半小时和四分之一小时", () => {
  const prior = process.env.TZ;
  try {
    for (const [zone, label] of [
      ["Asia/Singapore", "UTC+8"],
      ["Asia/Kathmandu", "UTC+5:45"],
      ["Asia/Kolkata", "UTC+5:30"],
      ["America/St_Johns", "UTC-3:30"],
      ["Etc/UTC", "UTC+0"],
    ]) {
      process.env.TZ = zone;
      assert.equal(utcOffset(start), label);
    }
  } finally {
    if (prior == null) delete process.env.TZ;
    else process.env.TZ = prior;
  }
});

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

test("只查个人历史，同班次排除私人、错场、错时间及冲突编号", () => {
  const p = blank("空档案");
  const slot = snapshot().slots.find((s) => s.group === "coop")!;
  assert.ok(slot.kind === "coop");
  assert.deepEqual(history(p, slot, "shift"), []);
  const c: CoopShift = {
    id: "one",
    source: "test",
    stage: "Spawning Grounds",
    time: slot.start,
    rule: "regular",
  };
  const exact = { ...c, shiftStart: slot.start, shiftEnd: slot.end };
  assert.ok(sameShift(slot, c));
  assert.ok(sameShift(slot, { ...exact, time: undefined, stage: "未知场地" }));
  for (const mismatch of [
    { private: true },
    { stage: "新卷堡" },
    { time: slot.end },
    { time: slot.start - 1 },
    { shiftStart: slot.start - 1 },
    { shiftEnd: slot.end + 1 },
    { rule: "big_run" as const },
  ])
    assert.ok(!sameShift(slot, { ...exact, ...mismatch }));
  p.coops = [
    c,
    { ...c, id: "two", time: slot.end },
    { ...c, id: "private", private: true },
  ];
  const base = {
    source: "test",
    mode: "area",
    lobby: "bankara_open",
    stage: "Wahoo World",
    weapon: "",
    version: "",
    result: "win" as const,
  };
  p.battles = [
    { ...base, id: "vs" },
    { ...base, id: "other", mode: "nawabari", stage: "竹蛏疏洪道" },
  ];
  const vs = snapshot().slots.find((s) => s.group === "regular")!;
  const before = structuredClone(p);
  assert.deepEqual(history(p, slot, "shift"), [c]);
  assert.deepEqual(
    history(p, slot, 0).map((x) => x.id),
    ["two", "one"],
  );
  assert.deepEqual(history(p, vs, 0), [p.battles[0]]);
  assert.deepEqual(history(p, vs, "rule"), [p.battles[1]]);
  assert.deepEqual(p, before);
});

test("同一活动只列一次，按实际场次排序，切场时保留全部时段", () => {
  const event = sample.eventSchedules.nodes[0];
  const s = readSnapshot(
    {
      updated: start,
      ...parseSchedule({
        data: {
          eventSchedules: {
            nodes: [
              { ...event, timePeriods: [time(8), time(), time(4), time(4)] },
              { ...event, timePeriods: [time(2), time(6)] },
            ],
          },
        },
      }),
    },
    start,
  );
  const view = (offset: number, stale = false) =>
    timeline(s, ["event"], start + offset * hour, stale);
  assert.equal(view(0).periods.length, 2);
  assert.deepEqual(
    view(0).periods.map((p) =>
      p.sessions?.map((s) => (s.start - start) / hour),
    ),
    [
      [0, 4, 8],
      [2, 6],
    ],
  );
  const between = view(2).periods;
  assert.equal(between[0].start, start + 2 * hour);
  assert.equal(between[1].start, start + 4 * hour);
  assert.equal(between[1].end, start + 6 * hour);
  assert.equal(between[1].sessions?.length, 3);
  assert.equal(phase(between[1], start + 3 * hour), "next");
  assert.equal(phase(between[1], start + 4 * hour), "now");
  assert.equal(view(8).periods.length, 1);
  assert.equal(view(10).periods.length, 0);
  assert.deepEqual(view(10).empty.get("unpublished"), ["event"]);
  assert.equal(view(10, true).periods.length, 2);
  for (const eventGroup of [-1, 0.5, "0", 100]) {
    assert.throws(() =>
      readSnapshot(
        {
          ...s,
          slots: [{ ...s.slots[0], eventGroup }],
        },
        start,
      ),
    );
  }
});

test("旧排班按活动名、规则和场地合并，不混入同时段其他比赛", () => {
  const s = snapshot();
  for (const slot of s.slots) {
    if (slot.kind === "battle") delete slot.eventGroup;
  }
  const slot = s.slots.find((s) => s.group === "event")!;
  assert.ok(slot.kind === "battle");
  s.slots.push(
    { ...slot, event: "不同的活动" },
    { ...slot, rule: "area" },
    { ...slot, stages: ["海女美术大学"] },
    { ...slot, group: "regular", event: undefined },
  );
  const { periods } = timeline(
    readSnapshot(s, start),
    ["regular", "event"],
    start,
    false,
  );
  const rows = periods.filter((p) => p.start === slot.start);
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.map((r) => r.sessions?.length ?? 0),
    [0, 2, 1, 1, 1],
  );
});

test("时间轴合并同一时段的常规比赛，保留活动空档与蛮颓分组", () => {
  const s = snapshot();
  s.slots.reverse();
  const before = structuredClone(s);
  const { periods } = timeline(s, modes("battle", "all"), start, false);
  assert.deepEqual(
    periods.map((p) => (p.start - start) / hour),
    [0, 2, 6, 10, 11],
  );
  assert.deepEqual(
    periods[0].slots.map((x) => x.group),
    ["regular", "bankara_challenge", "bankara_open", "xmatch"],
  );
  assert.deepEqual(
    timeline(s, modes("battle", "festival"), start, false).periods.map(
      (p) => p.slots.length,
    ),
    [2, 1],
  );
  assert.deepEqual(
    timeline(s, modes("battle", "bankara"), start, false).periods[0].slots.map(
      (x) => x.rule,
    ),
    ["yagura", "area"],
  );
  assert.deepEqual(
    timeline(s, modes("coop", "all"), start, false).periods.map(
      (p) => p.slots.length,
    ),
    [3, 1],
  );
  assert.deepEqual(before, s);
  const b = s.slots.find((x) => x.group === "bankara_open")!;
  b.end -= hour;
  const split = timeline(s, modes("battle", "bankara"), start, false);
  assert.deepEqual(
    split.periods.map((p) => p.end),
    [start + hour, start + 2 * hour],
  );
  const switched = timeline(s, modes("battle", "bankara"), start + hour, false);
  assert.deepEqual(
    switched.periods.map((p) => p.end),
    [start + 2 * hour],
  );
  assert.deepEqual(switched.empty.get("unpublished"), ["bankara_open"]);
  assert.equal(
    timeline(s, modes("battle", "bankara"), start + hour, true).periods.length,
    2,
  );
});

test("时间轴区分空排期、尚未公布、已公告祭典和过期缓存", () => {
  const s = parseSchedule({
    data: {
      regularSchedules: sample.regularSchedules,
      eventSchedules: { nodes: [] },
      currentFest: time(12),
    },
  });
  const view = modes("battle", "all");
  const { empty } = timeline(s, view, start, false);
  assert.deepEqual(empty.get("none"), ["event"]);
  assert.deepEqual(empty.get("unpublished"), [
    "bankara_challenge",
    "bankara_open",
    "xmatch",
  ]);
  assert.deepEqual(empty.get("festival"), modes("battle", "festival"));
  assert.deepEqual(timeline(s, ["event"], start, true).empty.get("cached"), [
    "event",
  ]);
});

test("场地胜率只取这张图各规则的有效非私人对战，原始同场地历史仍可查", () => {
  const p = blank("空档案");
  const slot = snapshot().slots.find((s) => s.group === "regular")!;
  const base = {
    source: "test",
    mode: "area",
    lobby: "bankara_open",
    stage: "Wahoo World",
    weapon: "",
    version: "",
    result: "win" as const,
  };
  p.battles = [
    { ...base, id: "win", time: 1 },
    {
      ...base,
      id: "loss",
      result: "lose",
      stage: "",
      extra: { 地图键: "sumeshi" },
      time: 2,
    },
    {
      ...base,
      id: "other-lobby",
      mode: "hoko",
      result: "lose",
      lobby: "xmatch",
    },
    { ...base, id: "turf", mode: "nawabari", lobby: "regular" },
    { ...base, id: "unknown", result: "other", stage: "", stageKey: "sumeshi" },
    { ...base, id: "issue", issue: "待确认" },
    { ...base, id: "private", lobby: "private" },
    { ...base, id: "tri", mode: "tricolor" },
    { ...base, id: "other-stage", mode: "yagura", stage: "Scorch Gorge" },
  ];
  const before = structuredClone(p);
  const stats = stageStats(p, slot, 0);
  assert.deepEqual(
    stats.map((s) => [s.rule, s.count, s.rows.length]),
    [
      ["area", 1, 2],
      ["yagura", 0, 0],
      ["hoko", 0, 1],
      ["asari", 0, 0],
      ["nawabari", 1, 1],
    ],
  );
  assert.deepEqual(
    stats[0].rows.map((b) => b.id),
    ["loss", "win"],
  );
  assert.equal(stageStats(p, slot, 1)[1].count, 1);
  const all = history(p, slot, 0);
  assert.equal(all.length, 8);
  const records = (stage: string) =>
    filterRows(
      p.battles,
      { kind: "archive", fields: { stage: [stage] } },
      new Map(),
    );
  assert.deepEqual(
    records(slot.stages[0])
      .map((b) => b.id)
      .sort(),
    all.map((b) => b.id).sort(),
  );
  assert.ok(
    records(slot.stages[0]).every((b) => battleStageName(b) === slot.stages[0]),
  );
  assert.equal(records("Wahoo World").length, 6);
  assert.deepEqual(records(""), []);
  assert.deepEqual(p, before);
});

test("活动按独立规则统计，活动历史与普通规则互相隔离，原局玩法保留", () => {
  const p = blank("活动");
  const slot = snapshot().slots.find((s) => s.group === "event")!;
  assert.ok(slot.group === "event" && slot.rule === "asari");
  const regular = { ...slot, group: "bankara_open" } as const;
  const base = {
    source: "test",
    mode: "asari",
    lobby: "bankara_open",
    stage: slot.stages[0],
    weapon: "",
    version: "",
    result: "lose" as const,
    ko: true,
  };
  const event = { ...base, lobby: "event", result: "win" as const };
  p.battles = [
    { ...base, id: "ordinary" },
    { ...event, id: "a", eventKey: "PairCup" },
    { ...event, id: "b", eventName: slot.event },
    { ...event, id: "c" },
    { ...event, id: "d", eventKey: "DeepFog" },
    { ...base, id: "e", eventName: "迷雾之战" },
    { ...event, id: "f", mode: "nawabari" },
  ];
  const before = structuredClone(p);
  assert.deepEqual(
    history(p, slot, "event").map((r) => r.id),
    ["a", "b"],
  );
  assert.deepEqual(
    history(p, slot, "rule").map((r) => r.id),
    ["a", "b", "c", "d", "e"],
  );
  assert.deepEqual(
    history(p, regular, "rule").map((r) => r.id),
    ["ordinary"],
  );
  assert.equal(history(p, slot, 0).length, 7);
  for (const s of [slot, regular]) {
    const stats = stageStats(p, s, 0);
    assert.deepEqual(
      stats.flatMap((line) => line.rows.map((r) => r.id)),
      ["ordinary"],
    );
    assert.equal(stats[3].count, 0);
  }
  assert.equal(dimValue(p.battles[1], "mode"), "event");
  assert.deepEqual(scoped(p.battles, { mode: "asari" }), [p.battles[0]]);
  assert.deepEqual(filterRows(p.battles, {}, new Map()), [p.battles[0]]);
  assert.equal(
    filterRows(
      p.battles,
      { kind: "valid", fields: { mode: ["event"] } },
      new Map(),
    ).length,
    6,
  );
  assert.equal(measure(p.battles, "ko").denominator, 1);
  const q = { kind: "battle", limit: 20, offset: 0, recent: 20 } as const;
  assert.equal(analyze(p, { ...q, mode: "asari" }).totals.count, 1);
  assert.equal(analyze(p, { ...q, mode: "活动比赛" }).totals.count, 6);
  const byMode = analyze(p, { ...q, groupBy: "mode" });
  assert.equal(byMode.groups?.items.find((x) => x.key === "event")?.count, 6);
  assert.deepEqual(p, before);
});

test("场地统计核对队列与玩法，保留祭典双队占地和旧蛮颓记录", () => {
  const p = blank("场地");
  const s = snapshot().slots.find((s) => s.group === "regular")!;
  const base = {
    source: "test",
    stage: s.stages[0],
    weapon: "",
    version: "",
    result: "win" as const,
  };
  p.battles = [
    ["bankara", "area"],
    ["bankara_challenge", "area"],
    ["xmatch", "area"],
    ["splatfest", "nawabari"],
    ["splatfest_open", "nawabari"],
    ["splatfest_challenge", "nawabari"],
    ["splatfest_open", "area"],
    ["xmatch", "nawabari"],
    ["regular", "area"],
    ["unknown", "area"],
    ["event", "area"],
    ["event", "nawabari"],
    ["private", "area"],
    ["splatfest_open", "tricolor"],
  ].map(([lobby, mode], i) => ({ ...base, id: String(i), lobby, mode }));
  assert.deepEqual(
    stageStats(p, s, 0).map((x) => x.count),
    [3, 0, 0, 0, 3],
  );
});

test("打工场地卡区分通关失败与结果缺失，按原规则聚合并排除私人打工", () => {
  const p = blank("空档案");
  const slot = snapshot().slots.find((s) => s.group === "coop")!;
  assert.ok(stageStats(p, slot, 0).every((s) => s.rows.length === 0));
  const c: CoopShift = {
    id: "a",
    source: "test",
    stage: "Spawning Grounds",
    rule: "regular",
    cleared: true,
  };
  p.coops = [
    c,
    { ...c, id: "b", cleared: false, stage: "鲑坝" },
    { ...c, id: "c", cleared: undefined },
    { ...c, id: "d", private: true },
    { ...c, id: "e", stage: "新卷堡" },
    { ...c, id: "f", rule: "eggstra_work", cleared: false },
  ];
  assert.deepEqual(
    stageStats(p, slot, 0).map((s) => [s.rule, s.count, s.rows.length]),
    [
      ["regular", 1, 2],
      ["big_run", 0, 0],
      ["eggstra_work", 0, 1],
    ],
  );
  assert.equal(history(p, slot, 0).length, 4);
});

test("离线文件保留时间、剔除无关字段并拒绝回退到旧文件", () => {
  const cache = createScheduleCache(
    async () => {
      throw Error();
    },
    storage(),
    () => start + hour,
  );
  const raw = snapshot();
  const restored = cache.restore({
    ...raw,
    extra: "removed",
    slots: raw.slots.map((s) => ({ ...s, unused: "removed" })),
  });
  assert.ok(!fresh(restored.snapshot!, start + hour));
  assert.ok(!JSON.stringify(restored).includes("removed"));
  assert.throws(() => cache.restore(snapshot(start - 1)));
  assert.throws(() => cache.restore({ ...raw, slots: [{}] }));
  assert.equal(cache.current().snapshot?.updated, start);
});

test("本机合并匿名请求，拒绝密钥，不回传上游个人字段", async (t) => {
  let requests = 0,
    shared = 0;
  const handler = communityServer(
    async (url, options) => {
      const target = new URL(String(url));
      if (target.hostname === "matchstamp.forsisyphe.xyz") {
        shared++;
        assert.equal(target.pathname, "/api/schedules");
        assert.equal(options?.credentials, "omit");
        return new Response(null, { status: 404 });
      }
      requests++;
      assert.equal(target.hostname, "splatoon3.ink");
      assert.equal(target.pathname, "/data/schedules.json");
      assert.equal(options?.credentials, "omit");
      assert.equal(options?.redirect, "error");
      assert.equal(options?.body, undefined);
      assert.ok(options?.signal);
      const headers = new Headers(options?.headers);
      assert.match(headers.get("user-agent")!, /Matchstamp/);
      assert.ok(!headers.has("cookie") && !headers.has("authorization"));
      await new Promise((r) => setTimeout(r, 30));
      const now = Date.now();
      return Response.json({
        data: {
          regularSchedules: {
            nodes: [
              {
                startTime: new Date(now).toISOString(),
                endTime: new Date(now + hour).toISOString(),
                regularMatchSetting: match("TURF_WAR"),
              },
            ],
          },
          currentPlayer: sample.currentPlayer,
          coopGroupingSchedule: {
            regularSchedules: {
              nodes: [
                {
                  ...single,
                  startTime: new Date(now).toISOString(),
                  endTime: new Date(now + hour).toISOString(),
                },
              ],
            },
          },
        },
      });
    },
    () => {
      throw Error("不应读取本机设置");
    },
  );
  const server = createServer((req, res) =>
    handler(req, res, () => assert.fail()),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = ["http:", "", "127.0.0.1:" + address.port].join("/");
  const post = (headers: Record<string, string> = {}) =>
    fetch(origin + "/__matchstamp/read", {
      method: "POST",
      headers: {
        origin,
        "X-Matchstamp-Site": "splatoon3.ink",
        "X-Matchstamp-Path": "/data/schedules.json",
        ...headers,
      },
    });
  assert.equal(
    (await post({ Authorization: "Bearer placeholder" })).status,
    400,
  );
  assert.equal(
    (await post({ "X-Matchstamp-Local-Key": "stat.ink" })).status,
    400,
  );
  assert.equal(requests, 0);
  assert.equal((await post({ "X-Matchstamp-Schedule": "constructor" })).status, 400);
  assert.equal((await post({ "X-Matchstamp-Schedule": "unknown" })).status, 400);
  const [a, b] = await Promise.all([post(), post()]);
  assert.equal(a.status, 200);
  const data = await a.json();
  assert.deepEqual(data, await b.json());
  assert.ok(!JSON.stringify(data).includes("ignored"));
  assert.equal(requests, 1);
  const read = createScheduleReader(
    (source) => post({ "X-Matchstamp-Schedule": source }),
    true,
  );
  const cache = createScheduleCache(read);
  const [first, second] = await Promise.all([cache.refresh(), cache.refresh()]);
  assert.ok(first.snapshot?.slots.length);
  assert.deepEqual(first, second);
  assert.deepEqual(first, await cache.refresh());
  assert.equal(requests, 2);
  assert.equal(shared, 1);
});

test("已公告祭典保留起止，未公布的场地不能从相邻轮换补造", () => {
  const data = {
    ...sample,
    festSchedules: { nodes: [{ ...time(), festMatchSettings: null }] },
    currentFest: {
      ...time(),
      midtermTime: time(1).startTime,
      tricolorStage: null,
    },
  };
  const parsed = parseSchedule({ data });
  assert.deepEqual(parsed.festival, { start, end: start + 2 * hour });
  assert.ok(!parsed.slots.some((s) => s.group.startsWith("splatfest_")));
  assert.deepEqual(
    parsed.slots.find((s) => s.group === "tricolor")?.stages,
    [],
  );
});

test("即使仍有远期打工也拒绝陈旧的对战响应，HTTP 限流保留重试时间", async () => {
  const old = {
    startTime: "2020-01-01T00:00:00Z",
    endTime: "2020-01-01T02:00:00Z",
    regularMatchSetting: match("TURF_WAR"),
  };
  const data = {
    regularSchedules: { nodes: [old] },
    coopGroupingSchedule: sample.coopGroupingSchedule,
  };
  await assert.rejects(readResponse(Response.json({ data })), ReadFailure);
  await assert.rejects(
    readResponse(Response.json({ data: sample }, { headers: { Age: "3601" } })),
    ReadFailure,
  );
  const now = Date.now();
  await assert.rejects(
    readResponse(
      new Response(null, { status: 429, headers: { "Retry-After": "7200" } }),
    ),
    (e: unknown) =>
      e instanceof ReadFailure &&
      e.reason === "limit" &&
      e.after >= now + 2 * hour,
  );
});

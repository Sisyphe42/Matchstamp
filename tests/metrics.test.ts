import test from "node:test";
import assert from "node:assert/strict";
import type { Battle } from "../src/model";
import {
  dateKey,
  dimValue,
  gap,
  grouped,
  intersection,
  measure,
  scoped,
  trend,
  wilson,
} from "../plugins/splatoon3/model/metrics";
function make(id: string, changes: Partial<Battle> = {}): Battle {
  return {
    id,
    source: "测试",
    stage: "地图",
    mode: "area",
    lobby: "bankara_open",
    weapon: "武器",
    version: "1",
    result: "win",
    duration: 300,
    kills: 10,
    deaths: 2,
    ko: false,
    ...changes,
  };
}
test("单项缺失同时剔除分子和分母，按有效局时加权", () => {
  const a = make("a"),
    b = make("b", { duration: 60, kills: 6 }),
    c = make("c", { kills: undefined }),
    d = make("d", { duration: 0, kills: 10 });
  const rows = [a, b, c, d];
  const perMin = measure(rows, "kills");
  assert.equal(perMin.numerator, 16);
  assert.equal(perMin.denominator, 360);
  assert.equal(perMin.text, "2.67");
  assert.deepEqual(perMin.excluded, [c, d]);
  assert.equal(measure(rows, "kills", "累计").value, 26);
  assert.equal(measure(rows, "kills", "场均").value, 26 / 3);
  assert.equal(measure(rows, "win").used.length, 4);
  assert.equal(measure(rows, "duration").used.length, 3);
  assert.equal(measure(rows, "deaths").denominator, 660);
});
test("无阵亡、空样本、涂地与无效记录不误报", () => {
  const sample = [
    make("1", { mode: "nawabari", deaths: 0 }),
    make("2", { ko: undefined, deaths: 0 }),
    make("3", { ko: true, result: "other" }),
    make("4", { ko: true, issue: "断线" }),
  ];
  assert.equal(measure(sample, "kd").text, "无阵亡");
  assert.equal(measure([], "kd").text, "—");
  assert.equal(measure(sample, "ko").value, null);
  assert.equal(measure(sample, "win").used.length, 2);
  assert.equal(gap(measure(sample, "win"), measure([], "win")), "—");
  assert.equal(wilson(5, 10), "23.7% – 76.3%");
});
test("对比采用 ID 交集与百分点差，保留各自条件和原值", () => {
  const a = make("1"),
    b = make("2", { result: "lose" }),
    c = make("3", { weapon: "另一把", result: "lose" });
  const groups = intersection([a, b], [{ ...b }, c]);
  assert.deepEqual(groups, { both: [b], onlyA: [a], onlyB: [c] });
  assert.equal(
    gap(measure([a, b], "win"), measure([b, c], "win")),
    "+50.0 个百分点",
  );
  assert.deepEqual(scoped([a, b, c], { weapon: "武器", result: "负" }), [b]);
  assert.deepEqual(scoped([a, b, c], { from: "2026-06-01" }), []);
});
test("未知时间不落入今天，同日版本变动拆开，未记录日期断线", () => {
  const time = +new Date(2026, 4, 2, 11);
  const a = make("a", { time }),
    b = make("b", { time: time + 120000 }),
    c = make("c", { time: time + 360000, version: "2" }),
    d = make("d", { time: +new Date(2026, 4, 4), version: "2" });
  const rows = [a, c, b, make("e"), d];
  const groupedDays = trend(rows, true);
  assert.equal(groupedDays.length, 3);
  assert.deepEqual(groupedDays[0].rows, [a, b]);
  assert.equal(groupedDays[1].split, true);
  assert.equal(groupedDays[2].afterGap, true);
  assert.equal(trend(rows, false).length, 4);
  assert.deepEqual(scoped(rows, { from: dateKey(time), to: dateKey(time) }), [
    a,
    c,
    b,
  ]);
});
test("同名不同源武器键不合并", () => {
  const groups = grouped(
    [
      make("1", { extra: { 武器键: "alpha" } }),
      make("2", { extra: { 武器键: "beta" } }),
    ],
    (r) => dimValue(r, "weapon"),
  );
  assert.equal(groups.length, 2);
});

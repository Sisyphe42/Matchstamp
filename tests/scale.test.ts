import { test } from "node:test";
import assert from "node:assert/strict";
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { produce } from "immer";
import { blank, sortRows, sessionIndex } from "../src/core";
import { filterRows } from "../plugins/splatoon3/model/workspaceCore";
import {
  parseInput,
  planImport,
  commitImport,
  template,
} from "../plugins/splatoon3/import/importer";
import { keys, measure, trend, grouped } from "../plugins/splatoon3/model/metrics";

test("万局手录数据导入、重导、筛选和统计均可复算", () => {
  const source = JSON.stringify({
    format: template.format,
    battles: Array.from({ length: 10_000 }, (_, i) => ({
      id: String(i + 1),
      time: new Date(Date.UTC(2025, 0, 1) + i * 360_000).toISOString(),
      mode: ["area", "yagura", "asari", "hoko"][i % 4],
      lobby: "bankara_open",
      stage: "地图 " + (i % 19),
      weapon: "武器 " + (i % 73),
      result: i % 5 < 3 ? "win" : "lose",
      ko: i % 5 === 0,
      version: "12.0.1",
      confirmed: true,
      duration: i % 5 === 0 ? 150 : 300,
      kills: i % 10,
      deaths: i % 7,
      assists: i % 4,
      ink: 500 + (i % 600),
      specials: i % 3,
    })),
  });
  // Report wall-clock observations, never make a correctness test CPU dependent.
  const times: Record<string, number> = {};
  function timed<T>(phase: string, fn: () => T) {
    const start = performance.now();
    const result = fn();
    times[phase] = Math.round((performance.now() - start) * 10) / 10;
    return result;
  }
  const parse = () => parseInput(JSON.parse(source));
  const { rows, errors } = timed("解析", parse);
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 10_000);
  const plan = timed("预检", () => planImport([], rows));
  assert.ok(plan.every((p) => p.type === "new"));
  const profile = timed("内存提交含修订", () =>
    produce(blank("测试"), (p) => {
      commitImport(p, plan, "万局", {}, "");
    }),
  );
  const repeated = parse();
  const second = timed("重复预检", () =>
    planImport(profile.battles, repeated.rows),
  );
  assert.ok(second.every((p) => p.type === "repeat"));
  const replay = produce(profile, (p) => {
    commitImport(p, second, "重导", {}, "");
  });
  assert.equal(replay.battles.length, 10_000);
  assert.equal(replay.history.length, 10_000);
  const sorted = timed("排序", () => sortRows(replay.battles));
  assert.equal(sorted[0].sourceId, "10000");
  const sessions = timed("场次分组", () => sessionIndex(sorted, 30));
  const filtered = timed("三条件筛选", () =>
    filterRows(
      sorted,
      {
        fields: {
          lobby: ["bankara_open"],
          mode: ["area", "asari"],
          result: ["win"],
        },
      },
      sessions,
    ),
  );
  assert.equal(filtered.length, 3000);
  const stats = timed("九项统计", () => keys.map((k) => measure(sorted, k)));
  assert.equal(stats.find((m) => m.key === "win")?.value, 60);
  assert.equal(stats.find((m) => m.key === "kills")?.value, 1);
  assert.equal(stats.find((m) => m.key === "ko")?.value, 20);
  const groups = timed("武器分组", () => grouped(sorted, (r) => r.weapon));
  assert.equal(groups.length, 73);
  const series = timed("按日序列", () => trend(sorted, true));
  assert.equal(
    series.reduce((n, pt) => n + pt.rows.length, 0),
    10_000,
  );
  console.log(
    "10k / Node",
    process.version,
    cpus()[0]?.model,
    "耗时 (ms)",
    times,
  );
});

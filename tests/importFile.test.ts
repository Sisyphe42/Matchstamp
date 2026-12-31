import "../src/bootstrapCore";
import test from "node:test";
import assert from "node:assert/strict";
import "../src/host/registry/builtins";
import { gzipSync } from "node:zlib";
import { readImportFile } from "../plugins/splatoon3/import/importFile";
import {
  parseSplatNetCoop,
  parseStatInkCoop,
  planCoopImport,
} from "../plugins/splatoon3/import/coopImport";
import { backup, blank, restore } from "../src/core";
import { parseSchedule } from "../plugins/splatoon3/rotations/schedule";
import { publicLines } from "../plugins/splatoon3/ui/PublicData";
import { destination } from "../plugins/splatoon3/server/proxy";

test("multiple gzip members, broken JSON line, truncation and expansion budget", () => {
  const a = gzipSync('{"id":1,"user":{"id":8},"clear_waves":3}\n');
  const b = gzipSync('bad\n{"id":2,"user":{"id":8},"clear_waves":0}\n');
  const bytes = Buffer.concat([a, b]);
  const result = readImportFile(bytes);
  assert.equal(parseStatInkCoop(result.input).rows.length, 2);
  assert.equal(result.errors.length, 1);
  assert.throws(() => readImportFile(bytes, 20), /128 MB/);
  assert.throws(() => readImportFile(bytes.subarray(0, -3)));
});

test("raw SplatNet shifts are supported, summary and credentials are not shifts", async () => {
  const detail = {
    id: btoa(
      "CoopHistoryDetail-abc:20260302T143000_33333333-3333-3333-3333-333333333333",
    ),
    coopStage: { name: "场地" },
    playedTime: "2026-03-02T14:30:00Z",
    resultWave: 0,
  };
  for (const data of [
    [{ data: { coopHistoryDetail: detail } }],
    { result: detail },
  ]) {
    const result = await parseSplatNetCoop(
      readImportFile(Buffer.from(JSON.stringify(data))).input,
    );
    assert.equal(result.rows[0].stage, "场地");
  }
  assert.throws(
    () => readImportFile(Buffer.from('[{"type":"COOP"},{"type":"VS"}]')),
    /分开/,
  );
  assert.equal((await parseSplatNetCoop({ type: "SUMMARY" })).rows.length, 0);
});

test("public lookup never forwards credentials and cannot access arbitrary paths", () => {
  assert.ok(destination("splatoon3.ink", "/data/schedules.json", ""));
  assert.equal(
    destination("splatoon3.ink", "/data/schedules.json", "Bearer placeholder"),
    undefined,
  );
  assert.equal(destination("splatoon3.ink", "/data/other.json", ""), undefined);
  assert.deepEqual(
    publicLines("coop", {
      data: { coopResult: { monthlyGear: { name: "hat" } } },
    }),
    ["hat"],
  );
  assert.throws(() => parseSchedule({}));
});

test("s3si.ts, s3s and nxapi share localized shift details with restored SplatNet records", async () => {
  const detail = {
    id: btoa(
      "CoopHistoryDetail-abc:20260302T143000_33333333-3333-3333-3333-333333333333",
    ),
    playedTime: "2026-03-02T14:30:00Z",
    coopStage: { name: "Gone Fission Hydroplant" },
    afterGrade: { name: "Eggsecutive VP" },
    afterGradePoint: 40,
    resultWave: 0,
    weapons: [{ name: "Grizzco Roller" }, { name: "Random" }],
    bossResult: { boss: { name: "Cohozuna" }, hasDefeatBoss: false },
    enemyResults: [{ enemy: { name: "Steel Eel" }, popCount: 2 }],
    waveResults: [
      {
        waterLevel: "Low Tide",
        eventWave: { name: "Giant Tornado" },
        specialWeapons: [{ name: "Inkjet" }, { name: "Inkjet" }],
      },
    ],
    myResult: {
      player: { name: "Inkjet", uniform: { name: "Orange Slopsuit" } },
      specialWeapon: { name: "Wave Breaker" },
      weapons: [null, { name: "Grizzco Roller" }],
    },
  };
  const file = {
    type: "COOP",
    data: {
      type: "CoopInfo",
      detail,
      gradeBefore: { grade: { name: "传说" }, gradePoint: 20 },
    },
  };
  for (const input of [
    file,
    { data: { coopHistoryDetail: detail } },
    { result: detail },
  ]) {
    const parsed = await parseSplatNetCoop(
      readImportFile(Buffer.from(JSON.stringify(input))).input,
    );
    assert.deepEqual(parsed.errors, []);
    const [c] = parsed.rows;
    assert.equal(c.stage, "麦年海洋发电所");
    assert.equal(c.grade, "传说");
    if (input === file) assert.equal(c.gradePointDelta, 20);
    assert.deepEqual(c.suppliedWeapons, ["熊先生印章滚筒", "随机武器"]);
    assert.equal(c.king, "横纲");
    assert.equal(c.bosses![0].name, "蛇鱼");
    assert.equal(c.waves![0].event, "巨型龙卷风");
    assert.equal(c.waves![0].tide, "low");
    assert.deepEqual(c.waves![0].specialUses, ["喷射背包", "喷射背包"]);
    const me = c.players![0];
    assert.equal(me.name, "Inkjet");
    assert.equal(me.special, "弹跳声呐");
    assert.equal(me.uniform, "打工连身工作服 橘色");
    assert.deepEqual(me.weapons, ["", "熊先生印章滚筒"]);
    const old = structuredClone(c);
    old.king = "Cohozuna";
    old.players![0].special = "Wave Breaker";
    const restored = restore(backup({ ...blank("旧记录"), coops: [old] }));
    assert.deepEqual(restored.coops, JSON.parse(JSON.stringify([c])));
    assert.equal(planCoopImport(restored.coops!, [c])[0].type, "repeat");
  }
});

test("public schedules, rewards and leaderboard weapons use the same labels", () => {
  const name = (name: string) => ({ name });
  const period = {
    startTime: "2026-12-30T00:00:00Z",
    endTime: "2026-12-30T02:00:00Z",
  };
  const data = {
    regularSchedules: {
      nodes: [
        {
          ...period,
          regularMatchSetting: {
            vsStages: [name("Wahoo World")],
            vsRule: name("Turf War"),
          },
        },
      ],
    },
    coopGroupingSchedule: {
      regularSchedules: {
        nodes: [
          {
            ...period,
            setting: {
              coopStage: name("Sockeye Station"),
              weapons: Array(4).fill(name("Splat Roller")),
            },
          },
        ],
      },
    },
    coopResult: { monthlyGear: name("Pilot Goggles") },
    xRanking: {
      currentSeason: {
        xRankingAr: {
          nodes: [{ name: "Inkjet", weapon: name("Splat Roller") }],
        },
      },
    },
  };
  const [vs, shift] = parseSchedule({ data }).slots;
  assert.equal(vs.rule, "nawabari");
  assert.deepEqual(vs.stages, ["醋饭海洋世界"]);
  assert.deepEqual(shift.stages, ["新卷堡"]);
  assert.ok(shift.kind === "coop" && shift.weapons[0] === "斯普拉滚筒");
  assert.deepEqual(publicLines("coop", { data }), ["飞行员护目镜"]);
  assert.deepEqual(publicLines("xrank/xrank.tentatek", { data }), [
    "区域 #1 · Inkjet · 斯普拉滚筒",
  ]);
});

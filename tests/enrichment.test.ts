import assert from "node:assert/strict";
import test from "node:test";
import { produce } from "immer";
import { backup, blank, restore } from "../src/core";
import { searchText } from "../plugins/splatoon3/model/workspaceCore";
import {
  commitImport,
  parseStatInk,
  planImport,
  undoBatch,
  updateBattle,
} from "../plugins/splatoon3/import/importer";
import { parseSplatNet } from "../plugins/splatoon3/import/splatnetExport";

const baseMembers = (ours: boolean) =>
  Array.from({ length: 4 }, (_, i) => ({
    name: (ours ? "我方" : "敌方") + i,
    me: ours && i === 0,
    weapon: { key: "weapon_" + i, name: { zh_CN: "武器" + i } },
    kill: 4 + i,
    assist: 2,
    kill_or_assist: 6 + i,
    death: 3,
    special: 2,
    inked: 800 + i * 10,
    disconnected: false,
  }));

const richGear = {
  head: {
    gear: { key: "head_1", name: { zh_CN: "复古墨镜" } },
    primary_ability: { key: "quick_respawn", name: { zh_CN: "缩短复活时间" } },
    secondary_abilities: [
      { key: "swim_speed_up", name: { zh_CN: "提升游泳速度" } },
      { key: "ink_saver_main", name: { zh_CN: "提升墨汁效率（主要武器）" } },
      null,
    ],
  },
  clothing: {
    name: "海潮夹克",
    primary_ability: { key: "ninja_squid", name: { zh_CN: "鱿鱼忍者" } },
    secondary_abilities: [],
  },
  shoes: {
    gear: { key: "shoes_1", name: { zh_CN: "无主技能测试鞋" } },
    primary_ability: null,
  },
};

const minimalStatInk = (id = "b-1") => ({
  id,
  user: { id: 42, screen_name: "tester" },
  rule: { key: "area" },
  lobby: { key: "bankara_challenge" },
  result: "win",
  stage: { key: "stage_a", name: { zh_CN: "海女美术大学" } },
  weapon: { key: "weapon_0", name: { zh_CN: "武器0" } },
  our_team_members: baseMembers(true),
  their_team_members: baseMembers(false),
  kill: 4,
  assist: 2,
  kill_or_assist: 6,
  death: 3,
  special: 2,
  inked: 800,
  start_at: { time: 1700000000 },
  end_at: { time: 1700000240 },
});

const richStatInk = (id = "b-1") => ({
  ...minimalStatInk(id),
  our_team_members: baseMembers(true).map((m, i) => ({
    ...m,
    number: "100" + i,
    splashtag_title: i === 0 ? "传奇的 墨水大师" : "队友称号" + i,
    crown_type: i === 0 ? "x" : undefined,
    crown: i === 1 ? true : false,
    gears: i === 0 ? richGear : undefined,
  })),
  their_team_members: baseMembers(false).map((m, i) => ({
    ...m,
    number: "200" + i,
    splashtag_title: "对手称号" + i,
  })),
  medals: [
    { name: { zh_CN: "涂墨点数No.1", en_US: "#1 Turf Inker" } },
    { canonical: "最多击倒对手" },
    "涂墨点数No.1",
    "终结者No.1",
  ],
  rank_before: { key: "s+", name: { en_US: "S+" } },
  rank_before_s_plus: 12,
  rank_after: { key: "s+", name: { en_US: "S+" } },
  rank_after_s_plus: 13,
  rank_exp_change: -18,
  rank_up_battle: true,
  x_power_before: 2145.5,
  x_power_after: 2178.2,
  bankara_power_after: 1999.0,
  replay_code: "R123-4567-89AB-CDEF",
  our_team_theme: "太阳阵营",
  our_team_role: { key: "attacker" },
  our_team_color: "e38d24ff",
  our_team_win_streak: 4,
  their_team_theme: "月亮阵营",
  their_team_role: { key: "defender" },
  their_team_color: "245ae3ff",
});

test("stat.ink parses rank, negative rankExpChange, power priority, medals, replayCode, teams, and 8-player gear/splashtag", () => {
  const {
    rows: [b],
    errors,
  } = parseStatInk([richStatInk()]);
  assert.deepEqual(errors, []);
  assert.deepEqual(b.medals, ["涂墨点数No.1", "最多击倒对手", "终结者No.1"]);
  assert.equal(b.rankBefore, "S+12");
  assert.equal(b.rankAfter, "S+13");
  assert.equal(b.rankExpChange, -18);
  assert.equal(b.rankUp, true);
  assert.equal(b.powerBefore, 2145.5);
  assert.equal(b.powerAfter, 2178.2);
  assert.equal(b.powerKind, "X 战力");
  assert.equal(b.replayCode, "R123-4567-89AB-CDEF");
  assert.deepEqual(b.teams, [
    { name: "太阳阵营", role: "attacker", color: "e38d24ff", streak: 4 },
    { name: "月亮阵营", role: "defender", color: "245ae3ff" },
  ]);
  // Legacy extra fields stay intact
  assert.equal(b.extra?.["赛前段位"], "s+");
  assert.equal(b.extra?.["段位分变化"], "-18");
  assert.equal(b.extra?.["X 赛后"], "2178.2");

  const me = b.players![0][0];
  assert.equal(me.tag, "1000");
  assert.equal(me.title, "传奇的 墨水大师");
  assert.equal(me.crown, "x");
  assert.deepEqual(me.gear, [
    {
      slot: "head",
      name: "复古墨镜",
      main: "缩短复活时间",
      subs: ["提升游泳速度", "提升墨汁效率（主要武器）"],
    },
    {
      slot: "clothing",
      name: "海潮夹克",
      main: "鱿鱼忍者",
    },
  ]);
  assert.equal(b.players![0][1].crown, "crown");
  assert.equal(b.players![0][2].crown, undefined);
  assert.equal(b.players![0][2].gear, undefined);

  // Power fallback priority & non-S+ rank formatting
  const { rows: powers } = parseStatInk([
    {
      ...minimalStatInk("p-open"),
      rank_before: { key: "a-" },
      rank_after: { key: "s+" },
      bankara_power_before: 1800.1,
      bankara_power_after: 1825.4,
      fest_power: 1700,
    },
    {
      ...minimalStatInk("p-event"),
      event_power: 1950.5,
      fest_power: 1700,
    },
    {
      ...minimalStatInk("p-fest"),
      fest_power: 2020.8,
    },
    {
      ...minimalStatInk("p-weapon"),
      series_weapon_power_before: 1600,
      series_weapon_power_after: 1630.5,
      replay_code: "x",
    },
  ]);
  assert.equal(powers[0].rankBefore, "A-");
  assert.equal(powers[0].rankAfter, "S+");
  assert.deepEqual(
    [powers[0].powerKind, powers[0].powerBefore, powers[0].powerAfter],
    ["蛮颓开放分", 1800.1, 1825.4],
  );
  assert.deepEqual(
    [powers[1].powerKind, powers[1].powerBefore, powers[1].powerAfter],
    ["活动战力", undefined, 1950.5],
  );
  assert.deepEqual(
    [powers[2].powerKind, powers[2].powerAfter],
    ["祭典战力", 2020.8],
  );
  assert.deepEqual(
    [powers[3].powerKind, powers[3].powerBefore, powers[3].powerAfter],
    ["武器战力", 1600, 1630.5],
  );
  assert.equal(powers[3].replayCode, undefined);
});

test("minimal stat.ink rows keep all enrichment fields undefined for zero regression", () => {
  const {
    rows: [b],
  } = parseStatInk([minimalStatInk()]);
  for (const key of [
    "medals",
    "rankBefore",
    "rankAfter",
    "rankExpChange",
    "rankUp",
    "powerBefore",
    "powerAfter",
    "powerKind",
    "replayCode",
    "teams",
  ] as const) {
    assert.equal(b[key], undefined, `${key} should be undefined`);
  }
  const p0 = b.players![0][0];
  assert.equal(p0.tag, undefined);
  assert.equal(p0.title, undefined);
  assert.equal(p0.crown, undefined);
  assert.equal(p0.gear, undefined);
  assert.equal(planImport([b], [b])[0].type, "repeat");
});

test("s3si.ts VS export projects awards, player gear/splashtag, powers, udemae delta and teams", async () => {
  const match = "20260301T100000_22222222-2222-2222-2222-222222222222";
  const makeTeam = (ours: boolean) => ({
    festTeamName: ours ? "火焰" : "水流",
    tricolorRole: ours ? "ATTACK" : "DEFENSE",
    color: ours ? { r: 1, g: 0.5, b: 0, a: 1 } : { r: 0, g: 0.25, b: 1, a: 1 },
    festStreakWinCount: ours ? 3 : 0,
    players: Array.from({ length: 4 }, (_, i) => ({
      name: (ours ? "My" : "Op") + i,
      isMyself: ours && i === 0,
      nameId: "432" + i,
      byname: ours && i === 0 ? "暴风中的 狙击手" : "普通 玩家",
      crown: ours && i === 0 ? "X" : null,
      weapon: { name: "斯普拉射击枪" },
      paint: 910,
      result: { kill: 9, assist: 2, death: 3, special: 3 },
      headGear:
        ours && i === 0
          ? {
              name: "飞行员护目镜",
              primaryGearPower: { name: "逆境强化" },
              additionalGearPowers: [
                { name: "提升行动速度" },
                { name: "减轻对手墨汁影响" },
              ],
            }
          : undefined,
      clothingGear:
        ours && i === 0
          ? {
              name: "街潮连帽衫",
              primaryGearPower: { name: "复活惩罚" },
              additionalGearPowers: [],
            }
          : undefined,
      shoesGear:
        ours && i === 0
          ? {
              name: "黑白高帮鞋",
              primaryGearPower: { name: "隐匿跳跃" },
              additionalGearPowers: [{ name: "超级跳跃时间缩短" }],
            }
          : undefined,
    })),
    result: { score: ours ? 88 : 42, paintRatio: null },
  });

  const baseEnvelope = (overrides: Record<string, unknown> = {}) => ({
    type: "VS",
    s3siVersion: "0.6.2",
    data: {
      type: "VsInfo",
      detail: {
        id: btoa("VsHistoryDetail-u-xyz:RECENT:" + match),
        vsMode: { mode: "BANKARA" },
        bankaraMatch: {
          mode: "OPEN",
          bankaraPower: { power: 1932.5 },
          earnedUdemaePoint: -8,
        },
        vsRule: { rule: "AREA" },
        vsStage: { name: "海女美术大学" },
        playedTime: "2026-03-01T10:00:00Z",
        duration: 300,
        judgement: "WIN",
        knockout: "NEITHER",
        awards: [
          { name: "涂墨点数No.1", rank: "GOLD" },
          { name: "吸引火力No.1", rank: "SILVER" },
        ],
        myTeam: makeTeam(true),
        otherTeams: [makeTeam(false)],
        ...overrides,
      },
    },
  });

  const {
    rows: [bankara, xmatch, fest],
    errors,
  } = await parseSplatNet([
    baseEnvelope(),
    baseEnvelope({
      vsMode: { mode: "X_MATCH" },
      bankaraMatch: undefined,
      xMatch: { lastXPower: 2310.4 },
    }),
    baseEnvelope({
      vsMode: { mode: "FEST", id: btoa("VsMode-7") },
      vsRule: { rule: "TURF_WAR" },
      bankaraMatch: undefined,
      festMatch: { myFestPower: 2055.2 },
      myTeam: { ...makeTeam(true), result: { paintRatio: 0.55 } },
      otherTeams: [{ ...makeTeam(false), result: { paintRatio: 0.41 } }],
    }),
  ]);

  assert.deepEqual(errors, []);
  assert.deepEqual(bankara.medals, ["涂墨点数No.1", "吸引火力No.1"]);
  assert.deepEqual(bankara.medalTiers, ["gold", "silver"]);
  assert.equal(bankara.powerKind, "蛮颓开放分");
  assert.equal(bankara.powerAfter, 1932.5);
  assert.equal(bankara.rankExpChange, -8);
  assert.deepEqual(bankara.teams, [
    { name: "火焰", role: "attacker", color: "#ff8000", streak: 3 },
    { name: "水流", role: "defender", color: "#0040ff", streak: 0 },
  ]);
  const me = bankara.players![0][0];
  assert.equal(me.tag, "4320");
  assert.equal(me.title, "暴风中的 狙击手");
  assert.equal(me.crown, "X");
  assert.equal(me.gear?.length, 3);
  assert.deepEqual(me.gear?.[0], {
    slot: "head",
    name: "飞行员护目镜",
    main: "逆境强化",
    subs: ["提升行动速度", "减轻对手墨汁影响"],
  });

  assert.equal(xmatch.powerKind, "X 战力");
  assert.equal(xmatch.powerBefore, 2310.4);
  assert.equal(fest.powerKind, "祭典战力");
  assert.equal(fest.powerAfter, 2055.2);
});

test("re-syncing old archive backfills enrichment fields and player gear without overwriting notes/tags/favorite", () => {
  const [oldRow] = parseStatInk([minimalStatInk("sync-1")]).rows;
  const [richRow] = parseStatInk([richStatInk("sync-1")]).rows;

  let profile = blank("历史档案");
  profile = produce(profile, (d) => {
    commitImport(d, planImport([], [oldRow]), "旧同步", {}, "");
    updateBattle(d, {
      ...d.battles[0],
      notes: "关键一局，保持手写笔记",
      tags: ["复盘", "重点"],
      favorite: true,
    });
  });

  const plan = planImport(profile.battles, [richRow]);
  assert.equal(plan[0].type, "update");
  assert.ok(plan[0].fields?.includes("medals"));
  assert.ok(plan[0].fields?.includes("rankBefore"));
  assert.ok(plan[0].fields?.includes("replayCode"));
  assert.ok(plan[0].fields?.includes("players"));

  const updated = produce(profile, (d) => {
    commitImport(d, plan, "丰富字段回填", {}, "");
  });
  const after = updated.battles[0];
  assert.equal(after.notes, "关键一局，保持手写笔记");
  assert.deepEqual(after.tags, ["复盘", "重点"]);
  assert.equal(after.favorite, true);
  assert.equal(after.rankBefore, "S+12");
  assert.equal(after.rankExpChange, -18);
  assert.equal(after.replayCode, "R123-4567-89AB-CDEF");
  assert.equal(after.players?.[0][0].gear?.length, 2);
  assert.equal(after.players?.[0][0].title, "传奇的 墨水大师");

  // Re-importing either minimal or rich rows afterward is a clean repeat
  assert.equal(planImport(updated.battles, [richRow])[0].type, "repeat");
  assert.equal(planImport(updated.battles, [oldRow])[0].type, "repeat");

  // Contradictory gear/title triggers conflict
  const conflicting = structuredClone(richRow);
  conflicting.players![0][0].title = "被篡改的称号";
  assert.equal(planImport(updated.battles, [conflicting])[0].type, "conflict");

  // Backup round-trip validates cleanly with all new fields
  const restored = restore(backup(updated));
  assert.equal(restored.battles[0].rankBefore, "S+12");
  assert.equal(restored.battles[0].rankExpChange, -18);
  assert.deepEqual(restored.battles[0].medals, after.medals);
  assert.deepEqual(restored.battles[0].teams, after.teams);
  assert.deepEqual(restored.battles[0].players?.[0][0].gear, after.players?.[0][0].gear);

  // Undo backfill restores prior state and preserves manual notes
  const undone = produce(updated, (d) => undoBatch(d, updated.batches[0].id));
  assert.equal(undone.battles[0].replayCode, undefined);
  assert.equal(undone.battles[0].players?.[0][0].gear, undefined);
  assert.equal(undone.battles[0].notes, "关键一局，保持手写笔记");
});

test("searchText indexes medals, ranks, powerKind, replayCode, team names, and self title", () => {
  const [b] = parseStatInk([richStatInk()]).rows;
  const hay = searchText(b);
  assert.ok(hay.includes("涂墨点数no.1"));
  assert.ok(hay.includes("s+12"));
  assert.ok(hay.includes("s+13"));
  assert.ok(hay.includes("x 战力"));
  assert.ok(hay.includes("r123-4567-89ab-cdef"));
  assert.ok(hay.includes("太阳阵营"));
  assert.ok(hay.includes("月亮阵营"));
  assert.ok(hay.includes("传奇的 墨水大师"));
  assert.ok(!hay.includes("对手称号0"));
});

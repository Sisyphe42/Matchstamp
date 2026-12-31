import "../src/bootstrapCore";
import assert from "node:assert/strict";
import "../src/host/registry/builtins";
import test from "node:test";
import { planImport, parseStatInk } from "../plugins/splatoon3/import/importer";
import { isSplatNet, parseSplatNet } from "../plugins/splatoon3/import/splatnetExport";
import { backup, blank, restore } from "../src/core";
import { searchText } from "../plugins/splatoon3/model/workspaceCore";

const match = "20260102T120000_11111111-1111-1111-1111-111111111111";
function team(ours: boolean) {
  return {
    players: Array.from({ length: 4 }, (_, i) => ({
      name: "Player " + i,
      isMyself: ours && i === 1,
      weapon: { name: "weapon " + i },
      paint: 891,
      result: { kill: 7 + i, assist: 3, death: 2, special: 4 },
    })),
    result: { score: ours ? 99 : 89, paintRatio: null },
  };
}
function sample(overrides: Record<string, unknown> = {}) {
  return {
    type: "VS",
    s3siVersion: "0.6.2",
    data: {
      type: "VsInfo",
      detail: {
        id: btoa("VsHistoryDetail-u-abc:RECENT:" + match),
        vsMode: { mode: "BANKARA" },
        bankaraMatch: { mode: "OPEN" },
        vsRule: { rule: "LOFT" },
        vsStage: { name: "场地" },
        playedTime: "2026-01-02T12:00:00Z",
        duration: 315,
        judgement: "WIN",
        knockout: "NEITHER",
        myTeam: team(true),
        otherTeams: [team(false)],
        ...overrides,
      },
    },
  };
}
test("VS export keeps its account and strips assists from each player's total", async () => {
  assert.ok(isSplatNet(sample()));
  assert.ok(isSplatNet([sample()]));
  assert.ok(!isSplatNet([{ id: 1, user: { id: 2 } }]));
  const {
    rows: [b],
    errors,
  } = await parseSplatNet(sample());
  assert.deepEqual(errors, []);
  assert.equal(b.source, "SplatNet 3");
  assert.equal(b.account, "splatnet:u-abc");
  assert.equal(b.sourceId, "splatnet:" + match);
  assert.equal(b.time, Date.parse("2026-01-02T12:00:00Z"));
  assert.equal(b.duration, 315);
  assert.equal(b.issue, undefined);
  assert.deepEqual(
    [b.weapon, b.mode, b.lobby, b.stage],
    ["weapon 1", "yagura", "bankara_open", "场地"],
  );
  assert.deepEqual(
    [b.kills, b.totalKills, b.assists, b.deaths, b.specials, b.ink],
    [5, 8, 3, 2, 4, 891],
  );
  assert.equal(b.players?.[1][3].kills, 7);
  assert.deepEqual([b.ours, b.theirs, b.ko, b.result], [99, 89, false, "win"]);
});
test("One match in multiple lists shares a source ID and can be reconciled with stat.ink", async () => {
  const { rows } = await parseSplatNet([
    sample(),
    sample({ id: btoa("VsHistoryDetail-u-abc:BANKARA:" + match) }),
  ]);
  assert.deepEqual(
    planImport([], rows).map((i) => i.type),
    ["new", "repeat"],
  );
  assert.equal(planImport([rows[0]], [rows[1]])[0].type, "repeat");
  const same = {
    ...rows[0],
    source: "stat.ink",
    account: "3",
    sourceId: "external",
  };
  assert.equal(planImport([same], [rows[1]])[0].type, "candidate");
});
test("Splatfest uses ratios, no KO, and a null player result marks a disconnect", async () => {
  const opponent = team(false);
  Object.assign(opponent.players[0], { result: null });
  const {
    rows: [b],
  } = await parseSplatNet(
    sample({
      vsMode: { mode: "FEST", id: btoa("VsMode-7") },
      vsRule: { rule: "TURF_WAR" },
      myTeam: { ...team(true), result: { paintRatio: 0.5 } },
      otherTeams: [{ ...opponent, result: { paintRatio: 0.375 } }],
    }),
  );
  assert.deepEqual(
    [b.lobby, b.ours, b.theirs, b.ko, b.scoreUnit],
    ["splatfest_challenge", 50, 37.5, undefined, "%"],
  );
  assert.equal(b.players?.[1][0].kills, undefined);
  assert.equal(b.issue, "存在掉线");
});
test("Rejects unsupported envelopes, missing identities and unreliable results without affecting good rows", async () => {
  const missing = team(true);
  Object.assign(missing.players[1], { result: undefined });
  const ambiguous = team(true);
  ambiguous.players[0].isMyself = true;
  const inconsistent = team(true);
  inconsistent.players[0].result.assist = 99;
  const { rows, errors } = await parseSplatNet([
    { type: "COOP", s3siVersion: "0.6.2" },
    sample({ id: "broken" }),
    sample({ myTeam: team(false) }),
    sample({ otherTeams: [team(true)] }),
    sample({ myTeam: ambiguous }),
    sample({ myTeam: missing }),
    sample({ playedTime: "2026-01-02T12:00:00" }),
    sample({ duration: -10 }),
    sample({ myTeam: inconsistent }),
    sample({ vsMode: { mode: "UNKNOWN" } }),
    sample({ judgement: "EXEMPTED_LOSE" }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].result, "other");
  assert.ok(rows[0].issue);
  assert.equal(errors.length, 10);
  assert.match(errors[8], /^第 9 条 · .*合计冲突/);
});

test("SplatNet source identities are isolated even after a manual merge", async () => {
  const [row] = (await parseSplatNet(sample())).rows;
  const other = { ...row, account: "splatnet:u-different" };
  assert.throws(() => planImport([row], [other]), /账号与当前档案不一致/);
  assert.throws(() => planImport([], [row, other]), /多个 SplatNet 3 账号/);
  const manual = {
    ...row,
    source: "手录",
    extra: {
      关联来源: JSON.stringify([
        JSON.stringify([row.source, row.account, row.sourceId]),
      ]),
    },
  };
  assert.throws(() => planImport([manual], [other]), /账号与当前档案不一致/);
});

test("different languages with the same upload ID require confirmation", async () => {
  const { rows } = await parseSplatNet(sample());
  const uuid = "d0c722b6-726b-5838-91b1-c2126c67544f";
  assert.equal(rows[0].extra?.["上传编号"], uuid);
  const stat = parseStatInk([
    {
      user: { id: 1 },
      id: "server-id",
      uuid,
      lobby: { key: "bankara_open" },
      rule: { key: "yagura" },
      result: "win",
      stage: { key: "different" },
      our_team_members: [],
      their_team_members: [],
    },
  ]);
  assert.equal(planImport(rows, stat.rows)[0].type, "candidate");
  assert.equal(planImport(stat.rows, rows)[0].type, "candidate");
});

test("raw detail exports preserve identity across collectors", async () => {
  const { readImportFile } = await import("../plugins/splatoon3/import/importFile");
  const file = sample({
    vsStage: { name: "Wahoo World" },
    awards: [{ name: "#1 Turf Inker" }],
  });
  const detail = file.data.detail;
  Object.assign(detail.myTeam.players[1], {
    name: "Inkjet",
    weapon: {
      name: "Splattershot",
      subWeapon: { name: "Suction Bomb" },
      specialWeapon: { name: "Trizooka" },
    },
    shoesGear: {
      name: "White Kicks",
      brand: { name: "Zink" },
      primaryGearPower: { name: "Comeback" },
      additionalGearPowers: [{ name: "Swim Speed Up" }],
    },
  });
  const [original] = (await parseSplatNet(file)).rows;
  for (const [origin, data] of [
    ["s3s", [{ data: { vsHistoryDetail: detail } }]],
    ["nxapi", { result: detail }],
    ["Splashcat", { battle_id: 1, data_type: "splatnet3", raw_data: detail }],
  ] as const) {
    const input = readImportFile(Buffer.from(JSON.stringify(data))).input;
    const [row] = (await parseSplatNet(input)).rows;
    assert.equal(row.sourceId, "splatnet:" + match);
    assert.equal(row.extra?.["导出工具"], origin);
    assert.equal(row.stage, "醋饭海洋世界");
    assert.equal(row.weapon, "斯普拉射击枪");
    assert.equal(row.stageKey, undefined);
    assert.equal(row.weaponKey, undefined);
    assert.match(searchText(row), /splattershot/);
    assert.deepEqual(row.medals, ["涂墨点数 No.1"]);
    const me = row.players![0][1];
    assert.equal(me.name, "Inkjet");
    assert.equal(me.sub, "吸盘炸弹");
    assert.equal(me.special, "终极发射");
    assert.deepEqual(me.gear, [
      {
        slot: "shoes",
        name: "厚底鞋 白色",
        brand: "钢铁先锋",
        main: "回归",
        subs: ["游泳速度提升"],
      },
    ]);
    assert.equal(planImport([original], [row])[0].type, "repeat");
  }
  const legacy = structuredClone(original);
  legacy.stage = legacy.stageKey = "Wahoo World";
  legacy.weapon = legacy.weaponKey = "Splattershot";
  const me = legacy.players![0][1];
  me.weapon = me.weaponKey = "Splattershot";
  me.gear![0].name = "White Kicks";
  const restored = restore(backup({ ...blank("旧记录"), battles: [legacy] }));
  assert.equal(planImport(restored.battles, [original])[0].type, "repeat");
  const [row] = (
    await parseSplatNet({
      ...sample(),
      data: {
        ...sample().data,
        listNode: { udemae: "S+2" },
        bankaraMatchChallenge: { isPromo: true, udemaeAfter: "S+3" },
        challengeProgress: { index: 0, winCount: 3, loseCount: 0 },
      },
    })
  ).rows;
  assert.deepEqual(
    [row.rankBefore, row.rankAfter, row.rankUp, row.challengeLosses],
    ["S+2", "S+3", true, 0],
  );
});

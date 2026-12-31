import "../src/bootstrapCore";
import { coopMode } from "../plugins/splatoon3/model/coopRotation";
import rotations from "../plugins/splatoon3/data/coopRotations.json";
import assert from "node:assert/strict";
import test from "node:test";
import { produce } from "immer";
import { backup, blank, restore } from "../src/core";
import {
  commitCoopImport,
  coopRuleName,
  coopSummary,
  coopTideName,
  coopWaveWeapons,
  isSplatNetCoop,
  isStatInkCoop,
  parseSplatNetCoop,
  parseStatInkCoop,
  planCoopImport,
  readStatInkCoop,
  undoCoopBatch,
} from "../plugins/splatoon3/import/coopImport";
import {
  detachRecording,
  recordedHealth,
  shiftsByVideo,
} from "../plugins/splatoon3/model/coopRecording";
import { setRemovedBuiltins } from "../src/host/registry/builtins";
import { validateBackup } from "../src/validation";

const coopDetailSuffix = "20260302T143000_33333333-3333-3333-3333-333333333333";

function statInkCoopSample(overrides: Record<string, unknown> = {}) {
  return {
    id: "coop-101",
    uuid: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    user: { id: 7, screen_name: "salmoner" },
    stage: { key: "sockeye", name: { zh_CN: "新卷堡" } },
    big_run: false,
    eggstra_work: false,
    danger_rate: 185.5,
    title_before: { key: "eggsecutive_vp", name: { zh_CN: "传说" } },
    title_after: { key: "eggsecutive_vp", name: { zh_CN: "传说" } },
    title_exp_before: 100,
    title_exp_after: 120,
    clear_waves: 3,
    fail_reason: null,
    golden_eggs: 108,
    power_eggs: 3250,
    king_salmonid: { key: "cohozuna", name: { zh_CN: "横纲" } },
    clear_extra: true,
    bronze_scale: 8,
    silver_scale: 3,
    gold_scale: 1,
    start_at: { time: 1709389800 },
    waves: [
      {
        wave: 1,
        tide: { key: "low", name: { zh_CN: "干潮" } },
        event: null,
        golden_quota: 25,
        golden_delivered: 34,
        golden_appearances: 50,
      },
      {
        wave: 2,
        tide: { key: "normal", name: { zh_CN: "普通" } },
        event: { key: "fog", name: { zh_CN: "雾" } },
        golden_quota: 28,
        golden_delivered: 38,
        golden_appearances: 55,
      },
      {
        wave: 3,
        tide: { key: "high", name: { zh_CN: "满潮" } },
        event: null,
        golden_quota: 30,
        golden_delivered: 36,
        golden_appearances: 52,
      },
    ],
    players: [
      {
        name: "阿鱿",
        me: true,
        species: { key: "octoling" },
        nameplate: { background: { id: 2303 } },
        badges: [{ id: 5220000 }, null, { id: 5230000 }],
        weapons: [
          { key: "sshooter", name: { zh_CN: "斯普拉射击枪" } },
          { key: "roller", name: { zh_CN: "斯普拉滚筒" } },
        ],
        golden_eggs: 32,
        golden_assist: 9,
        power_eggs: 980,
        rescue: 4,
        rescued: 1,
        defeat_boss: 14,
        disconnected: false,
      },
      {
        name: "队友B",
        me: false,
        weapons: [{ key: "charger", name: { zh_CN: "斯普拉蓄力狙击枪" } }],
        golden_eggs: 26,
        golden_assist: 6,
        power_eggs: 820,
        rescue: 2,
        rescued: 2,
        defeat_boss: 11,
        disconnected: false,
      },
    ],
    bosses: {
      steelhead: {
        boss: { key: "steelhead", name: { zh_CN: "炸弹鱼" } },
        appearances: 5,
        defeated: 5,
        defeated_by_me: 2,
      },
      flyfish: {
        boss: { key: "flyfish", name: { zh_CN: "垫肩飞鱼" } },
        appearances: 4,
        defeated: 3,
        defeated_by_me: 1,
      },
    },
    ...overrides,
  };
}

function s3siCoopSample(overrides: Record<string, unknown> = {}) {
  return {
    type: "COOP",
    s3siVersion: "0.6.2",
    data: {
      type: "CoopInfo",
      detail: {
        id: btoa("CoopHistoryDetail-u-sal123:" + coopDetailSuffix),
        playedTime: "2026-03-02T14:30:00Z",
        rule: "REGULAR",
        coopStage: { name: "新卷堡" },
        dangerRate: 1.855,
        afterGrade: { name: "传说" },
        afterGradePoint: 140,
        resultWave: 0,
        bossResult: {
          boss: { name: "横纲" },
          hasDefeatBoss: true,
        },
        scale: { bronze: 9, silver: 2, gold: 1 },
        waveResults: [
          {
            waveNumber: 1,
            waterLevel: 0,
            eventWave: null,
            deliverNorm: 25,
            teamDeliverCount: 35,
            goldenPopCount: 48,
          },
          {
            waveNumber: 2,
            waterLevel: 1,
            eventWave: { name: "雾" },
            deliverNorm: 28,
            teamDeliverCount: 40,
            goldenPopCount: 54,
          },
          {
            waveNumber: 3,
            waterLevel: 2,
            eventWave: null,
            deliverNorm: 30,
            teamDeliverCount: 37,
            goldenPopCount: 51,
          },
        ],
        myResult: {
          player: {
            name: "阿鱿",
            species: "INKLING",
            nameplate: {
              background: { id: btoa("NameplateBackground-2101") },
              badges: [null, { id: btoa("Badge-5000070") }],
            },
          },
          weapons: [{ name: "斯普拉射击枪" }, { name: "斯普拉滚筒" }],
          goldenDeliverCount: 33,
          goldenAssistCount: 8,
          deliverCount: 1010,
          rescueCount: 3,
          rescuedCount: 1,
          defeatEnemyCount: 15,
        },
        memberResults: [
          {
            player: {
              name: "队友C",
              species: "OCTOLING",
              nameplate: { background: { id: "2303" } },
            },
            weapons: [{ name: "斯普拉蓄力狙击枪" }],
            goldenDeliverCount: 28,
            goldenAssistCount: 5,
            deliverCount: 890,
            rescueCount: 2,
            rescuedCount: 0,
            defeatEnemyCount: 10,
          },
        ],
        enemyResults: [
          {
            enemy: { name: "炸弹鱼" },
            popCount: 6,
            teamDefeatCount: 5,
            defeatCount: 3,
          },
        ],
        ...overrides,
      },
    },
  };
}

test("打工列表按波次保留本人的重复武器和空位", () => {
  const mate = { name: "队友", weapons: ["滚筒"] };
  const me = { name: "我", me: true, weapons: ["射击枪", "", "射击枪", "弓"] };
  const shift = {
    id: "shift",
    source: "test",
    stage: "新卷堡",
    rule: "regular" as const,
    suppliedWeapons: ["滚筒", "水桶"],
    players: [mate, me],
  };
  const waves = [1, 2, 3, 4, 5].map((num) => ({ num }));
  const three = ["射击枪", "", "射击枪"];
  assert.deepEqual(coopWaveWeapons(shift), three);
  assert.deepEqual(coopWaveWeapons({ ...shift, waves: [] }), three);
  assert.deepEqual(coopWaveWeapons({ ...shift, waves: waves.slice(0, 1) }), [
    "射击枪",
  ]);
  assert.deepEqual(coopWaveWeapons({ ...shift, waves }), [...me.weapons, ""]);
  assert.deepEqual(coopWaveWeapons({ ...shift, players: [mate] }), [
    "",
    "",
    "",
  ]);
});

test("format detectors and rule/tide helpers distinguish coop from VS", () => {
  assert.equal(coopRuleName("regular"), "平时的打工");
  assert.equal(coopRuleName("big_run"), "大型跑");
  assert.equal(coopRuleName("eggstra_work"), "团队打工竞赛");
  assert.equal(coopTideName("low"), "干潮");
  assert.equal(coopTideName("normal"), "普通");
  assert.equal(coopTideName("high"), "满潮");
  assert.equal(coopTideName("mystery"), "mystery");

  assert.ok(isStatInkCoop([statInkCoopSample()]));
  assert.ok(isStatInkCoop(statInkCoopSample()));
  assert.ok(!isStatInkCoop([]));
  assert.ok(
    !isStatInkCoop([{ id: 1, our_team_members: [], their_team_members: [] }]),
  );
  assert.ok(!isStatInkCoop(s3siCoopSample()));

  assert.ok(isSplatNetCoop(s3siCoopSample()));
  assert.ok(isSplatNetCoop([s3siCoopSample()]));
  assert.ok(!isSplatNetCoop({ type: "VS", data: { type: "VsInfo" } }));
  assert.ok(!isSplatNetCoop(statInkCoopSample()));
});

test("parseStatInkCoop parses regular, big run, eggstra work, bosses map/array, and isolates invalid items", () => {
  const { rows, errors } = parseStatInkCoop([
    statInkCoopSample(),
    statInkCoopSample({
      id: "coop-bigrun",
      stage: null,
      big_stage: { key: "wahoo", name: { zh_CN: "醋饭海洋世界" } },
      big_run: true,
      title_exp_before: 100,
      title_exp_after: 80,
      clear_waves: 2,
      fail_reason: { key: "wipe_out", name: { zh_CN: "全灭" } },
      golden_eggs: null,
      king_salmonid: null,
      clear_extra: null,
      bronze_scale: null,
      silver_scale: null,
      gold_scale: null,
      bosses: [
        {
          name: "铁球鱼",
          appearances: 3,
          teamDefeated: 2,
          defeated: 1,
        },
      ],
    }),
    statInkCoopSample({
      id: "coop-eggstra",
      eggstra_work: true,
      clear_waves: 5,
    }),
    { id: "bad-vs", user: { id: 7 }, our_team_members: [] },
    { stage: { key: "sockeye" } },
  ]);

  assert.equal(rows.length, 3);
  assert.equal(errors.length, 2);

  const [reg, big, eggstra] = rows;
  assert.equal(reg.source, "stat.ink");
  assert.equal(reg.sourceId, "coop-101");
  assert.equal(reg.account, "7");
  assert.equal(reg.stage, "新卷堡");
  assert.equal(reg.rule, "regular");
  assert.equal(reg.hazardLevel, 185.5);
  assert.equal(reg.grade, "传说");
  assert.equal(reg.gradePoint, 120);
  assert.equal(reg.gradePointDelta, 20);
  assert.equal(reg.cleared, true);
  assert.equal(reg.clearedWaves, 3);
  assert.equal(reg.goldenEggs, 108);
  assert.equal(reg.powerEggs, 3250);
  assert.equal(reg.king, "横纲");
  assert.equal(reg.kingDefeated, true);
  assert.deepEqual(reg.scales, { bronze: 8, silver: 3, gold: 1 });
  assert.equal(reg.waves?.length, 3);
  assert.equal(reg.waves?.[1].event, "雾");
  assert.equal(reg.players?.[0].me, true);
  assert.equal(reg.players?.[0].species, "OCTOLING");
  assert.deepEqual(reg.players?.[0].nameplate, {
    background: "2303",
    badges: ["5220000", null, "5230000"],
  });
  assert.equal(reg.players?.[1].nameplate, undefined);
  assert.deepEqual(reg.players?.[0].weapons, ["斯普拉射击枪", "斯普拉滚筒"]);
  assert.deepEqual(reg.bosses?.[0], {
    bossKey: "steelhead",
    name: "炸弹鱼",
    appearances: 5,
    teamDefeated: 5,
    defeated: 2,
  });
  assert.equal(reg.extra?.["上传编号"], "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");

  assert.equal(big.stage, "醋饭海洋世界");
  assert.equal(big.rule, "big_run");
  assert.equal(big.cleared, false);
  assert.equal(big.gradePointDelta, -20);
  assert.equal(big.goldenEggs, 34 + 38 + 36);
  assert.equal(big.scales, undefined);
  assert.equal(big.extra?.["失败原因"], "全灭");
  assert.deepEqual(big.bosses?.[0], {
    name: "铁球鱼",
    appearances: 3,
    teamDefeated: 2,
    defeated: 1,
  });

  assert.equal(eggstra.rule, "eggstra_work");
  assert.equal(eggstra.cleared, true);
});

test("SplatNet 危险度只在实际达到上限时为 333%", async () => {
  for (const [dangerRate, percent] of [
    [3.329, 332.9],
    [3.3299, 332.99],
    [3.33, 333],
  ]) {
    const { rows } = await parseSplatNetCoop([s3siCoopSample({ dangerRate })]);
    assert.equal(rows[0].hazardLevel, percent);
  }
});

test("parseSplatNetCoop parses COOP detail and deduplicates cross-source with stat.ink via upload UUID", async () => {
  const { rows, errors } = await parseSplatNetCoop([
    s3siCoopSample(),
    s3siCoopSample({
      id: btoa(
        "CoopHistoryDetail-u-sal123:20260302T150000_44444444-4444-4444-4444-444444444444",
      ),
      rule: "BIG_RUN",
      resultWave: 2,
      bossResult: null,
      scale: null,
    }),
    { type: "VS", data: { type: "VsInfo" } },
  ]);

  assert.equal(rows.length, 2);
  assert.equal(errors.length, 1);

  const [clearShift, failShift] = rows;
  assert.equal(clearShift.source, "SplatNet 3");
  assert.equal(clearShift.account, "splatnet:u-sal123");
  assert.equal(clearShift.sourceId, "splatnet:" + coopDetailSuffix);
  assert.equal(clearShift.hazardLevel, 185.5);
  assert.equal(clearShift.cleared, true);
  assert.equal(clearShift.clearedWaves, 3);
  assert.equal(clearShift.goldenEggs, 35 + 40 + 37);
  assert.equal(clearShift.powerEggs, 1010 + 890);
  assert.equal(clearShift.king, "横纲");
  assert.equal(clearShift.kingDefeated, true);
  assert.deepEqual(clearShift.scales, { bronze: 9, silver: 2, gold: 1 });
  assert.deepEqual(
    clearShift.waves?.map((w) => w.tide),
    ["low", "normal", "high"],
  );
  assert.equal(clearShift.players?.[0].me, true);
  assert.deepEqual(
    clearShift.players?.map((p) => p.species),
    ["INKLING", "OCTOLING"],
  );
  assert.deepEqual(clearShift.players?.[0].nameplate, {
    background: "2101",
    badges: [null, "5000070"],
  });
  assert.equal(clearShift.players?.[1].nameplate?.background, "2303");
  assert.equal(clearShift.bosses?.[0].name, "炸弹鱼");

  const uploadUuid = clearShift.extra?.["上传编号"];
  assert.ok(uploadUuid && /^[a-f0-9-]{36}$/.test(uploadUuid));

  assert.equal(failShift.rule, "big_run");
  assert.equal(failShift.cleared, false);
  assert.equal(failShift.clearedWaves, 1);

  // Cross-source deduplication against stat.ink row sharing the same upload UUID
  const [statRow] = parseStatInkCoop([
    statInkCoopSample({ id: "stat-same", uuid: uploadUuid }),
  ]).rows;
  const crossPlan = planCoopImport([clearShift], [statRow]);
  assert.equal(crossPlan[0].type, "conflict");
  assert.match(crossPlan[0].reason!, /金鲑鱼卵/);
  assert.equal(crossPlan[0].match?.id, clearShift.id);
});

test("commitCoopImport, undoCoopBatch, coopSummary, and backup validation round-trip", () => {
  const { rows } = parseStatInkCoop([
    statInkCoopSample({
      id: "c-1",
      start_at: { time: 1709389800 },
      golden_eggs: 100,
      danger_rate: 160,
      clear_waves: 3,
      bronze_scale: 5,
      silver_scale: 2,
      gold_scale: 0,
    }),
    statInkCoopSample({
      id: "c-2",
      uuid: "11111111-2222-4333-8444-555555555555",
      stage: { key: "gone_fission", name: { zh_CN: "麦年海洋发电所" } },
      start_at: { time: 1709393400 },
      golden_eggs: 130,
      danger_rate: 200,
      clear_waves: 3,
      clear_extra: false,
      bronze_scale: 7,
      silver_scale: 1,
      gold_scale: 1,
    }),
    statInkCoopSample({
      id: "c-3",
      uuid: "22222222-3333-4444-8555-666666666666",
      start_at: { time: 1709386000 },
      golden_eggs: 70,
      danger_rate: 150,
      clear_waves: 2,
      fail_reason: { key: "time_limit" },
      king_salmonid: null,
      clear_extra: null,
      bronze_scale: null,
      silver_scale: null,
      gold_scale: null,
    }),
  ]);

  let profile = blank("打工档案");
  // Old profile without `coops` passes backup validation (backward compatibility)
  assert.doesNotThrow(() => validateBackup(backup(profile)));

  let batch1 = "";
  profile = produce(profile, (d) => {
    const plan = planCoopImport(d.coops ?? [], [rows[0], rows[0], rows[1]]);
    assert.deepEqual(
      plan.map((i) => i.type),
      ["new", "repeat", "new"],
    );
    const res = commitCoopImport(d, plan, "首批打工");
    batch1 = res.batch;
    assert.equal(res.added, 2);
  });

  // Never touches profile.history, sorts descending by time, records coop batch
  assert.equal(profile.history.length, 0);
  assert.equal(profile.coops?.length, 2);
  assert.equal(profile.coops?.[0].sourceId, "c-2");
  assert.equal(profile.coops?.[1].sourceId, "c-1");
  assert.equal(profile.batches[0].kind, "coop");
  assert.equal(profile.batches[0].count, 2);

  // Repeating identical rows produces no new batch
  profile = produce(profile, (d) => {
    const res = commitCoopImport(
      d,
      planCoopImport(d.coops ?? [], [rows[0]]),
      "重复批",
    );
    assert.equal(res.added, 0);
    assert.equal(res.batch, "");
  });
  assert.equal(profile.batches.length, 1);

  // Add second batch
  profile = produce(profile, (d) => {
    commitCoopImport(d, planCoopImport(d.coops ?? [], [rows[2]]), "第二批");
  });
  assert.equal(profile.coops?.length, 3);

  // Summary calculation
  const sum = coopSummary(profile.coops!);
  assert.equal(sum.total, 3);
  assert.equal(sum.cleared, 2);
  assert.ok(Math.abs(sum.clearRate - 2 / 3) < 1e-9);
  assert.equal(sum.avgGolden, 100);
  assert.equal(sum.maxGolden, 130);
  assert.equal(sum.avgHazard, 170);
  assert.equal(sum.kingSeen, 2);
  assert.equal(sum.kingDefeated, 1);
  assert.deepEqual(sum.scales, { bronze: 12, silver: 3, gold: 1 });
  assert.equal(sum.stages[0].stage, "新卷堡");
  assert.equal(sum.stages[0].total, 2);
  assert.equal(sum.stages[0].cleared, 1);
  assert.equal(sum.stages[0].avgGolden, 85);

  // Empty summary
  assert.deepEqual(coopSummary([]), {
    total: 0,
    cleared: 0,
    known: 0,
    clearRate: 0,
    avgGolden: null,
    maxGolden: null,
    avgHazard: null,
    kingSeen: 0,
    kingKnown: 0,
    hasScaleRecord: false,
    kingDefeated: 0,
    scales: { bronze: 0, silver: 0, gold: 0 },
    stages: [],
  });

  // Backup round-trip with coops
  const restored = restore(backup(profile));
  assert.equal(restored.coops?.length, 3);
  assert.equal(restored.batches[0].kind, "coop");

  // Reject dangling coop.batch reference
  const badBatch = structuredClone(profile);
  badBatch.coops![0].batch = "missing-batch";
  assert.throws(() => validateBackup(backup(badBatch)), /备份结构/);

  // Undo first batch removes only its shifts & batch record
  const afterUndo = produce(profile, (d) => {
    const removed = undoCoopBatch(d, batch1);
    assert.equal(removed, 2);
  });
  assert.equal(afterUndo.coops?.length, 1);
  assert.equal(afterUndo.coops?.[0].sourceId, "c-3");
  assert.equal(afterUndo.batches.length, 1);
  assert.doesNotThrow(() => validateBackup(backup(afterUndo)));
});

test("readStatInkCoop supports incremental early-stop and uuid-list matching", async () => {
  const existing = parseStatInkCoop(
    Array.from({ length: 98 }, (_, i) =>
      statInkCoopSample({
        id: "old-" + i,
        uuid: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      }),
    ),
  ).rows;

  const page1 = [
    statInkCoopSample({
      id: "new-1",
      uuid: "10000000-0000-4000-8000-000000000001",
    }),
    statInkCoopSample({
      id: "new-2",
      uuid: "10000000-0000-4000-8000-000000000002",
    }),
    ...Array.from({ length: 98 }, (_, i) =>
      statInkCoopSample({
        id: "old-" + i,
        uuid: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      }),
    ),
  ];

  const requests: Array<{ path: string; authorized: boolean }> = [];
  const res = await readStatInkCoop(
    "https://stat.ink/@salmoner/salmon3",
    1,
    5,
    false,
    existing,
    async (path, authorized) => {
      requests.push({ path, authorized });
      if (path === "/@salmoner/salmon3.json?page=1") return page1;
      throw Error("should not fetch page 2 when stopped early");
    },
    () => {},
    { consecutiveStop: 5 },
  );

  assert.equal(requests.length, 1);
  assert.equal(requests[0].authorized, false);
  assert.equal(res.pagesRead, 1);
  assert.equal(res.stoppedEarly, true);
  assert.equal(res.parsed.errors.length, 0);
  const plan = planCoopImport(existing, res.parsed.rows);
  assert.equal(plan.filter((i) => i.type === "new").length, 2);

  // uuid-list matching mode
  const uuidRequests: Array<{ path: string; authorized: boolean }> = [];
  const matched = await readStatInkCoop(
    "@salmoner",
    1,
    "auto",
    true,
    [],
    async (path, authorized) => {
      uuidRequests.push({ path, authorized });
      if (path === "/api/v3/salmon/uuid-list")
        return ["10000000-0000-4000-8000-000000000002"];
      if (path === "/@salmoner/salmon3.json?page=1") return page1.slice(0, 5);
      throw Error("unexpected request " + path);
    },
    () => {},
  );
  assert.deepEqual(uuidRequests, [
    { path: "/api/v3/salmon/uuid-list", authorized: true },
    { path: "/@salmoner/salmon3.json?page=1", authorized: false },
  ]);
  assert.equal(matched.parsed.rows.length, 1);
  assert.equal(matched.parsed.rows[0].sourceId, "new-2");
});

test("录像与头目鲑鱼血量独立于对战区间，未记录、零和部分记录可区分", () => {
  const profile = blank("打工复盘");
  const { rows } = parseStatInkCoop([statInkCoopSample()]);
  const single = rows[0];
  const trio = { ...single, id: "trio", sourceId: "trio", king: "头目联合" };
  profile.coops = [single, trio];
  profile.media.push({
    id: "video",
    kind: "video",
    name: "录像",
    duration: 300,
    links: [],
    marks: [],
  });
  assert.deepEqual(recordedHealth(single), []);
  single.recording = { mediaId: "video" };
  assert.deepEqual(recordedHealth(single), []);
  single.recording.kingHp = { 横纲: 100 };
  trio.recording = {
    mediaId: "video",
    time: 0,
    kingHp: { 横纲: 0, 巨颚: 27.5 },
  };
  const copy = restore(backup(profile));
  const linked = shiftsByVideo(copy.coops).get("video")!;
  assert.equal(linked.length, 2);
  assert.equal(linked[1].recording?.time, 0);
  assert.deepEqual(recordedHealth(linked[0]), [{ name: "横纲", percent: 100 }]);
  assert.deepEqual(recordedHealth(linked[1]), [
    { name: "横纲", percent: 0 },
    { name: "巨颚", percent: 27.5 },
  ]);
  assert.deepEqual(copy.media[0].links, []);
  const repeated = planCoopImport(copy.coops!, rows);
  assert.equal(repeated[0].type, "repeat");
  assert.equal(commitCoopImport(copy, repeated, "重复导入").added, 0);
  assert.deepEqual(copy.coops![0].recording, single.recording);
  detachRecording(copy, "video");
  copy.media = [];
  assert.equal(shiftsByVideo(copy.coops).size, 0);
  assert.deepEqual(recordedHealth(copy.coops![1]), []);
  assert.doesNotThrow(() => validateBackup(backup(copy)));
});

test("备份校验拒绝无录像、非本场头目和越界血量", () => {
  const p = blank("打工");
  const shift = parseStatInkCoop([statInkCoopSample()]).rows[0];
  p.coops = [shift];
  p.media = [
    { id: "clip", kind: "video", name: "录像", marks: [], links: [] },
    { id: "picture", kind: "image", name: "截图", marks: [], links: [] },
  ];
  for (const recording of [
    { mediaId: "removed" },
    { mediaId: "picture" },
    { mediaId: "clip", time: -1 },
    { mediaId: "clip", kingHp: { 横纲: 101 } },
    { mediaId: "clip", kingHp: { 横纲: -0.1 } },
    { mediaId: "clip", kingHp: { 辰龙: 50 } },
  ]) {
    Object.assign(shift, { recording });
    assert.throws(() => validateBackup(backup(p)), /备份结构/);
  }
  // M9: removing the builtin plugin must not weaken legacy kingHp validation.
  try {
    setRemovedBuiltins(["splatoon3"]);
    Object.assign(shift, { recording: { mediaId: "clip", kingHp: { 辰龙: 50 } } });
    assert.throws(() => validateBackup(backup(p)), /备份结构/);
  } finally {
    setRemovedBuiltins([]);
  }
});

test("incremental scan finishes the current page after a known streak", async () => {
  const data = Array.from({ length: 6 }, (_, i) =>
    statInkCoopSample({ id: "row" + i, uuid: null }),
  );
  const known = parseStatInkCoop(data.slice(0, 5)).rows;
  const result = await readStatInkCoop(
    "salmoner",
    1,
    "auto",
    false,
    known,
    async () => data,
    () => {},
  );
  assert.equal(result.parsed.rows[5].sourceId, "row5");
});
test("public shift history preserves pages on failure without UUID filtering", async () => {
  const { readCoopBackfill } = await import("../plugins/splatoon3/import/coopImport");
  const data = Array.from({ length: 100 }, (_, i) =>
    statInkCoopSample({ id: "row" + i, uuid: null }),
  );
  const result = await readCoopBackfill(
    "salmoner",
    1,
    5,
    async (path, auth) => {
      assert.equal(auth, false);
      if (path.endsWith("salmon3.json?page=1")) return data;
      throw Error("offline");
    },
    () => {},
    { retries: 0 },
  );
  assert.equal(result.failedPage, 2);
  assert.equal(result.parsed.rows.length, 100);
  assert.equal(result.parsed.rows[0].jobPoint, undefined);
});

test("配发栏区分一把随机、全部随机和熊先生印章武器，保留原规则", async () => {
  const parsed = await parseSplatNetCoop([
    s3siCoopSample({ weapons: ["A", "B", "C", { name: "Random" }] }),
    s3siCoopSample({ weapons: Array(4).fill({ name: "随机" }) }),
    s3siCoopSample({ weapons: Array(4).fill({ name: "Random (Rare)" }) }),
    s3siCoopSample({ weapons: Array(4).fill({ name: "随机", id: -2 }) }),
    s3siCoopSample({ rule: "PRIVATE_SCENARIO", weapons: Array(4).fill("?") }),
  ]);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.rows.map(coopMode), [
    "random1",
    "random4",
    "grizzco",
    "grizzco",
    "regular",
  ]);
  const c = parsed.rows[0];
  assert.equal(c.rule, "regular");
  assert.equal(coopMode({ ...c, rule: "big_run" }), "big_run");
  assert.equal(coopMode({ ...c, rule: "eggstra_work" }), "eggstra_work");
  assert.equal(
    coopMode({ ...c, suppliedWeapons: ["", "B", "C", "?"] }),
    "regular",
  );
  const [s] = parseStatInkCoop(
    statInkCoopSample({
      shift: { weapons: ["A", "B", "C", { key: "random" }] },
    }),
  ).rows;
  assert.equal(coopMode(s), "random1");
});

test("公开排班按场地与半开时间区间匹配，缺少轮换信息时兼容旧记录", () => {
  const [row] = parseStatInkCoop(
    statInkCoopSample({
      stage: "漂浮落难船",
      shift: { from: "2023-02-18T08:00Z", to: "2023-02-20T00:00Z" },
    }),
  ).rows;
  assert.equal(coopMode(row), "grizzco");
  assert.equal(coopMode({ ...row, stage: "新卷堡" }), "regular");
  assert.equal(
    coopMode({ ...row, suppliedWeapons: ["A", "B", "C", "D"] }),
    "regular",
  );
  let previous = 0;
  for (const [from, to, stage, mode] of rotations) {
    const start = Date.parse(from),
      end = Date.parse(to);
    assert.ok(previous <= start && start < end);
    previous = end;
    const c = {
      ...row,
      shiftStart: undefined,
      shiftEnd: undefined,
      stage,
      time: start,
    };
    assert.equal(coopMode(c), mode);
    assert.equal(coopMode({ ...c, time: end - 1 }), mode);
    assert.equal(coopMode({ ...c, private: true }), "regular");
  }
  assert.equal(
    coopMode({
      ...row,
      time: row.shiftEnd,
      shiftStart: undefined,
      shiftEnd: undefined,
    }),
    "regular",
  );
});

test("按完整队伍跨波配发推断，不从本人或额外波次的武器猜测", () => {
  const [row] = parseStatInkCoop(statInkCoopSample()).rows;
  const classify = (...weapons: string[][]) =>
    coopMode({
      ...row,
      shiftStart: undefined,
      time: undefined,
      players: weapons.map((w) => ({ name: "队员", weapons: w })),
    });
  const rare = ["Grizzco Roller", "Grizzco Charger"];
  assert.equal(classify(rare), "regular");
  assert.equal(classify(rare, rare, rare, rare), "grizzco");
  assert.equal(classify(["A", "B"], ["B", "C"], ["C", "A"], rare), "random1");
  assert.equal(classify(["A", "B"], ["C", "D"], ["E", "F"], rare), "random4");
  assert.equal(
    classify(...Array(4).fill(["A", "A", "A", "Grizzco Roller"])),
    "regular",
  );
});

test("打工汇总区分实测零值、部分结果和未提供的字段", () => {
  const base = {
    stage: "新卷堡",
    id: "empty",
    rule: "regular",
    source: "演示",
  } as const;
  const missing = coopSummary([base]);
  assert.equal(missing.avgGolden, null);
  assert.equal(missing.stages[0].avgGolden, null);
  assert.equal(missing.maxGolden, null);
  assert.equal(missing.avgHazard, null);
  assert.equal(missing.hasScaleRecord, false);
  const known = coopSummary([
    base,
    {
      ...base,
      id: "zero",
      hazardLevel: 0,
      goldenEggs: 0,
      cleared: false,
      kingDefeated: false,
      scales: { bronze: 0 },
    },
    { ...base, id: "king", king: "横纲" },
  ]);
  assert.equal(known.stages[0].known, 1);
  assert.equal(known.stages[0].avgGolden, 0);
  assert.equal(known.avgGolden, 0);
  assert.equal(known.maxGolden, 0);
  assert.equal(known.avgHazard, 0);
  assert.equal(known.kingSeen, 2);
  assert.equal(known.kingKnown, 1);
  assert.equal(known.kingDefeated, 0);
  assert.equal(known.hasScaleRecord, true);
});

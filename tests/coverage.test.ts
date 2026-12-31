import assert from "node:assert/strict";
import test from "node:test";
import { backup, blank, restore } from "../src/core";
import { parseStatInk, planImport } from "../plugins/splatoon3/import/importer";
import {
  coopSummary,
  parseStatInkCoop,
  parseSplatNetCoop,
  planCoopImport,
  commitCoopImport,
  undoCoopBatch,
} from "../plugins/splatoon3/import/coopImport";

const user = { id: 1 };
const raw = { id: 1, user, clear_waves: 3 };
test("real export keys preserve headgear, tricolor and zero values", () => {
  const [row] = parseStatInk([
    {
      id: 1,
      user,
      result: "win",
      lobby: { key: "regular" },
      rule: { key: "tricolor" },
      our_team_members: [
        {
          rank_in_team: 1,
          signal: 0,
          gears: { headgear: { primary_ability: { key: "comeback" } } },
        },
      ],
      their_team_members: [],
      third_team_percent: 25.2,
      challenge_lose: 0,
    },
  ]).rows;
  assert.equal(row.players?.[0][0].gear?.[0].main, "回归");
  assert.equal(row.players?.[0][0].signal, 0);
  assert.equal(row.third, 25.2);
  assert.equal(row.challengeLosses, 0);
});

test("extra wave outcome, player metadata, rewards and unknown shifts survive backup", () => {
  const profile = blank("test");
  profile.coops = parseStatInkCoop([
    {
      ...raw,
      clear_extra: true,
      job_point: 215,
      job_bonus: 0,
      job_rate: 2.15,
      king_smell: 0,
      shift: { from: "2026-01-01T00:00:00Z" },
      waves: [
        {
          wave: 4,
          danger_rate: 150,
          special_uses: { a: { special: { key: "crab" }, count: 2 } },
        },
      ],
      players: [
        {
          number: "007",
          uniform: { key: "orange" },
          special: { key: "crab" },
          splashtag_title: "title",
        },
      ],
    },
    { ...raw, id: 2, eggstra_work: true },
    { ...raw, id: 3, clear_waves: null },
  ]).rows;
  const [first, second, last] = restore(backup(profile)).coops!;
  assert.deepEqual(first.waves?.[0].specialUses, ["crab", "crab"]);
  assert.equal(first.waves?.[0].cleared, true);
  assert.equal(first.players?.[0].uniform, "orange");
  assert.equal(first.players?.[0].tag, "007");
  assert.equal(first.jobBonus, 0);
  assert.equal(first.jobPoint, 215);
  assert.equal(second.cleared, false);
  assert.equal(last.cleared, undefined);
  assert.equal(coopSummary(profile.coops).clearRate, 0.5);
});

test("mixed accounts are rejected at preview and commit", () => {
  const rows = parseStatInkCoop([raw, { ...raw, id: 2, user: { id: 2 } }]).rows;
  assert.throws(() => planCoopImport([], rows), /多个/);
  const p = blank("test");
  p.coops = [rows[0]];
  assert.throws(
    () => commitCoopImport(p, planCoopImport([], rows.slice(1)), "stale"),
    /账号/,
  );
});

test("both upload IDs enrich a shift, undo keeps later changes and notes", async () => {
  const [local] = (
    await parseSplatNetCoop({
      type: "COOP",
      data: {
        type: "CoopInfo",
        detail: {
          id: btoa(
            "CoopHistoryDetail-abc:20260302T143000_33333333-3333-3333-3333-333333333333",
          ),
          playedTime: "2026-03-02T14:30:00Z",
          resultWave: 0,
          jobScore: 10,
          jobPoint: 120,
        },
      },
    })
  ).rows;
  assert.notEqual(local.extra!["上传编号"], local.extra!["兼容编号"]);
  for (const key of ["上传编号", "兼容编号", "旧版编号"]) {
    const p = blank("test");
    const [first] = parseStatInkCoop({ ...raw, uuid: local.extra![key] }).rows;
    const initial = commitCoopImport(p, planCoopImport([], [first]), "stat");
    p.coops![0].notes = "mine";
    const batch = commitCoopImport(
      p,
      planCoopImport(p.coops!, [local]),
      "file",
    );
    assert.equal(batch.updated, 1);
    assert.equal(p.coops!.length, 1);
    assert.equal(p.coops![0].jobPoint, 120);
    const restored = restore(backup(p));
    assert.equal(planCoopImport(restored.coops!, [local])[0].type, "repeat");
    restored.coops![0].jobScore = 30;
    undoCoopBatch(restored, batch.batch);
    assert.equal(restored.coops![0].jobPoint, undefined);
    assert.equal(restored.coops![0].jobScore, 30);
    undoCoopBatch(restored, initial.batch);
    assert.equal(restored.coops![0].notes, "mine");
    assert.doesNotThrow(() => restore(backup(restored)));
  }
});

test("legacy roster can gain a head slot and nameplate together", () => {
  const [old] = parseStatInk([
    {
      user,
      id: 4,
      result: "win",
      rule: { key: "area" },
      lobby: { key: "xmatch" },
      our_team_members: [
        { name: "A", gears: { clothing: { primary_ability: "x" } } },
      ],
      their_team_members: [],
    },
  ]).rows;
  const next = structuredClone(old);
  next.players![0][0].nameplate = { background: "11" };
  next.players![0][0].gear!.unshift({ slot: "head", main: "y" });
  assert.equal(planImport([old], [next])[0].type, "update");
});

test("re-reading an unknown legacy result removes the false loss reversibly", () => {
  const p = blank("test");
  const [row] = parseStatInkCoop({ id: 9, user, clear_waves: null }).rows;
  p.coops = [{ ...row, cleared: false }];
  const result = commitCoopImport(p, planCoopImport(p.coops, [row]), "reread");
  assert.equal(result.updated, 1);
  assert.equal(coopSummary(p.coops).known, 0);
  const copy = restore(backup(p));
  undoCoopBatch(copy, result.batch);
  assert.equal(copy.coops![0].cleared, false);
  assert.equal(
    planCoopImport([], [row, { ...row, goldenEggs: 1 }])[1].type,
    "repeat",
  );
  assert.equal(
    planCoopImport(
      [],
      [
        { ...row, goldenEggs: 2 },
        { ...row, goldenEggs: 1 },
      ],
    )[1].type,
    "conflict",
  );
});

test("private shifts and grade changes survive reimport, recovery and undo", () => {
  const [row] = parseStatInkCoop({
    ...raw,
    private: true,
    title_before: { key: "a" },
    title_after: { key: "b" },
    title_exp_before: 420,
    title_exp_after: 40,
    players: [{ me: true, name: "M", weapons: ["A", null, "B"] }],
  }).rows;
  assert.equal(row.gradePointDelta, undefined);
  assert.equal(row.gradePointBefore, 420);
  const p = blank("test");
  p.coops = [
    {
      ...row,
      private: undefined,
      gradeBefore: undefined,
      gradePointBefore: undefined,
      gradePointDelta: -380,
      players: [{ name: "M", me: true, weapons: ["A", "B"] }],
    },
  ];
  const result = commitCoopImport(p, planCoopImport(p.coops, [row]), "refresh");
  const shifts = restore(backup(p)).coops!;
  assert.equal(coopSummary(shifts).total, 0);
  assert.equal(coopSummary(shifts, true).known, 1);
  assert.equal(shifts[0].gradePointDelta, undefined);
  assert.deepEqual(shifts[0].players![0].weapons, ["A", "", "B"]);
  assert.equal(planCoopImport(shifts, [row])[0].type, "repeat");
  undoCoopBatch(p, result.batch);
  assert.equal(p.coops[0].gradePointDelta, -380);
  assert.equal(p.coops[0].private, undefined);
});

test("cloud metadata preserves zeroes without importing private data or link parameters", () => {
  const [b] = parseStatInk([
    {
      id: 11,
      user,
      result: "win",
      lobby: { key: "event" },
      rule: { key: "area" },
      our_team_members: [],
      their_team_members: [],
      event: { name: { en_US: "Curling Hurl" } },
      fest_dragon: { key: "10x" },
      conch_clash: { key: "33x" },
      rank_before_exp: -3,
      rank_after_exp: 0,
      cash_before: 0,
      cash_after: 100,
      our_team_inked: 0,
      their_team_inked: 941,
      third_team_inked: 100,
      automated: false,
      period: { period: 21 },
      created_at: { time: 20 },
      user_agent: {
        name: "uploader",
        version: "v1",
        variables: { secret: "SECRET" },
      },
      note: "public",
      private_note: "SECRET",
      link_url: ["https:", "", "example.invalid", "replay?token=SECRET"].join(
        "/",
      ),
    },
  ]).rows;
  assert.deepEqual(
    [
      b.eventName,
      b.festDragon,
      b.conchClash,
      b.rankExpBefore,
      b.rankExpAfter,
      b.cashBefore,
      b.cashAfter,
      b.ourTeamInk,
      b.theirTeamInk,
      b.thirdTeamInk,
    ],
    ["Curling Hurl", "10x", "33x", -3, 0, 0, 100, 0, 941, 100],
  );
  assert.deepEqual(
    [b.sourcePeriod, b.sourceAgent, b.automated, b.sourceCreated, b.sourceNote],
    [21, "uploader v1", false, 20000, "public"],
  );
  assert.ok(b.sourceLink?.endsWith("/replay"));
  const p = blank("cloud");
  p.battles = [b];
  p.coops = parseStatInkCoop({
    ...raw,
    guessed_king_salmonid: { key: "yoko" },
    stage: { key: "dam" },
    note: "public",
    private_note: "SECRET",
    players: [{ weapons: [null, { key: "abc" }] }],
  }).rows;
  const saved = backup(p);
  assert.ok(!JSON.stringify(saved).includes("SECRET"));
  const copy = restore(saved);
  assert.equal(copy.battles[0].cashBefore, 0);
  assert.equal(copy.coops![0].predictedKing, "yoko");
  assert.equal(coopSummary(copy.coops!).kingSeen, 0);
  assert.deepEqual(copy.coops![0].players![0].weaponKeys, ["", "abc"]);
});

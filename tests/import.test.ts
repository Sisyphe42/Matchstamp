import assert from "node:assert/strict";
import test from "node:test";
import { produce } from "immer";
import { backup, blank, restore } from "../src/core";
import {
  parseInput,
  parseStatInk,
  template,
  planImport,
  planWrites,
  previewUndoBatch,
  restoreRevision,
  commitImport,
  undoBatch,
  updateBattle,
} from "../plugins/splatoon3/import/importer";
import type { Profile } from "../src/model";

const team = () =>
  Array.from({ length: 4 }, (_, i) => ({
    name: "Player " + i,
    weapon: { key: "weapon_1" },
    disconnected: false,
  }));
const stub = (id = 1) => ({
  id,
  user: { id: 3 },
  rule: { key: "area" },
  lobby: { key: "bankara_open" },
  result: "win",
  stage: { key: "stage_z", name: { en_US: "Stage Z" } },
  weapon: { key: "weapon_1" },
  our_team_members: team(),
  their_team_members: team(),
  kill: 8,
  kill_or_assist: 11,
  assist: 3,
  start_at: { time: 1700000000 },
  end_at: { time: 1700000223 },
});

test("parse known and unknown fields, reject invalid totals and unidentified sources", () => {
  const { rows, errors } = parseStatInk([
    stub(),
    { ...stub(2), kill: undefined },
    { ...stub(3), kill: undefined, assist: undefined },
    { ...stub(4), kill_or_assist: 1 },
    null,
    { id: 3 },
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((x) => x.kills),
    [8, 8, undefined],
  );
  assert.equal(rows[2].totalKills, 11);
  assert.equal(rows[0].duration, 223);
  assert.equal(rows[0].weapon, "weapon_1");
  assert.equal(rows[0].stage, "Stage Z");
  assert.equal(rows[0].extra?.["地图键"], "stage_z");
  assert.equal(errors.length, 3);
  assert.match(errors[0], /第 4 条/);
  assert.equal(parseInput({ "# season": "a" }).rows.length, 0);
});

test("special queues can be valid, turf ignores KO, excluded rows are kept", () => {
  const dc = stub(4);
  dc.our_team_members[1].disconnected = true;
  const p = parseInput([
    stub(),
    {
      ...stub(2),
      rule: { key: "nawabari" },
      lobby: { key: "event" },
      knockout: false,
    },
    { ...stub(3), third_team_members: team() },
    dc,
    { ...stub(5), result: "draw" },
    { ...stub(6), their_team_members: team().slice(1) },
    {
      ...stub(7),
      their_team_members: team().map((p) => ({ ...p, disconnected: null })),
    },
  ]);
  assert.equal(p.rows.length, 7);
  assert.equal(p.rows[1].ko, undefined);
  assert.deepEqual(
    p.rows.map((r) => r.issue),
    [
      undefined,
      undefined,
      "三队比赛",
      "存在掉线",
      "非常规胜负或胜负未知",
      "成员不齐",
      "成员状态未知",
    ],
  );
});

test("manual input requires explicit confirmation and retains user identity", () => {
  const rows = parseInput({
    ...template,
    battles: [
      template.battles[0],
      { ...template.battles[0], confirmed: false, id: 2 },
    ],
  }).rows;
  assert.equal(rows.length, 2);
  assert(!rows[0].issue);
  assert(rows[1].issue);
  assert.notEqual(rows[0].id, rows[1].id);
  assert.equal(rows[0].sourceId, template.battles[0].id);
});

function imported(): Profile {
  const p = blank("test");
  const input = parseStatInk([stub(), stub(2), stub(2)]).rows;
  return produce(p, (d) => {
    commitImport(d, planImport([], input), "test", {}, "");
  });
}

test("deduplicates by source and account, preserves corrections and newer notes on undo", () => {
  const p = imported();
  assert.equal(p.battles.length, 2);
  const incoming = parseStatInk([
    stub(),
    stub(3),
    { ...stub(3), id: 2, death: 7 },
  ]).rows;
  const plan = planImport(p.battles, incoming);
  assert.deepEqual(
    plan.map((i) => i.type),
    ["repeat", "new", "update"],
  );
  const p2 = produce(p, (d) => {
    commitImport(d, plan, "second", {}, "");
  });
  assert.equal(p2.battles[1].deaths, 7);
  const p3 = produce(p2, (d) => {
    updateBattle(d, { ...p2.battles[1], deaths: 9, notes: "留存" });
  });
  assert.equal(planImport(p3.battles, [incoming[2]])[0].type, "conflict");
  const p4 = produce(p3, (d) => undoBatch(d, p3.batches[0].id));
  assert.equal(p4.battles.length, 2);
  assert.equal(p4.battles[1].deaths, 9);
  const p5 = produce(p4, (d) => undoBatch(d, p4.batches[1].id));
  assert.equal(p5.battles.length, 1);
  assert.equal(p5.battles[0].notes, "留存");
  assert.ok(p5.battles[0].issue);
});

test("cross-source matching requires consent, reimports deduplicate and can be unlinked", () => {
  const p = imported();
  const p1 = produce(p, (d) => {
    d.battles.splice(1, 1);
  });
  const row = {
    ...p1.battles[0],
    id: "manual",
    source: "manual",
    sourceId: "ext",
    deaths: 8,
  };
  const plan = planImport(p1.battles, [row]);
  assert.equal(plan[0].type, "candidate");
  const p2 = produce(p1, (d) => {
    commitImport(d, plan, "merge", { 1: "merge" }, "");
  });
  assert.equal(p2.battles.length, 1);
  assert.equal(planImport(p2.battles, [row])[0].type, "repeat");
  const p3 = produce(p2, (d) => undoBatch(d, p2.batches[0].id));
  assert.equal(planImport(p3.battles, [row])[0].type, "candidate");
});

test("undo import preserves linked media records", () => {
  const p = imported();
  const id = p.battles[1].id;
  const next = produce(p, (d) => {
    d.media.push({
      id: "m",
      name: "m",
      kind: "video",
      marks: [],
      links: [{ battleId: id, start: 3 }],
    });
    undoBatch(d, p.batches[0].id);
  });
  assert.equal(next.battles.length, 1);
  assert.equal(next.battles[0].id, id);
});

test("undo preview predicts each saved outcome and preserves the original profile", () => {
  const rows = parseStatInk([
    { ...stub(), death: 1 },
    { ...stub(2), death: 2 },
    stub(3),
    stub(4),
    stub(5),
  ]).rows;
  const p = produce(imported(), (d) => {
    commitImport(d, planImport(d.battles, rows), "second", {}, "");
    updateBattle(d, { ...d.battles[0], notes: "保留笔记" });
    updateBattle(d, { ...d.battles[1], deaths: 9 });
    updateBattle(d, { ...d.battles[3], favorite: true });
    d.media.push({
      id: "video",
      name: "video",
      kind: "video",
      marks: [],
      links: [{ battleId: d.battles[4].id, start: 0 }],
    });
  });
  const batch = p.batches[0].id;
  const snapshot = structuredClone(p);
  const items = previewUndoBatch(p, batch);
  assert.deepEqual(p, snapshot);
  assert.deepEqual(
    items.map((i) => i.action),
    ["revert", "unchanged", "remove", "keep", "keep"],
  );
  assert.deepEqual(
    items.map((i) => i.linked),
    [false, false, false, false, true],
  );
  assert.equal(items[0].after?.deaths, undefined);
  assert.equal(items[0].after?.notes, "保留笔记");
  assert.equal(items[1].after?.deaths, 9);
  assert.equal(items[2].after, undefined);
  assert.equal(items[3].after?.favorite, true);
  assert.equal(items[4].after?.source, "手录");
  assert.equal(items[4].after?.sourceId, undefined);
  const actual = produce(p, (d) => undoBatch(d, batch));
  for (const item of items) {
    assert.deepEqual(
      actual.battles.find((b) => b.id === item.battle.id),
      item.after,
    );
  }
  assert.deepEqual(actual.media, p.media);
  assert.deepEqual(previewUndoBatch(actual, batch), []);
  assert.deepEqual(previewUndoBatch(actual, "unknown"), []);
});

test("merge preview accounts for earlier choices on the same battle", () => {
  const p = blank("test");
  const original = parseStatInk([stub()]).rows[0];
  p.battles.push(original);
  const plan = planImport(p.battles, [
    { ...original, source: "site-a", deaths: 5 },
    { ...original, source: "site-b", deaths: 4, specials: 7 },
  ]);
  const choices = { 1: "merge", 2: "merge" } as const;
  assert.equal(planWrites(plan, {}).size, 0);
  assert.equal(planWrites(plan, { 2: "merge" }).get(plan[1])?.after.deaths, 4);
  const writes = planWrites(plan, choices);
  assert.equal(writes.get(plan[1])?.before?.deaths, 5);
  assert.equal(writes.get(plan[1])?.after.deaths, 5);
  assert.equal(writes.get(plan[1])?.after.specials, 7);
  assert.equal(original.deaths, undefined);
  commitImport(p, plan, "merge", choices, "");
  assert.deepEqual(p.battles[0], writes.get(plan[1])?.after);
});

test("undo preview folds multiple merges into one result and skips missing battles", () => {
  const p = blank("test");
  const original = parseStatInk([stub()]).rows[0];
  p.battles.push(original);
  const rows = [
    { ...original, source: "site-a", deaths: 5 },
    { ...original, source: "site-b", specials: 7 },
  ];
  const batch = commitImport(
    p,
    planImport(p.battles, rows),
    "merge",
    { 1: "merge", 2: "merge" },
    "",
  );
  assert.equal(p.batches[0].count, 2);
  assert.equal(p.battles[0].deaths, 5);
  assert.equal(p.battles[0].specials, 7);
  const items = previewUndoBatch(p, batch);
  assert.equal(items.length, 1);
  assert.equal(items[0].action, "revert");
  assert.equal(items[0].after?.deaths, undefined);
  assert.equal(items[0].after?.specials, undefined);
  assert.deepEqual(previewUndoBatch({ ...p, battles: [] }, batch), []);
  undoBatch(p, batch);
  assert.deepEqual(p.battles[0], items[0].after);
  assert.equal(planImport(p.battles, rows)[0].type, "candidate");
});

test("restore backed up revisions without resurrecting a withdrawn source", () => {
  const first = imported();
  const p = restore(
    backup(
      produce(first, (d) =>
        updateBattle(d, { ...first.battles[0], title: "变化", notes: "注意" }),
      ),
    ),
  );
  const b = produce(p, (d) => undoBatch(d, p.batches[0].id));
  assert.equal(b.battles.length, 1);
  const row = restoreRevision(b.battles[0], b.history.at(-1)!);
  assert.equal(row.sourceId, undefined);
  assert.equal(row.title, undefined);
  assert.equal(row.notes, "注意");
  assert.ok(row.issue);
});
test("reject contradictory counts on a partial fill and do not refill manual blanks", () => {
  const row = parseStatInk([stub()]).rows[0];
  const old = { ...row, kills: undefined, assists: 1 };
  assert.equal(planImport([old], [row])[0].type, "conflict");
  const edited = { ...row, kills: undefined, extra: { 手改字段: "kills" } };
  assert.equal(planImport([edited], [row])[0].type, "repeat");
});

test("stat.ink profiles reject mixed, mismatched, linked and stale account imports", () => {
  const [one, two] = parseStatInk([
    stub(),
    { ...stub(2), user: { id: 8 } },
  ]).rows;
  assert.throws(() => planImport([], [one, two]), /多个 stat.ink 账号/);
  assert.throws(() => planImport([one], [two]), /账号与当前档案不一致/);
  assert.equal(planImport([one], [one])[0].type, "repeat");
  const p = blank("sample");
  const stale = planImport([], [two]);
  const manual = {
    ...one,
    id: "m",
    source: "手录",
    account: undefined,
    sourceId: undefined,
  };
  p.battles.push(manual);
  commitImport(p, planImport(p.battles, [one]), "merge", { 1: "merge" }, "");
  assert.throws(() => planImport(p.battles, [two]), /独立档案/);
  assert.throws(() => commitImport(p, stale, "stale", {}, ""), /独立档案/);
  assert.equal(p.batches.length, 1);
  assert.equal(planImport(p.battles, [one])[0].type, "repeat");
});
test("a newly confirmed template updates eligibility without overriding local decisions", () => {
  const [old] = parseInput({
    ...template,
    battles: [{ ...template.battles[0], confirmed: false }],
  }).rows;
  const [fresh] = parseInput(template).rows;
  const p = blank("sample");
  p.battles.push({ ...old, notes: "留存" });
  const plan = planImport(p.battles, [fresh]);
  assert.equal(plan[0].type, "update");
  assert.deepEqual(plan[0].fields, ["issue"]);
  commitImport(p, plan, "fill", {}, "");
  assert.equal(p.battles[0].issue, undefined);
  assert.equal(p.battles[0].notes, "留存");
  undoBatch(p, p.batches[0].id);
  assert.equal(p.battles[0].issue, old.issue);
  p.battles[0].extra = { 手改字段: "issue" };
  const extra = { ...fresh, version: "2" };
  commitImport(p, planImport(p.battles, [extra]), "fill", {}, "");
  assert.equal(p.battles[0].issue, old.issue);
  assert.equal(p.battles[0].version, "2");
});
test("identical seats accept missing connection states but not manual edits, reshuffling or contradictions", () => {
  const [old, fresh] = parseStatInk([
    {
      ...stub(),
      their_team_members: team().map((p) => ({ ...p, disconnected: null })),
    },
    stub(),
  ]).rows;
  const p = blank("sample");
  p.battles.push({ ...old, notes: "留存" });
  const plan = planImport(p.battles, [fresh]);
  assert.equal(plan[0].type, "update");
  commitImport(p, plan, "fill", {}, "");
  assert.equal(p.battles[0].issue, undefined);
  assert.equal(p.battles[0].notes, "留存");
  assert.equal(planImport(p.battles, [old])[0].type, "repeat");
  const switched = structuredClone(fresh);
  switched.players![1].reverse();
  assert.equal(planImport([old], [switched])[0].type, "conflict");
  assert.equal(
    planImport([{ ...old, extra: { 手改字段: "players" } }], [fresh])[0].type,
    "conflict",
  );
  const lost = structuredClone(fresh);
  lost.players![1][1].disconnected = true;
  assert.equal(planImport([fresh], [lost])[0].type, "conflict");
  const q = blank("sample");
  q.battles = [old];
  commitImport(q, planImport([old], [lost]), "fill", {}, "");
  assert.equal(q.battles[0].issue, "存在掉线");
});

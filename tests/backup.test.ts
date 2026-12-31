import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { backup, blank, restore } from "../src/core";
import { example, eligible, standard } from "../plugins/splatoon3/model/workspaceCore";
import {
  parseStatInk,
  commitImport,
  planImport,
  updateBattle,
  undoBatch,
} from "../plugins/splatoon3/import/importer";
import type { Profile } from "../src/model";

function sample(): Profile {
  const p = example();
  p.battles.splice(2);
  const battle = p.battles[0];
  p.prefs = {
    scope: {
      kind: "valid",
      fields: { mode: ["area"] },
      period: "n20",
      limit: 20,
    },
    views: [{ name: "收藏", q: { fav: true } }],
    hidden: ["weapons"],
    columns: ["issue"],
    start: "battles",
    gap: 30,
  };
  p.media = [
    {
      id: "vid",
      kind: "video",
      name: "测试",
      links: [
        { battleId: battle.id, start: 0, end: 40, offset: 10 },
        { battleId: p.battles[1].id, start: 40 },
      ],
      marks: [{ id: "one", time: 8, end: 12, title: "返场", tags: ["测试"] }],
    },
  ];
  updateBattle(p, { ...battle, notes: "测试", extra: { 标签: "备注" } });
  return p;
}

test("backups preserve references and metadata, with separate profile identities", () => {
  const p = sample();
  const json = backup(p);
  const a = restore(json),
    b = restore(json);
  assert.notEqual(a.id, p.id);
  assert.notEqual(a.id, b.id);
  assert.deepEqual(a, {
    ...JSON.parse(json).profile,
    id: a.id,
    name: p.name + " · 恢复",
  });
  assert.equal(a.media[0].links[1].battleId, a.battles[1].id);
  assert.equal(a.history[0].after?.notes, "测试");
});

test("reject malformed nested profiles before attempting to use a restored archive", () => {
  for (const patch of [
    { prefs: { scope: { fields: { mode: "area" } } } },
    { prefs: { scope: { fields: { bogus: [] } } } },
    { prefs: { views: [{ name: "bad", q: { kind: "invalid" } }] } },
    { prefs: { start: "constructor" } },
    { prefs: { columns: ["name", 1] } },
    { prefs: { hidden: {} } },
    { prefs: { views: {} } },
    { batches: [{ id: "id", time: 100, count: -1, name: "bad" }] },
    { history: [{ id: "id", time: 100, label: "missing snapshot" }] },
    {
      battles: [
        { ...sample().battles[0], players: [[{ name: {}, weapon: "bad" }]] },
      ],
    },
    { battles: [{ ...sample().battles[0], players: [null] }] },
    { battles: [{ ...sample().battles[0], extra: { ["__proto__"]: "bad" } }] },
    { battles: [{ ...sample().battles[0], extra: { label: [] } }] },
    { media: [{ ...sample().media[0], kind: "unknown" }] },
    {
      media: [
        {
          ...sample().media[0],
          marks: [{ id: "a", time: 1, title: "a", tags: [null] }],
        },
      ],
    },
  ]) {
    const p = sample();
    Object.assign(p, patch);
    assert.throws(() => restore(backup(p)), /备份结构/);
  }
  assert.throws(() =>
    restore(backup(sample()).replace('"version":1,', '"version":99,')),
  );
  assert.throws(() => restore(backup(sample()).slice(0, -1)));
});

test("reject duplicate IDs, broken references and invalid media boundaries", () => {
  const bad: Array<(p: Profile) => void> = [
    (p) => p.battles.push(p.battles[0]),
    (p) => p.media.push(p.media[0]),
    (p) => p.history.push(p.history[0]),
    (p) => p.media[0].marks.push(p.media[0].marks[0]),
    (p) => (p.media[0].links[0].battleId = "missing"),
    (p) => (p.media[0].links[0].end = 0),
    (p) => (p.media[0].links[1].start = 39),
    (p) => (p.media[0].marks[0].end = 3),
    (p) => (p.battles[0].batch = "missing"),
    (p) => (p.history[0].before!.id = "missing"),
    (p) => (p.history[0].after!.id = "missing"),
  ];
  for (const change of bad) {
    const p = sample();
    change(p);
    assert.throws(() => restore(backup(p)), /备份结构/);
  }
});

// Use a local, explicitly opted-in fixture only. Never commit or log player records.
const path = process.env.INK_STAT_INK_FIXTURE;
if (path)
  test("external stat.ink snapshot survives import, backup, restore, repeat and undo", () => {
    const { rows, errors } = parseStatInk(
      JSON.parse(readFileSync(path, "utf8")),
    );
    assert.equal(errors.length, 0);
    const p = blank("sample");
    const batch = commitImport(p, planImport([], rows), "sample", {}, "ok");
    const first = restore(backup(p));
    assert.equal(first.battles.length, 100);
    assert.equal(first.battles.filter(eligible).length, 77);
    assert.equal(
      first.battles.filter((b) => eligible(b) && standard.includes(b.lobby))
        .length,
      36,
    );
    assert.equal(
      planImport(first.battles, rows).filter((r) => r.type === "repeat").length,
      100,
    );
    updateBattle(first, { ...first.battles[0], notes: "keep" });
    undoBatch(first, batch);
    const second = restore(backup(first));
    assert.equal(second.battles.length, 1);
    assert.equal(second.battles[0].notes, "keep");
  });

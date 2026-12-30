import assert from "node:assert/strict";
import test from "node:test";
import { appendField, filterRows, value } from "../src/core";
import { medalCounts } from "../src/medals";
import type { Battle } from "../src/model";

test("medal rank takes precedence over localized titles and unknown names stay ungraded", () => {
  const b = {
    medals: [
      "涂墨点数 No.1",
      "吸墨机 No.1",
      "先泼制人",
      "刷新最佳计数",
      "未收录",
      "最多击倒第一名",
    ],
  } as Battle;
  assert.deepEqual(medalCounts(b), { gold: 3, silver: 2, unknown: 1 });
  b.medalTiers = ["silver", "gold", "gold"];
  assert.deepEqual(medalCounts(b), { gold: 4, silver: 1, unknown: 1 });
});
test("clicking score, notes and linked media keeps each condition independent", () => {
  const sessions = new Map<string, string>();
  const linked = new Set(["b", "c"]);
  const row = {
    id: "b",
    notes: "记录",
    ours: 81,
    theirs: 54,
    scoreUnit: "分",
  } as Battle;
  const rows = [
    row,
    { ...row, id: "a" },
    { ...row, id: "c", notes: "" },
    { ...row, id: "d", theirs: 31 },
  ];
  const score = appendField(
    { kind: "archive" },
    "score",
    value(row, "score", sessions),
  );
  const notes = appendField(
    score,
    "hasNotes",
    value(row, "hasNotes", sessions),
  );
  const media = appendField(
    notes,
    "hasMedia",
    value(row, "hasMedia", sessions, linked),
  );
  assert.deepEqual(filterRows(rows, score, sessions, linked), rows.slice(0, 3));
  assert.deepEqual(filterRows(rows, notes, sessions, linked), rows.slice(0, 2));
  assert.deepEqual(filterRows(rows, media, sessions, linked), [row]);
});

test("adding filters keeps the original scope, unions a field and intersects fields", () => {
  const sessions = new Map<string, string>();
  const b = {
    stage: "A",
    weapon: "W",
    lobby: "event",
    mode: "area",
    medals: ["对战 No.1", "吸墨机 No.1"],
  } as Battle;
  const samples = [
    b,
    { ...b, stage: "B" },
    { ...b, stage: "C" },
    { ...b, weapon: "Q" },
    { ...b, medals: undefined },
  ];
  const original = {
    kind: "archive",
    query: "w",
    fields: { stage: ["A"] },
  } as const;
  const initial = { ...original, fields: { stage: ["A"] } };
  const next = appendField(initial, "stage", "B");
  assert.equal(appendField(next, "stage", "B"), next);
  assert.deepEqual(initial, original);
  const mode = appendField(next, "mode", value(b, "mode", sessions));
  assert.deepEqual(mode.fields?.mode, ["event"]);
  for (const m of ["金徽章", "银徽章", "吸墨机 No.1"]) {
    assert.deepEqual(
      filterRows(samples, appendField(mode, "medals", m), sessions),
      samples.slice(0, 2),
    );
  }
});

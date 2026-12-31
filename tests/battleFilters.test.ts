import assert from "node:assert/strict";
import test from "node:test";
import {
  durationLabel,
  durationOption,
  readDuration,
  specialWeapon,
} from "../plugins/splatoon3/model/battleFacets";
import { sessionIndex } from "../src/core";
import {
  appendField,
  filterRows,
  value,
} from "../plugins/splatoon3/model/workspaceCore";
import { filterOptions } from "../plugins/splatoon3/model/labels";
import { medalCounts } from "../plugins/splatoon3/model/medals";
import type { Battle } from "../src/model";

test("rule and mode filters keep their order across imports without inventing options", () => {
  const rules = [
    "area",
    "yagura",
    "hoko",
    "asari",
    "nawabari",
    "tricolor",
    "event",
  ];
  const modes = [
    "regular",
    "bankara",
    "bankara_challenge",
    "bankara_open",
    "xmatch",
    "event",
    "splatfest",
    "splatfest_open",
    "splatfest_challenge",
    "private",
  ];
  assert.deepEqual(filterOptions("mode", rules.toReversed()), rules);
  assert.deepEqual(filterOptions("lobby", modes.toReversed()), modes);
  assert.deepEqual(filterOptions("mode", ["", "new", "asari", "area"]), [
    "area",
    "asari",
    "new",
    "",
  ]);
  assert.deepEqual(filterOptions("lobby", ["xmatch", "regular"]), [
    "regular",
    "xmatch",
  ]);
  assert.deepEqual(filterOptions("stage", ["B", "A"]), ["B", "A"]);
});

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

test("tricolor filters include the third score and accept old two-team views", () => {
  const sessions = new Map<string, string>();
  const rows = [25.4, 26, 0].map(
    (third) =>
      ({
        mode: "tricolor",
        ours: 25.1,
        theirs: 42.2,
        third,
        scoreUnit: "%",
      }) as Battle,
  );
  const filter = (score: string) =>
    filterRows(rows, { kind: "archive", fields: { score: [score] } }, sessions);
  assert.deepEqual(filter("25.1% : 42.2%"), rows);
  assert.equal(value(rows[0], "score", sessions), "25.1% : 42.2% : 25.4%");
  assert.deepEqual(filter(value(rows[0], "score", sessions)), [rows[0]]);
  assert.deepEqual(filter("25.1% : 42.2% : 0%"), [rows[2]]);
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

test("duration ranges are inclusive, preserve precise views and distinguish blanks", () => {
  const rows = [298, 313, 328, 329, 0, undefined].map(
    (duration) => ({ duration }) as Battle,
  );
  const match = (...options: string[]) =>
    filterRows(
      rows,
      { kind: "archive", fields: { duration: options } },
      new Map(),
    );
  const range = durationOption(313);
  assert.deepEqual(match(range), rows.slice(0, 3));
  assert.deepEqual(match(durationOption(313, 0)), [rows[1]]);
  assert.deepEqual(match("313"), [rows[1]]);
  assert.deepEqual(match(range, "0"), [...rows.slice(0, 3), rows[4]]);
  assert.deepEqual(match(""), [rows[5]]);
  assert.deepEqual(match("0±15"), [rows[4]]);
  assert.equal(durationLabel(5), "00:00 至 00:20");
  assert.equal(readDuration("10±999"), undefined);
  const saved = { fields: { duration: ["313±30"] } };
  assert.equal(appendField(saved, "duration", range), saved);
});

test("a special weapon can be selected independently from its use count", () => {
  const b = {
    weapon: "斯普拉射击枪",
    specials: 3,
    players: [[{ me: true, special: "螃蟹坦克" }]],
  } as Battle;
  const rows = [b, { ...b, specials: 0 }, { ...b, players: undefined }];
  assert.equal(specialWeapon(b), "螃蟹坦克");
  assert.ok(specialWeapon(rows[2]));
  const byName = appendField(
    { kind: "archive" },
    "specialWeapon",
    value(b, "specialWeapon", new Map()),
  );
  assert.deepEqual(filterRows(rows, byName, new Map()), rows.slice(0, 2));
  const byUses = appendField(byName, "specials", "0");
  assert.deepEqual(filterRows(rows, byUses, new Map()), [rows[1]]);
});

test("date and session filters follow the local day, gap and custom session name", () => {
  const rows = [18, 16, 15, 14].map(
    (hour, i) =>
      ({
        id: String(i),
        time: new Date(2026, 8, 12, hour).getTime(),
        duration: 300,
        session: i === 3 ? "约战" : undefined,
      }) as Battle,
  );
  const sessions = sessionIndex(rows, 55);
  const day = appendField(
    { kind: "archive" },
    "time",
    value(rows[1], "time", sessions),
  );
  assert.deepEqual(filterRows(rows, day, sessions), rows);
  const group = appendField(
    day,
    "session",
    value(rows[1], "session", sessions),
  );
  assert.deepEqual(filterRows(rows, group, sessions), rows.slice(1, 3));
  assert.deepEqual(
    filterRows(rows, appendField(day, "session", "约战"), sessions),
    [rows[3]],
  );
});

import assert from "node:assert/strict";
import test from "node:test";
import { blank, sortRows, sessionIndex, publicRows, restore, backup } from "../src/core";
import { eligible, example, filterRows } from "../plugins/splatoon3/model/workspaceCore";
import { applyChanges, changes } from "../src/bulk";
import { replaceParent } from "../src/storage";
import { measure } from "../plugins/splatoon3/model/metrics";
import { readFileSync } from "node:fs";
import { parseStatInk } from "../plugins/splatoon3/import/importer";

test("reject conflicting writes even if local revision catches up", () => {
  const a = { current: "d", rev: 8, commit: "other", profiles: [] };
  const b = { ...a, commit: "local" };
  assert.throws(() => replaceParent(a, b, { ...b, rev: 9 }));
  assert.deepEqual(replaceParent(a, a, b), b);
});
test("undo modifies only the batch field and respects later edits", () => {
  const b = example().battles[1];
  const batch = changes([b], "favorite", "");
  applyChanges([b], batch);
  b.tags = ["later"];
  applyChanges([b], batch, true);
  assert.deepEqual(b.tags, ["later"]);
  assert.equal(b.favorite, false);
  const next = changes([b], "tags", "batch");
  applyChanges([b], next);
  b.tags!.push("new");
  applyChanges([b], next, true);
  assert.deepEqual(b.tags, ["later", "batch", "new"]);
});
test("latest 20 with losses differs from last 20 losses; unknown time not today", () => {
  const p = example(),
    rows = sortRows(p.battles),
    s = sessionIndex(rows, 30);
  const recent = filterRows(rows, { limit: 20 }, s);
  assert.equal(recent.filter((b) => b.result === "lose").length, 7);
  assert.equal(
    filterRows(rows, { fields: { result: ["lose"] }, limit: 20 }, s).length,
    20,
  );
  const unknown = { ...rows[0], time: undefined };
  assert.equal(filterRows([unknown], { period: "today" }, s).length, 0);
  assert.equal(filterRows(rows, { period: "session" }, s).length, 20);
});
test("shareable summaries omit notes, media, player and source identities", () => {
  const p = example();
  p.battles[0].account = "private-id";
  p.battles[0].notes = "private-note";
  const share = JSON.stringify(publicRows(p.battles));
  assert.doesNotMatch(
    share,
    /private-id|private-note|players|sourceId|account|notes/,
  );
  assert.equal(restore(backup(p)).battles[0].notes, "private-note");
});
const fixture = process.env.INK_STAT_INK_FIXTURE;
if (fixture)
  test("open queue drilldown and per minute arithmetic match product example", () => {
    const rows = sortRows(
      parseStatInk(JSON.parse(readFileSync(fixture, "utf8"))).rows,
    );
    const s = sessionIndex(rows, 30);
    const open = filterRows(
      rows,
      { kind: "valid", fields: { lobby: ["bankara_open"] } },
      s,
    );
    const zone = open.filter((b) => b.mode === "area");
    const ko = zone.filter((b) => b.ko);
    assert.deepEqual(
      [
        rows.length,
        rows.filter(eligible).length,
        open.length,
        zone.length,
        ko.length,
        ko.filter((b) => b.result === "lose").length,
      ],
      [100, 77, 32, 16, 14, 8],
    );
    assert.equal(measure(open, "kills").text, "1.52");
    assert.equal(measure(zone, "kills").text, "1.91");
  });

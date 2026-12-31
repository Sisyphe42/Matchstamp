import { test } from "node:test";
import assert from "node:assert/strict";
import { backup, restore } from "../src/core";
import { example } from "../plugins/splatoon3/model/workspaceCore";
import { removeRecord } from "../src/genericCore";
import { linkError } from "../src/mediaCore";
import {
  suggestions,
  highlightSignals,
  saveHighlight,
  savedClips,
  reelFor,
  recordFor,
  removeHighlight,
  highlightError,
} from "../src/highlights";
import type { Media } from "../src/model";

function sample() {
  const p = example();
  const [a, b] = p.battles;
  const m: Media = {
    kind: "video",
    id: "v",
    name: "录像",
    duration: 33,
    links: [
      { battleId: a.id, start: 0, end: 15 },
      { battleId: b.id, start: 15, end: 28 },
    ],
    marks: [
      { id: "first", time: 1, title: "前压" },
      { id: "mid", time: 15, title: "第二局" },
    ],
    highlightSignals: highlightSignals({
      events: [0, 5, 5, 10, 27, 32, 33].map((time) => ({
        time,
        kind: "kill",
        title: "击杀",
        evidence: "提示条",
      })),
      graphs: [23],
    }),
  };
  p.media = [m];
  return { p, m, a, b };
}

test("clamp at half-open match boundaries, combine evidence and keep manual ranges", () => {
  const { p, m, a, b } = sample();
  const original = JSON.stringify(m);
  const items = suggestions(p, m);
  assert.deepEqual(
    items.map((h) => [h.start, h.end]),
    [
      [0, 15],
      [15, 28],
      [28, 33],
    ],
  );
  assert.deepEqual(
    items.map((h) => h.triggers.map((t) => t.time)),
    [[0, 1, 5, 10], [15, 23, 27], [32]],
  );
  assert.deepEqual(
    items.map((highlight) => recordFor({ media: m, highlight })),
    [a.id, b.id, undefined],
  );
  assert.equal(JSON.stringify(m), original);
  m.highlightSignals = [];
  m.marks[0].end = 2;
  assert.equal(suggestions(p, m)[0].end, 2);
  m.duration = undefined;
  assert.deepEqual(suggestions(p, m), []);
});

test("preserve decisions, notes, trigger times and order on re-scan, restore and missing files", () => {
  const { p, m, b } = sample();
  const [first, second, third] = suggestions(p, m);
  const x = saveHighlight(m, {
    ...first,
    state: "accepted",
    start: 2,
    title: "改名",
    noteBattleId: b.id,
    notes: "保留",
    favorite: true,
    tags: ["一"],
  });
  saveHighlight(m, { ...second, state: "ignored" });
  const y = saveHighlight(m, { ...third, state: "accepted" });
  p.highlightReel = [x.id, y.id];
  assert.deepEqual(suggestions(p, m), []);
  assert.match(linkError(m, { battleId: b.id, start: 29 })!, /截断/);
  m.duration = 4;
  const copy = restore(backup(p));
  assert.notEqual(copy.id, p.id);
  assert.deepEqual(
    reelFor(copy).map((row) => row.highlight.title),
    ["改名", "击杀"],
  );
  assert.equal(reelFor(copy)[0].highlight.triggers[0].time, 0);
  assert.equal(reelFor(copy)[0].highlight.notes, "保留");
  assert.match(highlightError(copy.media[0], x)!, /超出/);
  removeRecord(copy, b.id);
  assert.equal(reelFor(copy)[0].highlight.noteBattleId, undefined);
  removeHighlight(copy, copy.media[0], x.id);
  assert.deepEqual(copy.highlightReel, [y.id]);
  assert.equal(savedClips(restore(backup(copy))).length, 1);
  assert.equal(copy.media[0].marks.length, 2);
  assert.equal(copy.media[0].highlightSignals?.length, 8);
});

test("keep AI evidence separate from deterministic triggers and pending until confirmed", () => {
  const { p, m } = sample();
  p.aiReviews = [
    {
      id: "r",
      source: "builtin",
      target: "media",
      targetId: m.id,
      createdAt: 1,
      title: "AI",
      text: "建议",
      time: 3,
    },
  ];
  m.marks.push({ id: "external:test", title: "外部", time: 1 });
  const ai = suggestions(p, m).filter((h) => h.source !== "local");
  assert.deepEqual(
    ai.map((h) => [h.state, h.source]),
    [
      ["pending", "external"],
      ["pending", "builtin"],
    ],
  );
  assert.equal(savedClips(p).length, 0);
  saveHighlight(m, { ...ai[1], state: "accepted" });
  assert.equal(
    suggestions(p, m).some((h) => h.source === "builtin"),
    false,
  );
  assert.equal(p.aiReviews[0].text, "建议");
});

test("accept legacy profiles and reject dangling, duplicate and malformed highlights", () => {
  assert.equal(restore(backup(example())).highlightReel, undefined);
  const { p, m } = sample();
  const x = saveHighlight(m, { ...suggestions(p, m)[0], state: "accepted" });
  for (const invalid of [
    { end: x.start },
    { start: -1 },
    { triggers: [] },
    { noteBattleId: "missing" },
    { triggers: [{ ...x.triggers[0], time: -1 }] },
    { path: "unexpected" },
  ]) {
    m.highlights = [{ ...x, ...invalid }];
    assert.throws(() => restore(backup(p)), /备份/);
  }
  m.highlights = [x, x];
  assert.throws(() => restore(backup(p)), /备份/);
  m.highlights = [x];
  for (const list of [[x.id, x.id], ["missing"]]) {
    p.highlightReel = list;
    assert.throws(() => restore(backup(p)), /备份/);
  }
});

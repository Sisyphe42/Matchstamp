import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clock,
  parseClock,
  gameTimeAt,
  videoTimes,
  segmentError,
  clipError,
  clipList,
  createMark,
  suggestClip,
  fingerprint,
  mediaKey,
} from "../src/mediaCore";
import type { Media } from "../src/model";

const links = [
  { battleId: "a", start: 10, end: 30, offset: 0 },
  { battleId: "b", start: 30, end: 50 },
  { battleId: "a", start: 55, end: 60, offset: 8 },
];

test("video and match time are separate, even with gaps, rewinds and exact edges", () => {
  assert.equal(gameTimeAt(links, 10), 0);
  assert.equal(gameTimeAt(links, 30), undefined);
  assert.equal(gameTimeAt(links, 54), undefined);
  assert.equal(gameTimeAt(links, 55), 8);
  assert.equal(gameTimeAt(links, 60), undefined);
  assert.deepEqual(videoTimes(links, "a", 10), [20, 57]);
  assert.deepEqual(videoTimes(links, "b", 10), []);
  assert.deepEqual(videoTimes(links, "a", 20), []);
  assert.deepEqual(
    videoTimes(
      [{ battleId: "x", start: parseClock("12:30"), offset: 0 }],
      "x",
      parseClock("02:44"),
    ),
    [parseClock("15:14")],
  );
});
test("time inputs retain milliseconds and reject invalid syntax", () => {
  assert.equal(clock(parseClock("1:05:30.125")), "65:30.125");
  assert.equal(clock(parseClock("08：03")), "08:03");
  assert.equal(clock(59.99999), "01:00");
  for (const bad of [
    "",
    "60:60",
    ":::",
    "-2",
    "1:5.1:2",
    "NaN",
    "5m",
    "Infinity",
  ])
    assert.ok(Number.isNaN(parseClock(bad)));
});
test("clip presets stay in the same scene and manual clips cannot cross scenes", () => {
  assert.deepEqual(suggestClip(28, links, 60), { start: 20, end: 30 });
  assert.deepEqual(suggestClip(30, links, 60), { start: 30, end: 35 });
  assert.deepEqual(suggestClip(53, links, 60), { start: 50, end: 55 });
  assert.deepEqual(suggestClip(58, links, 60), { start: 55, end: 60 });
  assert.ok(clipError({ start: 28, end: 31 }, links));
  assert.ok(clipError({ start: 31, end: 30 }, links));
  assert.ok(clipError({ start: 60 }, links, 60));
  assert.equal(clipError({ start: 30, end: 50 }, links, 60), undefined);
  assert.equal(
    segmentError({ battleId: "x", start: 0, end: 10 }, links, 60),
    undefined,
  );
  assert.ok(segmentError({ battleId: "x", start: 0, end: 11 }, links, 60));
  assert.ok(
    segmentError({ battleId: "x", start: 0, end: 10, offset: -1 }, links, 60),
  );
});
test("marker edits do not duplicate and exported manifests exclude private fields", () => {
  const m: Media = {
    id: "id",
    name: "private",
    kind: "video",
    links,
    notes: "private",
    fingerprint: "private",
    marks: [],
  };
  m.marks = createMark(m, { id: "1", time: 10, title: "ok", notes: "private" });
  m.marks = createMark(m, { ...m.marks[0], time: 12 });
  assert.equal(m.marks.length, 1);
  assert.equal(clipList(m).marks[0].matchTime, 2);
  assert.ok(!JSON.stringify(clipList(m)).includes("private"));
});
test("fingerprint includes content and profile scoped keys cannot collide", async () => {
  assert.notEqual(mediaKey("a/b", "c"), mediaKey("a", "b/c"));
  assert.notEqual(
    await fingerprint(new Blob(["abc"])),
    await fingerprint(new Blob(["cba"])),
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import type { Media } from "../src/model";
import type { Scan } from "../src/VideoScan";
import {
  collectCues,
  cueTime,
  iconPitch,
  placeCues,
} from "../src/reelTimeline";

const media: Media = {
  id: "test",
  kind: "video",
  name: "test.mp4",
  duration: 10,
  marks: [
    { id: "one", time: 5, title: "书签", notes: "private", tags: ["防守"] },
  ],
  links: [{ battleId: "b", start: 5, end: 7 }],
};
const scan: Scan = {
  width: 848,
  height: 480,
  duration: 10,
  step: 0.5,
  thumbs: [],
  cuts: [{ time: 5, kind: "cut", score: 0.6, label: "切换画面" }],
  events: [{ time: 5, kind: "death", title: "阵亡", evidence: "阵亡提示" }],
  segments: [{ start: 5, end: 9 }],
  graphs: [5],
};

test("同一时刻的六种事件各占一行，共用准确的横坐标", () => {
  const cues = collectCues(media, scan, () => "对局");
  assert.deepEqual(
    cues.map((p) => p.kind),
    ["death", "cut", "graph", "segment", "link", "mark"],
  );
  assert.equal(cueTime(cues[4]), "00:05 – 00:07");
  assert.equal(cues[5].evidence, "#防守");
  assert.ok(!JSON.stringify(cues).includes("private"));
  const { positions, lanes } = placeCues(cues, 10, 424);
  assert.equal(lanes, 6);
  assert.equal(new Set(positions.map((p) => p.lane)).size, 6);
  assert.ok(positions.every((p) => p.x === 212));
});

test("清空扫描后仍保留有效的对局和书签，排除视频范围外的时间", () => {
  const cues = collectCues(
    {
      ...media,
      marks: [
        ...media.marks,
        ...[-1, 10, 0, NaN].map((time) => ({ ...media.marks[0], time })),
      ],
    },
    undefined,
    () => "对局",
  );
  assert.deepEqual(
    cues.map((p) => [p.kind, p.time]),
    [
      ["mark", 0],
      ["link", 5],
      ["mark", 5],
    ],
  );
});

test("密集事件在不同宽度下均按时间排布，同一行图标互不遮挡", () => {
  const cues = collectCues(
    {
      ...media,
      marks: Array.from({ length: 100 }, (_, i) => ({
        ...media.marks[0],
        time: (99 - i) / 10,
      })),
    },
    scan,
    () => "对局",
  );
  for (const width of [280, 360, 820, 1280]) {
    const { positions } = placeCues(cues, 10, width);
    const last = new Map<number, number>();
    assert.equal(positions.length, 105);
    for (const { x, lane } of positions) {
      assert.ok(x >= iconPitch / 2 && x <= width - iconPitch / 2);
      assert.ok(x - (last.get(lane) ?? -Infinity) >= iconPitch - 1e-8);
      last.set(lane, x);
    }
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import type { Media } from "../src/model";
import type { Scan } from "../src/videoAnalysis";
import {
  collectCues,
  adjacentTime,
  cueAt,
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
  events: [{ time: 5, kind: "death", title: "阵亡", evidence: "阵亡提示" }],
  graphs: [5],
};

test("同一时刻的四种事件各占一行，共用准确的横坐标", () => {
  const cues = collectCues(media, scan, () => "对局");
  assert.deepEqual(
    cues.map((p) => p.kind),
    ["death", "graph", "link", "mark"],
  );
  assert.equal(cueTime(cues[2]), "00:05 – 00:07");
  assert.equal(cues[3].evidence, "#防守");
  assert.ok(!JSON.stringify(cues).includes("private"));
  const { positions, lanes } = placeCues(cues, 10, 424);
  assert.equal(lanes, 4);
  assert.equal(new Set(positions.map((p) => p.lane)).size, 4);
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
    assert.equal(positions.length, 103);
    for (const { x, lane } of positions) {
      assert.ok(x >= iconPitch / 2 && x <= width - iconPitch / 2);
      assert.ok(x - (last.get(lane) ?? -Infinity) >= iconPitch - 1e-8);
      last.set(lane, x);
    }
  }
});

test("前后跳转跳过同一时刻的图标，离开事件后可回看最近一次", () => {
  const cues = collectCues(
    media,
    { ...scan, graphs: [0, 4.5, 5, 8] },
    () => "对局",
  );
  assert.equal(cueAt(cues, 4.9), 4.5);
  assert.equal(cueAt(cues, 5), 5);
  assert.equal(cueAt(cues, 6.5), undefined);
  assert.equal(adjacentTime(cues, 5.1, -1), 4.5);
  assert.equal(adjacentTime(cues, 5, 1), 8);
  assert.equal(adjacentTime(cues, 6.5, -1), 5);
  assert.equal(adjacentTime(cues, 0, -1), undefined);
  assert.equal(adjacentTime(cues, 9, 1), undefined);
  assert.equal(adjacentTime([], 0, 1), undefined);
});

test("打工录像时间点与普通书签共用时间轴，保留对战区间", () => {
  const cues = collectCues(media, undefined, () => "对局", [
    { time: 0, label: "鲑坝", title: "打工复盘" },
    { time: 5, label: "新卷堡", title: "打工复盘" },
    { time: 12, label: "超出录像", title: "打工复盘" },
  ]);
  assert.deepEqual(
    cues.map((cue) => [cue.time, cue.title, cue.evidence]),
    [
      [0, "打工复盘", "鲑坝"],
      [5, "关联对局", "对局"],
      [5, "打工复盘", "新卷堡"],
      [5, "书签", "#防守"],
    ],
  );
});

test("AI suggestions remain independent from detections and respect the current file's time range", () => {
  const cues = collectCues(
    media,
    scan,
    () => "对局",
    [],
    [5, 10].map((time) => ({
      id: String(time),
      target: "media",
      targetId: media.id,
      createdAt: 1,
      source: "external",
      title: "退守",
      text: "观察高台",
      time,
    })),
  );
  assert.equal(cues.filter((c) => c.kind === "review").length, 1);
  assert.equal(cues.find((c) => c.kind === "review")?.title, "AI 建议 · 退守");
  assert.equal(media.marks.length, 1);
  assert.equal(scan.events.length, 1);
});

import type { BattleEvent } from "./battleEvents";
import type { Media } from "./model";
import type { Scan } from "./VideoScan";
import { clock } from "./mediaCore";

export type Cue = {
  kind: BattleEvent["kind"] | "cut" | "graph" | "segment" | "mark" | "link";
  time: number;
  end?: number;
  title: string;
  evidence: string;
};

// Include separate signals at the same instant: a cut can coincide with a
// death or a bookmark. Filters on the analysis list must not hide these.
export function collectCues(
  media: Media,
  scan: Scan | undefined,
  battleLabel: (id: string) => string,
): Cue[] {
  const points: Cue[] = [...(scan?.events ?? [])];
  for (const cut of scan?.cuts ?? []) {
    points.push({
      kind: "cut",
      time: cut.time,
      title: cut.kind === "dark" ? "黑场结束" : "画面变化",
      evidence: cut.kind === "dark" ? "黑场结束后重新出现画面" : cut.label,
    });
  }
  for (const time of scan?.graphs ?? []) {
    points.push({
      kind: "graph",
      time,
      title: "疑似回放趋势图",
      evidence: "连续画面符合双队趋势图布局",
    });
  }
  for (const { start, end } of scan?.segments ?? []) {
    points.push({
      kind: "segment",
      time: start,
      end,
      title: "候选区间",
      evidence: "按画面转场划分，尚未确认",
    });
  }
  for (const link of media.links) {
    points.push({
      kind: "link",
      time: link.start,
      end: link.end ?? media.duration,
      title: "关联对局",
      evidence: battleLabel(link.battleId),
    });
  }
  for (const mark of media.marks) {
    points.push({
      kind: "mark",
      time: mark.time,
      end: mark.end,
      title: mark.title || "书签",
      evidence: mark.tags?.length
        ? mark.tags.map((t) => "#" + t).join(" ")
        : mark.end != null
          ? "已标记片段"
          : "手动书签",
    });
  }
  return points
    .filter((p) => p.time >= 0 && p.time < (media.duration ?? 0))
    .sort((a, b) => a.time - b.time);
}

export function cueTime(cue: Cue) {
  return clock(cue.time) + (cue.end != null ? " – " + clock(cue.end) : "");
}

export const iconPitch = 24;

// Interval partitioning: only move vertically so every icon points to its
// exact playback position, including two or more identical timestamps.
export function placeCues(points: Cue[], duration: number, width: number) {
  const last: number[] = [];
  const positions = points.map((point) => {
    const x =
      duration > 0
        ? (point.time / duration) * Math.max(0, width - iconPitch)
        : 0;
    let lane = last.findIndex((prev) => x - prev >= iconPitch);
    if (lane < 0) lane = last.length;
    last[lane] = x;
    return { point, x: x + iconPitch / 2, lane };
  });
  return { positions, lanes: last.length };
}

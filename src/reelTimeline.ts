import { msg } from "./i18n";
import { cueTitle, cueEvidence } from "./highlights";
import type { AiReview, Media } from "./model";
import type { Scan } from "./videoAnalysis";
import { clock, spanError } from "./mediaCore";

export type Cue = {
  kind: Scan["events"][number]["kind"] | "graph" | "mark" | "link" | "review";
  time: number;
  end?: number;
  title: string;
  evidence: string;
};

// Include separate signals at the same instant: a bookmark can coincide with a
// death or a linked match.
export function collectCues(
  media: Media,
  scan: Scan | undefined,
  battleLabel: (id: string) => string,
  reviews: { time: number; label: string; title?: string }[] = [],
  suggestions: AiReview[] = [],
): Cue[] {
  const points: Cue[] = (scan?.events ?? []).map((event) => ({
    ...event,
    title: cueTitle(event),
    evidence: cueEvidence(event),
  }));
  for (const time of scan?.graphs ?? []) {
    points.push({
      kind: "graph",
      time,
      title: msg("疑似回放趋势图"),
      evidence: msg("连续画面符合双队趋势图布局"),
    });
  }
  for (const link of media.links) {
    points.push({
      kind: "link",
      time: link.start,
      end: link.end ?? media.duration,
      title: msg("关联对局"),
      evidence: battleLabel(link.battleId),
    });
  }
  for (const review of reviews) {
    points.push({
      kind: "mark",
      time: review.time,
      title: review.title ?? msg("关联复盘"),
      evidence: review.label,
    });
  }
  for (const review of suggestions) {
    if (
      review.time == null ||
      spanError({ start: review.time, end: review.end }, media.duration)
    )
      continue;
    points.push({
      kind: "review",
      time: review.time,
      end: review.end,
      title: msg("AI 建议 · {0}", review.title),
      evidence: review.text,
    });
  }
  for (const mark of media.marks) {
    points.push({
      kind: "mark",
      time: mark.time,
      end: mark.end,
      title: mark.title || msg("书签"),
      evidence: mark.tags?.length
        ? mark.tags.map((t) => "#" + t).join(" ")
        : mark.end != null
          ? msg("已标记片段")
          : msg("手动书签"),
    });
  }
  return points
    .filter((p) => p.time >= 0 && p.time < (media.duration ?? 0))
    .sort((a, b) => a.time - b.time);
}

export function cueTime(cue: Cue) {
  return clock(cue.time) + (cue.end != null ? " – " + clock(cue.end) : "");
}

// Markers at the same timestamp are a single stop for keyboard navigation.
export function cueAt(cues: Cue[], position: number) {
  const t = cues.findLast((c) => c.time <= position)?.time;
  return t != null && position - t < 1.25 ? t : undefined;
}

export function adjacentTime(cues: Cue[], position: number, direction: -1 | 1) {
  if (direction === 1) return cues.find((c) => c.time > position)?.time;
  const before = cueAt(cues, position) ?? position;
  return cues.findLast((c) => c.time < before)?.time;
}

export const iconPitch = 26;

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

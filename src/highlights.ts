import { msg } from "./i18n";
import type { Highlight, HighlightTrigger, Media, Profile } from "./model";
import { clipError, segmentAt, suggestClip } from "./mediaCore";
import type { Scan } from "./videoAnalysis";

export type Clip = { media: Media; highlight: Highlight };

type CueText = { kind: string; title: string; evidence: string };

export function cueTitle(cue: CueText) {
  if (
    cue.kind === "cut" &&
    (cue.title === "黑场结束" || cue.title === "画面切换")
  )
    return msg(cue.title);
  if (cue.kind === "graph" && cue.title === "疑似回放趋势图")
    return msg(cue.title);
  if (cue.kind === "manual" && cue.title === "手动选取") return msg(cue.title);
  return cue.title;
}

export function cueEvidence({ kind, evidence }: CueText) {
  if (kind === "cut" && evidence === "画面变化线索，需要人工核对")
    return msg(evidence);
  if (kind === "graph" && evidence === "连续画面符合双队趋势图布局")
    return msg(evidence);
  if (kind === "manual" && evidence === "播放器位置") return msg(evidence);
  if (
    kind === "bookmark" &&
    (evidence === "外部 AI 书签" || evidence === "手动书签")
  )
    return msg(evidence);
  return evidence;
}

export function clipTitle(h: Highlight) {
  if (h.state !== "pending" || h.source !== "local") return h.title;
  const cue = h.triggers.find((t) => t.title === h.title);
  return cue ? cueTitle(cue) : h.title;
}

export function highlightSignals(scan: Scan): HighlightTrigger[] {
  const signals: HighlightTrigger[] = [];
  for (const { time, kind, title, evidence } of scan.events) {
    if (
      kind === "kill" ||
      kind === "death" ||
      kind === "result" ||
      kind === "cut"
    )
      signals.push({ time, kind, title, evidence });
  }
  for (const time of scan.graphs)
    signals.push({
      time,
      kind: "graph",
      title: "疑似回放趋势图",
      evidence: "连续画面符合双队趋势图布局",
    });
  return signals;
}

function triggerKey(t: HighlightTrigger) {
  return JSON.stringify([t.kind, t.originId, t.time, t.end]);
}

export function highlightError(
  m: Media,
  range: Pick<Highlight, "start" | "end">,
) {
  if (m.kind !== "video" || !m.duration) return msg("请先连接录像以确认时长");
  return clipError(range, m.links, m.duration);
}

export function recordFor({ media, highlight }: Clip) {
  if (!clipError(highlight, media.links))
    return segmentAt(media.links, highlight.start)?.battleId;
}

// Pending suggestions are a view of the evidence. Only a decision takes a
// snapshot, so re-running detection cannot overwrite an edit or revive a skip.
export function suggestions(
  p: Profile,
  media: Media,
  scan?: Scan,
): Highlight[] {
  const { duration, links, marks } = media;
  if (media.kind !== "video" || !duration) return [];
  const seen = new Set(
    media.highlights?.flatMap((h) => h.triggers.map(triggerKey)),
  );
  const local: Highlight[] = [];
  const ai: Highlight[] = [];
  function add(t: HighlightTrigger, source: Highlight["source"]) {
    const key = triggerKey(t);
    if (
      seen.has(key) ||
      t.time < 0 ||
      t.time >= duration! ||
      !Number.isFinite(t.time)
    )
      return;
    const range =
      t.end == null
        ? suggestClip(t.time, links, duration!)
        : { start: t.time, end: t.end };
    if (clipError(range, links, duration)) return;
    seen.add(key);
    const item: Highlight = {
      id: "draft:" + key,
      source,
      state: "pending",
      ...range,
      title: t.title,
      triggers: [t],
    };
    (source === "local" ? local : ai).push(item);
  }
  for (const t of scan
    ? highlightSignals(scan)
    : (media.highlightSignals ?? []))
    add(t, "local");
  for (const m of marks) {
    const external = m.id.startsWith("external:");
    add(
      {
        kind: "bookmark",
        time: m.time,
        end: m.end,
        originId: m.id,
        title: m.title || msg("书签"),
        evidence: external ? "外部 AI 书签" : "手动书签",
      },
      external ? "external" : "local",
    );
  }
  for (const r of p.aiReviews ?? []) {
    if (r.target !== "media" || r.targetId !== media.id || r.time == null)
      continue;
    add(
      {
        kind: "review",
        time: r.time,
        end: r.end,
        originId: r.id,
        title: r.title,
        evidence: r.text,
      },
      r.source,
    );
  }

  // Adjacent half-open ranges can belong to two different matches.
  const merged: Highlight[] = [];
  for (const h of local.sort((a, b) => a.start - b.start)) {
    const prev = merged.at(-1);
    if (!prev || prev.end <= h.start) merged.push(h);
    else {
      prev.end = Math.max(prev.end, h.end);
      prev.triggers.push(...h.triggers);
      if (h.triggers[0].kind === "bookmark") prev.title = h.title;
    }
  }
  for (const h of merged) h.triggers.sort((a, b) => a.time - b.time);
  return [...merged, ...ai].sort((a, b) => a.start - b.start);
}

export function clipsFor(p: Profile, m: Media, scan?: Scan): Clip[] {
  return [...(m.highlights ?? []), ...suggestions(p, m, scan)].map(
    (highlight) => ({ media: m, highlight }),
  );
}

export function matchesHighlight(
  h: { title?: string; notes?: string; tags?: (string | undefined)[] },
  term: string,
) {
  return [h.title, h.notes, ...(h.tags ?? [])].some((text) =>
    text?.toLowerCase().includes(term),
  );
}

export function savedClips(p: Profile): Clip[] {
  return p.media.flatMap((media) =>
    (media.highlights ?? [])
      .filter((h) => h.state === "accepted")
      .map((highlight) => ({ media, highlight })),
  );
}

export function reelFor(p: Profile): Clip[] {
  const all = new Map(savedClips(p).map((row) => [row.highlight.id, row]));
  return (p.highlightReel ?? []).flatMap((id) => all.get(id) ?? []);
}

export function saveHighlight(media: Media, h: Highlight) {
  const all = (media.highlights ??= []);
  const index = all.findIndex((item) => item.id === h.id);
  const next = {
    ...h,
    id: h.id.startsWith("draft:") ? crypto.randomUUID() : h.id,
    revision: crypto.randomUUID(),
  };
  if (index < 0) all.unshift(next);
  else all[index] = next;
  return next;
}

export function removeHighlight(p: Profile, media: Media, id: string) {
  media.highlights = media.highlights?.filter((h) => h.id !== id);
  if (p.highlightReel)
    p.highlightReel = p.highlightReel.filter((x) => x !== id);
}

export function detachNote(p: Profile, battleId: string) {
  for (const m of p.media)
    for (const h of m.highlights ?? [])
      if (h.noteBattleId === battleId) delete h.noteBattleId;
}

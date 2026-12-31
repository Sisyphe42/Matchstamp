import { gameId } from "../games";
import {
  clipsFor,
  highlightError,
  matchesHighlight,
  recordFor,
  reelFor,
  saveHighlight,
  type Clip,
} from "../highlights";
import {
  clipError,
  createMark,
  gameTimeAt,
  localFiles,
  mediaKey,
} from "../mediaCore";
import type { Highlight, Media, Profile } from "../model";
import { analysisFor } from "../videoAnalysis";
import {
  Access,
  OperationError,
  paginate,
  privateFields,
  requireAccess,
  short,
} from "./access";
import type { Command } from "./protocol";

type Read = Extract<
  Command,
  { action: "list_highlights" | "get_highlight" | "get_highlight_reel" }
>;
export type MarkerWrite = Extract<
  Command,
  {
    action:
      | "suggest_highlight"
      | "update_bookmark"
      | "update_highlight"
      | "set_highlight_reel";
  }
>;

function visible(p: Profile, m: Media, a: Access): Clip[] {
  if (m.kind !== "video") return [];
  const file = localFiles.get(mediaKey(p.id, m.id));
  if (!a.grants.analysis)
    return (m.highlights ?? []).map((highlight) => ({ media: m, highlight }));
  return clipsFor(
    p,
    m,
    file ? analysisFor(file, gameId(p)).snapshot().result : undefined,
  );
}

export function findClip(p: Profile, handle: string, a: Access) {
  const { media, id } = a.child(p, handle, "highlight");
  const clip = visible(p, media, a).find((row) => row.highlight.id === id);
  requireAccess(clip, "高光已变化，请重新查询。");
  return clip;
}

function describe(p: Profile, clip: Clip, a: Access) {
  const { media: m, highlight: h } = clip;
  const handle = a.childHandle("highlight", m, h.id);
  const battle = recordFor(clip);
  const position = p.highlightReel?.indexOf(h.id) ?? -1;
  return {
    handle,
    media: a.handle("media", m.id),
    version: h.state === "accepted" ? a.markerVersion(handle, m, h) : undefined,
    loaded: localFiles.has(mediaKey(p.id, m.id)),
    validRange: !highlightError(m, h),
    source: h.source,
    state: h.state,
    start: h.start,
    end: h.end,
    duration: h.end - h.start,
    favorite: !!h.favorite,
    reelIndex: position >= 0 ? position : undefined,
    record: battle ? a.handle("battle", battle) : undefined,
    matchTime: battle ? gameTimeAt(m.links, h.start) : undefined,
    ...(a.grants.privateText
      ? {
          ...privateFields(h),
          noteRecord: h.noteBattleId
            ? a.handle("battle", h.noteBattleId)
            : undefined,
        }
      : {}),
  };
}

export function readHighlights(p: Profile, cmd: Read, a: Access) {
  requireAccess(a.grants.media && a.grants.highlights, "未授权读取高光片段。");
  if (cmd.action === "get_highlight") {
    const clip = findClip(p, cmd.args.handle, a);
    const { items, ...page } = paginate(clip.highlight.triggers, cmd.args);
    return {
      ...describe(p, clip, a),
      triggers:
        a.grants.analysis || clip.highlight.source !== "local"
          ? {
              ...page,
              items: items.map(
                ({ kind, time, end, title, evidence, originId }) => ({
                  kind,
                  time,
                  end,
                  title: a.grants.privateText ? short(title) : undefined,
                  evidence: a.grants.privateText
                    ? evidence.slice(0, 4000)
                    : undefined,
                  bookmark:
                    kind === "bookmark" &&
                    originId &&
                    clip.media.marks.some((mark) => mark.id === originId)
                      ? a.childHandle("bookmark", clip.media, originId)
                      : undefined,
                }),
              ),
            }
          : undefined,
    };
  }
  if (cmd.action === "get_highlight_reel") {
    const { items, ...page } = paginate(reelFor(p), cmd.args);
    return {
      ...page,
      version: a.version("reel", p.highlightReel ?? []),
      items: items.map((c) => describe(p, c, a)),
    };
  }
  const q = cmd.args;
  requireAccess(
    (!q.tag && !q.query) || a.grants.privateText,
    "未授权名称与笔记，不能筛选标签或搜索文字。",
  );
  requireAccess(
    (q.from ?? 0) <= (q.to ?? Infinity),
    "起始时间不能晚于结束时间。",
  );
  const query = q.query?.toLowerCase();
  const item = q.record ? a.lookup(p, q.record) : undefined;
  requireAccess(item?.kind !== "media", "请指定记录句柄。");
  const rows = (q.media ? [a.media(p, q.media)] : p.media)
    .flatMap((m) =>
      q.state && q.state !== "pending"
        ? (m.highlights ?? []).map((highlight) => ({ media: m, highlight }))
        : visible(p, m, a),
    )
    .filter((clip) => {
      const { highlight: h, media: m } = clip;
      if (query && !matchesHighlight(privateFields(h), query)) return false;
      if (
        item?.kind === "battle" &&
        recordFor(clip) !== item.row.id &&
        !(a.grants.privateText && h.noteBattleId === item.row.id)
      )
        return false;
      if (item?.kind === "coop") {
        const r = item.row.recording;
        if (
          r?.mediaId !== m.id ||
          r.time == null ||
          r.time < h.start ||
          r.time >= h.end
        )
          return false;
      }
      return (
        (!q.state || h.state === q.state) &&
        (!q.source || h.source === q.source) &&
        (q.favorite === undefined || !!h.favorite === q.favorite) &&
        (!q.tag || h.tags?.includes(q.tag)) &&
        h.end > (q.from ?? 0) &&
        h.start <= (q.to ?? Infinity)
      );
    });
  const { items, ...page } = paginate(rows, q);
  return {
    ...page,
    includesDerived: a.grants.analysis,
    items: items.map((c) => describe(p, c, a)),
  };
}

function checkVersion(expected: string, current: string) {
  requireAccess(expected === current, "版本冲突，请重新读取并核对变更。");
}

export function writeMarker(
  p: Profile,
  cmd: MarkerWrite,
  a: Access,
): Record<string, unknown> {
  requireAccess(a.grants.media && a.grants.write, "未授权素材写入。");
  if (cmd.action !== "update_bookmark")
    requireAccess(a.grants.highlights, "未授权高光片段。");
  if (cmd.action === "suggest_highlight") {
    const { handle, key, title, reason, start, end, time = start } = cmd.args;
    const media = a.media(p, handle);
    const id = "external:" + key;
    const trigger = {
      kind: "proposal" as const,
      time,
      title,
      evidence: reason,
    };
    const existing = p.media.find((m) =>
      m.highlights?.some((h) => h.id === id),
    );
    const prev = existing?.highlights?.find((h) => h.id === id);
    if (prev) {
      const t = prev.triggers[0];
      requireAccess(
        existing?.id === media.id &&
          prev.source === "external" &&
          prev.start === start &&
          prev.end === end &&
          t.kind === trigger.kind &&
          t.time === time &&
          t.title === title &&
          t.evidence === reason,
        "该 key 已用于其他内容，或片段已修改。",
      );
      return {
        created: false,
        handle: a.childHandle("highlight", media, id),
        state: prev.state,
      };
    }
    const error = highlightError(media, { start, end });
    if (error) throw new OperationError(error);
    requireAccess(time >= start && time < end, "触发点必须在片段内。");
    const h: Highlight = {
      id,
      source: "external",
      state: "pending",
      start,
      end,
      title,
      triggers: [trigger],
    };
    saveHighlight(media, h);
    return {
      created: true,
      handle: a.childHandle("highlight", media, id),
      state: h.state,
    };
  }
  requireAccess(a.grants.editMarkers, "未授权修改书签与高光。");
  if (cmd.action === "set_highlight_reel") {
    const { version, handles } = cmd.args;
    checkVersion(version, a.version("reel", p.highlightReel ?? []));
    const ids = handles.map((handle) => {
      const { media, id } = a.child(p, handle, "highlight");
      requireAccess(
        media.highlights?.some((h) => h.id === id && h.state === "accepted"),
        "集锦只能包含已收录片段。",
      );
      return id;
    });
    requireAccess(
      new Set(ids).size === ids.length,
      "集锦不能重复添加同一片段。",
    );
    p.highlightReel = ids;
    return { saved: true, total: ids.length, version: a.version("reel", ids) };
  }
  const { handle, version, title, tags } = cmd.args;
  requireAccess(
    a.grants.privateText || (!title && !tags),
    "修改标题或标签需授权名称与笔记。",
  );
  const patch = {
    ...(title ? { title } : {}),
    ...(tags ? { tags: [...new Set(tags)] } : {}),
  };
  if (cmd.action === "update_bookmark") {
    const { media, id } = a.child(p, handle, "bookmark");
    const mark = media.marks.find((x) => x.id === id);
    requireAccess(mark && media.duration, "请重新查询书签并确认录像时长。");
    checkVersion(version, a.markerVersion(handle, media, mark));
    const q = cmd.args;
    requireAccess(
      title || tags || q.time != null || q.end !== undefined,
      "请指定要修改的标记字段。",
    );
    const time = q.time ?? mark.time,
      end = q.end === null ? undefined : (q.end ?? mark.end);
    const error = clipError({ start: time, end }, media.links, media.duration);
    if (error) throw new OperationError(error);
    const next = {
      ...mark,
      ...patch,
      time,
      end,
      revision: crypto.randomUUID(),
    };
    media.marks = createMark(media, next);
    return {
      saved: true,
      handle,
      version: a.markerVersion(handle, media, next),
    };
  }
  const { media, id } = a.child(p, handle, "highlight");
  const h = media.highlights?.find((x) => x.id === id);
  requireAccess(h?.state === "accepted", "只能修改用户已收录的高光。");
  checkVersion(version, a.markerVersion(handle, media, h));
  const { start, end, favorite } = cmd.args;
  requireAccess(
    title || tags || start != null || end != null || favorite != null,
    "请指定要修改的高光字段。",
  );
  const next = {
    ...h,
    ...patch,
    start: start ?? h.start,
    end: end ?? h.end,
    favorite: favorite ?? h.favorite,
  };
  const error = highlightError(media, next);
  if (error) throw new OperationError(error);
  const saved = saveHighlight(media, next);
  return {
    saved: true,
    handle,
    version: a.markerVersion(handle, media, saved),
  };
}

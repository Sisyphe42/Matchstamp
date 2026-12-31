import { gameId } from "../games";
import { resolveGamePlugin } from "../host/registry/builtins";
import { gameTimeAt, localFiles, mediaKey, segmentAt } from "../mediaCore";
import type { Media, Profile, ReviewTarget } from "../model";
import { analysisFor, type VideoAnalysis } from "../videoAnalysis";
import { imagePreview, videoPreviews, withVideo } from "../videoFrames";
import {
  Access,
  OperationError,
  paginate,
  privateFields,
  requireAccess,
  short,
} from "./access";
import type { Command, Result } from "./protocol";
import { linked } from "./records";
import { readHighlights } from "./highlights";

function loaded(p: Profile, m: Media) {
  return localFiles.get(mediaKey(p.id, m.id));
}
function brief(p: Profile, m: Media, a: Access) {
  const file = loaded(p, m);
  return {
    handle: a.handle("media", m.id),
    kind: m.kind,
    via: m.via,
    duration: m.duration,
    name: a.grants.privateText ? short(m.name) : undefined,
    loaded: !!file,
    size: file?.size,
    mimeType: file?.type || undefined,
    bookmarkCount: m.marks.length,
    acceptedHighlights:
      a.grants.highlights && m.kind === "video"
        ? (m.highlights ?? []).filter((h) => h.state === "accepted").length
        : undefined,
    linkCount: m.links.length,
    analysis:
      a.grants.analysis && m.kind === "video" && file
        ? analysisFor(file, gameId(p)).snapshot().status
        : undefined,
  };
}

export function listMedia(
  p: Profile,
  q: Extract<Command, { action: "list_media" }>["args"],
  a: Access,
) {
  const all = q.record ? linked(p, a.lookup(p, q.record)) : p.media;
  const { items, ...page } = paginate(
    all.filter((m) => !q.kind || m.kind === q.kind),
    q,
  );
  return { ...page, items: items.map((m) => brief(p, m, a)) };
}

export function getMedia(
  p: Profile,
  q: Extract<Command, { action: "get_media" }>["args"],
  a: Access,
) {
  const m = a.media(p, q.handle);
  const links = m.links.map(({ battleId, start, end, offset }) => ({
    record: a.handle("battle", battleId),
    start,
    end,
    offset,
  }));
  const ai = resolveGamePlugin(gameId(p)).ai;
  const coops =
    ai?.mediaRecordLinks?.(p, m.id, (k, id) =>
      a.handle(k as ReviewTarget, id),
    ) ?? [];
  const { items, ...page } = paginate(m.marks, q);
  return {
    ...brief(p, m, a),
    notes: a.grants.privateText ? m.notes?.slice(0, 4000) : undefined,
    reviews: a.reviews(p, { kind: "media", row: m }, q),
    highlights:
      a.grants.highlights && m.kind === "video"
        ? readHighlights(
            p,
            {
              action: "list_highlights",
              args: {
                media: q.handle,
                state: "accepted",
                limit: q.limit,
                offset: q.offset,
              },
            },
            a,
          )
        : undefined,
    links: paginate(links, q),
    coops: paginate(coops, q),
    bookmarks: {
      ...page,
      items: items.map((mark) => ({
        ...(m.kind === "video" ? bookmarkIdentity(a, m, mark) : {}),
        time: mark.time,
        end: mark.end,
        ...(a.grants.privateText ? privateFields(mark) : {}),
      })),
    },
  };
}

export function bookmarkIdentity(
  a: Access,
  m: Media,
  mark: Media["marks"][number],
) {
  const handle = a.childHandle("bookmark", m, mark.id);
  const link = segmentAt(m.links, mark.time);
  return {
    handle,
    version: a.markerVersion(handle, m, mark),
    source: mark.id.startsWith("external:") ? "external" : "manual",
    record: link ? a.handle("battle", link.battleId) : undefined,
    matchTime: gameTimeAt(m.links, mark.time),
  };
}

export function fileFor(p: Profile, m: Media) {
  const file = loaded(p, m);
  requireAccess(file, "请先在 Matchstamp 媒体页载入或重新连接原文件。");
  return file;
}

export async function inspectFile(
  file: File,
  kind: Media["kind"],
  signal: AbortSignal,
) {
  try {
    if (kind === "video")
      return await withVideo(file, signal, async (v) => ({
        width: v.videoWidth,
        height: v.videoHeight,
        duration: v.duration,
      }));
    const bitmap = await createImageBitmap(file);
    try {
      signal.throwIfAborted();
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      bitmap.close();
    }
  } catch {
    throw new OperationError("无法读取素材尺寸，请检查文件和编码。");
  }
}

export async function frames(
  p: Profile,
  q: Extract<Command, { action: "read_frames" }>["args"],
  a: Access,
  signal: AbortSignal,
): Promise<Result> {
  const m = a.media(p, q.handle);
  requireAccess(m.kind !== "code", "回放码没有可读取的画面。");
  const image = m.kind === "image";
  requireAccess(
    image ? a.grants.images : a.grants.frames,
    image ? "未授权读取图片。" : "未授权读取录像静帧。",
  );
  requireAccess(
    image ? !q.times : q.times,
    image ? "图片无需时间点。" : "请提供录像时间点。",
  );
  const file = fileFor(p, m);
  try {
    const images = image
      ? [await imagePreview(file, signal)]
      : await videoPreviews(file, q.times!, signal);
    requireAccess(
      loaded(p, m) === file && !signal.aborted,
      "素材已断开或共享已结束。",
    );
    return {
      data: {
        handle: q.handle,
        kind: m.kind,
        times: q.times,
        count: images.length,
        format: "image/jpeg",
      },
      images,
    };
  } catch {
    throw new OperationError("无法读取画面，请检查原文件、编码和时间点。");
  }
}

type ScanCommand = Extract<
  Command,
  {
    action:
      "start_video_analysis" | "cancel_video_analysis" | "get_video_analysis";
  }
>;

export class ScanControl {
  private job?: VideoAnalysis;
  close() {
    this.job?.cancel(this);
  }
  run(p: Profile, cmd: ScanCommand, a: Access) {
    requireAccess(a.grants.analysis, "未授权读取录像解析。");
    const m = a.media(p, cmd.args.handle);
    requireAccess(m.kind === "video", "请使用录像句柄。");
    const media = cmd.args.handle;
    const q = cmd.action === "get_video_analysis" ? cmd.args : undefined;
    requireAccess(
      !q?.eventKind || q.section === "events",
      "事件类型仅适用于 events。",
    );
    requireAccess(
      (q?.from ?? 0) <= (q?.to ?? m.duration ?? Infinity),
      "起始时间不能晚于结束时间。",
    );
    const record = q?.record ? a.lookup(p, q.record) : undefined;
    requireAccess(record?.kind !== "media", "请使用记录句柄。");
    const links = m.links.filter(
      (l) =>
        !record || (record.kind === "battle" && record.row.id === l.battleId),
    );
    const ai = resolveGamePlugin(gameId(p)).ai;
    const allShifts =
      ai?.mediaRecordLinks?.(p, m.id, (k, id) =>
        a.handle(k as ReviewTarget, id),
      ) ?? [];
    const shifts = record
      ? allShifts.filter((s) => s.record === q?.record)
      : allShifts;
    requireAccess(
      !record || links.length || shifts.length,
      "该记录未关联这份录像。",
    );
    const file = loaded(p, m);
    const job = file ? analysisFor(file, gameId(p)) : undefined;
    if (cmd.action !== "get_video_analysis") {
      requireAccess(a.grants.scan, "未授权发起或取消解析。");
      requireAccess(job, "请先在媒体页连接录像。");
      const { status, result } = job.snapshot();
      if (
        cmd.action === "start_video_analysis" &&
        status !== "running" &&
        (!result || cmd.args.rerun)
      ) {
        requireAccess(
          !this.job?.ownedBy(this),
          "请等待本次会话的上一段录像完成解析。",
        );
        this.job = job;
        void job.start(this);
      }
      if (cmd.action === "cancel_video_analysis" && status === "running")
        requireAccess(job.cancel(this), "只能取消本次会话发起的解析。");
    }
    const { status, progress, result } = job?.snapshot() ?? {
      status: "unavailable" as const,
      progress: undefined,
      result: undefined,
    };
    const base = {
      media,
      loaded: !!file,
      savedSignalCount: m.highlightSignals?.length,
      duration: m.duration,
      hasResult: !!result,
      canCancel: a.grants.scan && !!job?.ownedBy(this),
      status,
      progress,
      source: "local",
      gameSpecific: !!ai?.hasRichHudAnalysis,
      error:
        status === "error"
          ? "本机解析失败，请在 Matchstamp 检查文件。"
          : undefined,
    };
    if (!q) return base;
    const { section, from = 0, to = result?.duration ?? m.duration } = q;
    const until = to ?? Infinity;
    requireAccess(from <= until, "起始时间不能晚于结束时间。");
    const point = (time: number) =>
      time >= from &&
      time <= until &&
      (!record ||
        (record.kind === "battle"
          ? !!segmentAt(links, time)
          : shifts.some((s) => s.time === time)));
    function locate(time: number) {
      const link = segmentAt(m.links, time);
      return {
        time,
        record: link ? a.handle("battle", link.battleId) : undefined,
        matchTime: gameTimeAt(m.links, time),
      };
    }
    if (section === "saved") {
      const selected = (m.highlightSignals ?? [])
        .filter((signal) => point(signal.time))
        .sort((a, b) => a.time - b.time);
      const { items, ...page } = paginate(selected, q);
      return {
        ...base,
        section,
        range: { from, to, record: q.record },
        ...page,
        items: items.map(({ kind, title, evidence, time }) => ({
          ...locate(time),
          kind,
          title: a.grants.privateText ? short(title) : undefined,
          evidence: a.grants.privateText ? evidence.slice(0, 4000) : undefined,
        })),
      };
    }
    if (!result) return base;
    const {
      width,
      height,
      duration,
      step,
      sampleCount,
      cuts,
      graphs,
      hud,
      segments,
      events,
    } = result;
    const span = ({ start, end }: { start: number; end: number }) => {
      const left = Math.max(start, from);
      if (end <= left || left > until) return false;
      if (!record) return true;
      if (record.kind !== "battle") {
        return shifts.some(
          (s) =>
            s.time != null && s.time >= left && s.time <= until && s.time < end,
        );
      }
      return links.some(
        (l) => l.start <= until && l.start < end && (l.end ?? Infinity) > left,
      );
    };
    const selectedEvents = events.filter(
      (e) => point(e.time) && (!q.eventKind || e.kind === q.eventKind),
    );
    const selectedCuts = cuts.filter((c) => point(c.time));
    const selectedGraphs = graphs.filter(point);
    const selectedSegments = segments.filter(span);
    const selectedHud = (hud as {
      time: number;
      teams?: number[];
      banners?: unknown;
      ouch?: unknown;
      dots?: unknown;
      result?: unknown;
    }[]).filter((h) => point(h.time));
    const byKind: Record<string, number> = {};
    for (const e of selectedEvents) byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
    const rows = () => {
      switch (section) {
        case "events":
          return selectedEvents.map(({ time, kind, title, evidence }) => ({
            ...locate(time),
            kind,
            title,
            evidence,
          }));
        case "graphs":
          return selectedGraphs.map((time) => ({
            ...locate(time),
            evidence: "连续画面符合双队趋势图布局",
          }));
        case "cuts":
          return selectedCuts.map(({ time, kind, score }) => ({
            ...locate(time),
            kind,
            score,
            evidence: kind === "dark" ? "离开黑场" : "相邻稳定画面间出现突变",
          }));
        case "hud":
          return selectedHud.map(
            ({ time, teams, banners, ouch, dots, result }) => ({
              ...locate(time),
              teams: teams?.slice(0, 3),
              banners,
              ouch,
              dots,
              result,
            }),
          );
        case "segments":
          return selectedSegments.map(({ start, end }) => ({
            start,
            end,
            evidence: "依据黑场或明显切镜划分",
            records: [
              ...new Set(
                m.links
                  .filter((l) => l.start < end && (l.end ?? Infinity) > start)
                  .map((l) => a.handle("battle", l.battleId)),
              ),
            ],
          }));
      }
    };
    return {
      ...base,
      width,
      height,
      duration,
      step,
      sampleCount,
      section,
      range: { from, to, record: q.record, eventKind: q.eventKind },
      links: paginate(
        links
          .filter((l) => l.start <= until && (l.end ?? Infinity) > from)
          .map(({ battleId, start, end, offset }) => ({
            record: a.handle("battle", battleId),
            start,
            end,
            offset,
          })),
        q,
      ),
      coops: paginate(shifts, q),
      selectedCounts: {
        events: selectedEvents.length,
        graphs: selectedGraphs.length,
        cuts: selectedCuts.length,
        segments: selectedSegments.length,
        hud: selectedHud.length,
        byKind,
      },
      counts: {
        events: events.length,
        graphs: graphs.length,
        hud: hud.length,
        cuts: cuts.length,
        segments: segments.length,
      },
      ...paginate<unknown>(rows(), q),
    };
  }
}

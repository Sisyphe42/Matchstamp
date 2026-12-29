import { localFiles, mediaKey } from "../mediaCore";
import type { Media, Profile } from "../model";
import { analysisFor, type VideoAnalysis } from "../videoAnalysis";
import { imagePreview, videoPreviews } from "../videoFrames";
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
    bookmarkCount: m.marks.length,
    linkCount: m.links.length,
    analysis:
      m.kind === "video" && file
        ? analysisFor(file, !p.game).snapshot().status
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
  const coops = (p.game ? [] : (p.coops ?? []))
    .filter((c) => c.recording?.mediaId === m.id)
    .map((c) => ({ record: a.handle("coop", c.id), time: c.recording?.time }));
  const { items, ...page } = paginate(m.marks, q);
  return {
    ...brief(p, m, a),
    notes: a.grants.privateText ? m.notes?.slice(0, 4000) : undefined,
    reviews: a.reviews(p, { kind: "media", row: m }, q),
    links: paginate(links, q),
    coops: paginate(coops, q),
    bookmarks: {
      ...page,
      items: items.map((mark) => ({
        time: mark.time,
        end: mark.end,
        ...(a.grants.privateText ? privateFields(mark) : {}),
      })),
    },
  };
}

export function fileFor(p: Profile, m: Media) {
  const file = loaded(p, m);
  requireAccess(file, "请先在 Matchstamp 媒体页载入或重新连接原文件。");
  return file;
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
    const m = a.media(p, cmd.args.handle);
    requireAccess(m.kind === "video", "请使用录像句柄。");
    const job = analysisFor(fileFor(p, m), !p.game);
    if (cmd.action !== "get_video_analysis") {
      requireAccess(a.grants.scan, "未授权发起或取消解析。");
      const { status, result } = job.snapshot();
      if (
        cmd.action === "start_video_analysis" &&
        status !== "running" &&
        !result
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
    const { status, progress, result } = job.snapshot();
    const base = {
      status,
      progress,
      source: "local",
      gameSpecific: !p.game,
      error:
        status === "error" ? "本机解析失败，请在 Matchstamp 检查文件。" : undefined,
    };
    if (!result || cmd.action !== "get_video_analysis") return base;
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
    const { section, from = 0, to = duration } = cmd.args;
    requireAccess(from <= to, "起始时间不能晚于结束时间。");
    const rows: ({ time: number } | { start: number; end: number })[] =
      section === "graphs" ? graphs.map((time) => ({ time })) : result[section];
    const selected = rows.filter((r) =>
      "time" in r
        ? r.time >= from && r.time <= to
        : r.end >= from && r.start <= to,
    );
    return {
      ...base,
      width,
      height,
      duration,
      step,
      sampleCount,
      section,
      counts: {
        events: events.length,
        graphs: graphs.length,
        hud: hud.length,
        cuts: cuts.length,
        segments: segments.length,
      },
      ...paginate(selected, cmd.args),
    };
  }
}

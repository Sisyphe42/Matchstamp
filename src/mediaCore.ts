import { msg } from "./i18n";
import type { Link, Mark, Media } from "./model";
import { createStore, del, get, set } from "idb-keyval";

export function clock(seconds: number) {
  const n = Math.round(seconds * 1000),
    sec = Math.floor(n / 1000);
  return (
    [Math.floor(sec / 60), sec % 60]
      .map((x) => String(x).padStart(2, "0"))
      .join(":") +
    (n % 1000
      ? "." +
        String(n % 1000)
          .padStart(3, "0")
          .replace(/0+$/, "")
      : "")
  );
}

export function parseClock(text: string) {
  const s = text.trim().replaceAll("：", ":");
  if (!/^(?:\d+:){0,2}\d+(?:\.\d{1,3})?$/.test(s)) return NaN;
  const parts = s.split(":").map(Number);
  const seconds = parts.reduce((sum, x) => sum * 60 + x, 0);
  return parts.slice(1).some((x) => x >= 60) ||
    seconds > Number.MAX_SAFE_INTEGER / 1000
    ? NaN
    : seconds;
}

type Span = { start: number; end?: number };
export function spanError({ start, end }: Span, duration?: number) {
  if (
    !Number.isFinite(start) ||
    start < 0 ||
    (end != null && (!Number.isFinite(end) || end <= start))
  )
    return msg("请输入有效时间，结束须晚于开始。可用分:秒或秒数。");
  if (
    duration != null &&
    (start >= duration || (end != null && end > duration + 0.0005))
  )
    return msg("超出录像时长，请检查起止时间");
}

export function segmentAt(links: Link[], time: number) {
  return links.find((x) => x.start <= time && (x.end == null || time < x.end));
}

export function segmentError(
  candidate: Link,
  others: Link[],
  duration?: number,
) {
  const invalid = spanError(candidate, duration);
  if (invalid) return invalid;
  if (
    candidate.offset != null &&
    (!Number.isFinite(candidate.offset) || candidate.offset < 0)
  )
    return msg("局内时间无效");
  if (
    others.some(
      (x) =>
        x.start < (candidate.end ?? Infinity) &&
        candidate.start < (x.end ?? Infinity),
    )
  )
    return msg("区间重叠，请先调整已有区间的结束时间");
}

export function linkError(m: Media, candidate: Link, index = -1) {
  const others = m.links.filter((_, i) => i !== index);
  if (m.kind !== "video")
    return others.length ? msg("截图和回放码仅支持关联一局") : undefined;
  const invalid = segmentError(candidate, others, m.duration);
  if (invalid) return invalid;
  if (
    [...m.marks, ...(m.highlights ?? [])
      .filter(h => h.state === "accepted")
      .map(h => ({time: h.start, end: h.end}))].some((x) => {
      const span = { start: x.time, end: x.end };
      return (
        !clipError(span, m.links, m.duration) &&
        clipError(span, [...others, candidate], m.duration)
      );
    })
  )
    return msg("新边界会截断已有片段，请先调整片段");
}

export function clipError(m: Span, links: Link[], duration?: number) {
  const invalid = spanError(m, duration);
  if (invalid) return invalid;
  if (
    m.end != null &&
    links.some((x) =>
      [x.start, x.end].some((y) => y != null && m.start < y && y < m.end!),
    )
  )
    return msg("片段跨越对局边界，请拆成两段");
}

// Range endpoints are half-open. Unassigned footage must not leak into an adjacent battle.
export function suggestClip(time: number, links: Link[], duration: number) {
  const limits = links.flatMap((x) =>
    x.end == null ? [x.start] : [x.start, x.end],
  );
  return {
    start: Math.max(0, time - 8, ...limits.filter((x) => x <= time)),
    end: Math.min(duration, time + 5, ...limits.filter((x) => x > time)),
  };
}

export function gameTimeAt(links: Link[], time: number) {
  const segment = segmentAt(links, time);
  return segment?.offset == null
    ? undefined
    : segment.offset + (time - segment.start);
}

export function videoTimes(links: Link[], battleId: string, gameTime: number) {
  return links.flatMap((link) => {
    if (
      link.battleId !== battleId ||
      link.offset == null ||
      gameTime < link.offset
    )
      return [];
    const time = link.start + (gameTime - link.offset);
    return link.end == null || time < link.end ? [time] : [];
  });
}

export function clipList(media: Media) {
  return {
    version: 1,
    timeUnit: "seconds",
    basis:
      media.kind === "video"
        ? "video"
        : media.kind === "code"
          ? "match"
          : "image",
    marks: media.marks.map(({ time, end, title, tags }) => ({
      time,
      end,
      title,
      tags,
      matchTime:
        media.kind === "video" ? gameTimeAt(media.links, time) : undefined,
    })),
  };
}

export function createMark(media: Media, mark: Mark): Mark[] {
  return [...media.marks.filter((m) => m.id !== mark.id), mark].sort(
    (a, b) => a.time - b.time,
  );
}

export type LocalHandle = {
  getFile: () => Promise<File>;
  queryPermission: () => Promise<PermissionState>;
  requestPermission: () => Promise<PermissionState>;
};

// File data stays outside profile state and backups. Only a bounded sample is read.
export async function fingerprint(file: Blob) {
  const stripe = 64 * 1024;
  const offsets =
    file.size <= stripe * 3
      ? [0]
      : [0, Math.floor((file.size - stripe) / 2), file.size - stripe];
  const sample = new Blob(
    offsets.map((start) =>
      file.slice(start, offsets.length === 1 ? file.size : start + stripe),
    ),
  );
  const hash = await crypto.subtle.digest(
    "SHA-256",
    await sample.arrayBuffer(),
  );
  return [
    file.size,
    ...Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, "0")),
  ].join("");
}

export function mediaKey(profileId: string, mediaId: string) {
  return JSON.stringify([profileId, mediaId]);
}
export const localFiles = new Map<string, File>();
const status = new Map<string, "ready" | "error">();
export function mediaStatus(profileId: string, mediaId: string) {
  return status.get(mediaKey(profileId, mediaId)) ?? "unknown";
}
export function markStatus(key: string, value?: "ready" | "error") {
  if (value) status.set(key, value);
  else status.delete(key);
}
let handleStore: ReturnType<typeof createStore> | undefined;
function handles() {
  handleStore ??= createStore("ink-archive-file-permissions", "handles");
  return handleStore;
}
export async function storeFile(key: string, file: File, handle?: LocalHandle) {
  localFiles.set(key, file);
  markStatus(key);
  try {
    if (handle) await set(key, handle, handles());
    else await del(key, handles());
    return Boolean(handle);
  } catch {
    return false;
  }
}
export async function storedHandle(key: string) {
  try {
    return await get<LocalHandle>(key, handles());
  } catch {
    return undefined;
  }
}
export async function forgetMedia(profileId: string, mediaId: string) {
  const key = mediaKey(profileId, mediaId);
  localFiles.delete(key);
  status.delete(key);
  await del(key, handles());
}

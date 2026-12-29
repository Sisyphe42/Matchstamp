import type { Media, Profile } from "../model";
import { fingerprint, localFiles, mediaKey } from "../mediaCore";
import { videoDuration } from "../videoFrames";
import { Access, OperationError, requireAccess } from "./access";
import { fileFor } from "./media";
import { transferLimit, type Command } from "./protocol";

type Chunk = Extract<Command, { action: "write_media_chunk" }>["args"];
type Read = Extract<Command, { action: "read_media_bytes" }>["args"];
type Info = Omit<Chunk, "data" | "offset">;
type Upload = Info & { parts: Blob[]; received: number };
type Store = (edit: (p: Profile) => void) => Promise<void>;
const extensions: Record<Info["mimeType"], RegExp> = {
  "image/png": /\.png$/i,
  "image/jpeg": /\.jpe?g$/i,
  "image/webp": /\.webp$/i,
  "video/mp4": /\.mp4$/i,
  "video/webm": /\.webm$/i,
};

export async function readBytes(
  p: Profile,
  q: Read,
  a: Access,
  signal: AbortSignal,
) {
  requireAccess(a.grants.originals, "未授权读取原文件。");
  const media = a.media(p, q.handle);
  requireAccess(media.kind !== "code", "回放码没有原文件。");
  const file = fileFor(p, media);
  requireAccess(q.offset < file.size, "偏移量已超出原文件。");
  const bytes = new Uint8Array(
    await file.slice(q.offset, q.offset + q.length).arrayBuffer(),
  );
  signal.throwIfAborted();
  requireAccess(fileFor(p, media) === file, "原文件已变化，请重新读取。");
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const next = q.offset + bytes.length;
  return {
    data: {
      handle: q.handle,
      mimeType: file.type,
      size: file.size,
      offset: q.offset,
      length: bytes.length,
      nextOffset: next < file.size ? next : null,
      data: btoa(binary),
    },
  };
}

async function validate(file: File, signal: AbortSignal) {
  try {
    if (file.type.startsWith("video/"))
      return await videoDuration(file, signal);
    const bitmap = await createImageBitmap(file);
    bitmap.close();
    signal.throwIfAborted();
  } catch {
    throw new OperationError("无法解码该素材，请检查媒体格式并从头传入。");
  }
}

export class MediaUpload {
  private active?: Upload;
  private saving = false;
  private used = 0;
  private completed?: Chunk;
  close() {
    this.active = undefined;
    this.completed = undefined;
  }
  cancel(key: string) {
    requireAccess(!this.saving, "素材正在保存。");
    if (!this.active) return { cancelled: false };
    requireAccess(this.active.key === key, "传入编号不匹配。");
    this.active = undefined;
    return { cancelled: true };
  }
  async append(
    p: Profile,
    q: Chunk,
    a: Access,
    signal: AbortSignal,
    store: Store,
  ) {
    requireAccess(!this.saving, "上一块仍在处理。");
    const { key, name, mimeType, size, offset, data } = q;
    requireAccess(extensions[mimeType].test(name), "扩展名与文件类型不一致。");
    const id = "external:" + key;
    const prior = this.completed;
    if (
      !this.active &&
      prior?.key === key &&
      prior.name === name &&
      prior.mimeType === mimeType &&
      prior.offset === offset &&
      prior.size === size &&
      prior.data === data &&
      p.media.some((m) => m.id === id)
    ) {
      return {
        created: false,
        handle: a.handle("media", id),
        nextOffset: null,
      };
    }
    if (!this.active) {
      requireAccess(offset === 0, "请从第一个字节开始传入。");
      requireAccess(
        size + this.used <= transferLimit,
        "本次共享的素材添加量上限是 256 MiB。",
      );
      this.active = { key, name, mimeType, size, received: 0, parts: [] };
    }
    const task = this.active;
    requireAccess(
      task.key === key &&
        task.name === name &&
        task.mimeType === mimeType &&
        task.size === size,
      "请先完成或取消正在传入的文件，并保持每块的文件信息一致。",
    );
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    requireAccess(
      bytes.length && offset + bytes.length <= size,
      "分块大小或起点不符合声明的文件长度。",
    );
    if (offset < task.received) {
      requireAccess(
        offset + bytes.length <= task.received,
        "分块与已传入的数据部分重叠。",
      );
      const existing = await new Blob(task.parts)
        .slice(offset, offset + bytes.length)
        .arrayBuffer();
      const priorBytes = new Uint8Array(existing);
      requireAccess(
        bytes.every((value, i) => value === priorBytes[i]),
        "重复分块的内容有变化。",
      );
      return { nextOffset: task.received };
    }
    requireAccess(
      task.received === offset,
      "请从 nextOffset 顺序传入，当前应从字节 " + task.received + " 开始。",
    );
    requireAccess(
      task.parts.length < 8192,
      "分块数量已达上限，请取消后改用更大的分块。",
    );
    task.parts.push(new Blob([bytes]));
    task.received += bytes.length;
    if (task.received < size) return { nextOffset: task.received };

    this.saving = true;
    const file = new File(task.parts, name, { type: mimeType });
    try {
      const duration = await validate(file, signal);
      const fp = await fingerprint(file);
      signal.throwIfAborted();
      const item: Media = {
        id,
        name,
        kind: duration == null ? "image" : "video",
        duration,
        fingerprint: fp,
        links: [],
        marks: [],
        via: "external",
      };
      const fileKey = mediaKey(p.id, id);
      const existing = p.media.find((m) => m.id === id);
      if (existing)
        requireAccess(
          existing.fingerprint === fp && existing.kind === item.kind,
          "该 key 已用于其他素材。",
        );
      const before = localFiles.get(fileKey);
      if (!before) localFiles.set(fileKey, file);
      try {
        await store((draft) => {
          const saved = draft.media.find((m) => m.id === id);
          if (saved) {
            requireAccess(
              saved.fingerprint === fp && saved.kind === item.kind,
              "该 key 已用于其他素材。",
            );
            return;
          }
          requireAccess(
            !draft.media.some(
              (m) => m.fingerprint === fp && m.kind === item.kind,
            ),
            "素材已经存在，请使用已有记录。",
          );
          draft.media.unshift(item);
        });
      } catch (error) {
        if (!before && localFiles.get(fileKey) === file)
          localFiles.delete(fileKey);
        throw error;
      }
      this.used += size;
      this.completed = q;
      return {
        created: !existing,
        handle: a.handle("media", id),
        nextOffset: null,
      };
    } finally {
      this.saving = false;
      this.active = undefined;
    }
  }
}

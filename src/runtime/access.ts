import { gameId } from "../games";
import { resolveGamePlugin } from "../host/registry/builtins";
import type { Profile, ReviewTarget, Media, Battle, CoopShift } from "../model";
import { reviewsFor } from "../reviews";
import type { Grants } from "./protocol";

export class OperationError extends Error {}
export function requireAccess(ok: unknown, message: string): asserts ok {
  if (!ok) throw new OperationError(message);
}
export type Item =
  | { kind: "media"; row: Media }
  | { kind: "battle"; row: Battle }
  | { kind: "coop"; row: CoopShift };
type Page = { limit: number; offset: number };

export function paginate<T>(rows: T[], { limit, offset }: Page) {
  return {
    total: rows.length,
    offset,
    nextOffset: offset + limit < rows.length ? offset + limit : null,
    items: rows.slice(offset, offset + limit),
  };
}
export const short = (s?: string) => s?.slice(0, 200);
export const privateFields = (row: {
  title?: string;
  tags?: string[];
  notes?: string;
}) => ({
  title: short(row.title),
  tags: row.tags?.slice(0, 32).map(short),
  notes: row.notes?.slice(0, 4000),
});

export class Access {
  private children = new Map<
    string,
    { kind: "bookmark" | "highlight"; mediaId: string; id: string }
  >();
  private versions = new Map<string, { value: string; version: string }>();
  private byKey = new Map<string, string>();
  private targets = new Map<string, { kind: ReviewTarget; id: string }>();
  constructor(readonly grants: Readonly<Grants>) {}
  childHandle(kind: "bookmark" | "highlight", media: Media, id: string) {
    const key = JSON.stringify([kind, media.id, id]);
    let handle = this.byKey.get(key);
    if (!handle) {
      handle = crypto.randomUUID();
      this.byKey.set(key, handle);
      this.children.set(handle, { kind, mediaId: media.id, id });
    }
    return handle;
  }
  child(p: Profile, handle: string, kind: "bookmark" | "highlight") {
    const target = this.children.get(handle);
    requireAccess(
      this.grants.media &&
        (kind === "bookmark" || this.grants.highlights) &&
        target?.kind === kind,
      "句柄不存在或已失效，请重新查询。",
    );
    const media = p.media.find((m) => m.id === target.mediaId);
    requireAccess(media?.kind === "video", "录像已移除，请重新查询。");
    return { media, id: target.id };
  }
  version(key: string, snapshot: unknown) {
    const value = JSON.stringify(snapshot);
    const previous = this.versions.get(key);
    if (previous?.value === value) return previous.version;
    const version = crypto.randomUUID();
    this.versions.set(key, { value, version });
    return version;
  }
  markerVersion(handle: string, m: Media, marker: object) {
    return this.version(handle, [m.fingerprint, m.duration, m.links, marker]);
  }
  handle(kind: ReviewTarget, id: string) {
    const key = kind + ":" + id;
    let handle = this.byKey.get(key);
    if (!handle) {
      handle = crypto.randomUUID();
      this.byKey.set(key, handle);
      this.targets.set(handle, { kind, id });
    }
    return handle;
  }
  lookup(p: Profile, handle: string): Item {
    const target = this.targets.get(handle);
    if (target) {
      const { kind, id } = target;
      if (kind === "battle") {
        const row = p.battles.find((x) => x.id === id);
        if (row) return { kind, row };
      } else if (kind === "media") {
        if (this.grants.media) {
          const row = p.media.find((x) => x.id === id);
          if (row) return { kind, row };
        }
      } else if (resolveGamePlugin(gameId(p)).ai?.supportsKind?.(kind)) {
        const rows = (p as unknown as Record<string, unknown>)[kind + "s"];
        if (Array.isArray(rows)) {
          const row = rows.find(
            (x) => x && typeof x === "object" && (x as { id?: unknown }).id === id,
          );
          if (row) return { kind, row } as Item;
        }
      }
    }
    throw new OperationError("句柄不存在或已失效，请重新列出记录或素材。");
  }
  media(p: Profile, handle: string) {
    const item = this.lookup(p, handle);
    requireAccess(item.kind === "media", "请使用素材句柄。");
    return item.row;
  }
  reviews(p: Profile, item: Item, page: Page) {
    if (!this.grants.privateText) return;
    const { items, ...rest } = paginate(
      reviewsFor(p, item.kind, item.row.id),
      page,
    );
    return {
      ...rest,
      items: items.map(({ source, title, text, createdAt, time, end }) => ({
        source,
        title,
        text,
        createdAt,
        time,
        end,
      })),
    };
  }
}

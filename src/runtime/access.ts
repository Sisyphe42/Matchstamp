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
  private byKey = new Map<string, string>();
  private targets = new Map<string, { kind: ReviewTarget; id: string }>();
  constructor(readonly grants: Readonly<Grants>) {}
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
      }
      if (kind === "coop" && !p.game) {
        const row = p.coops?.find((x) => x.id === id);
        if (row) return { kind, row };
      }
      if (kind === "media" && this.grants.media) {
        const row = p.media.find((x) => x.id === id);
        if (row) return { kind, row };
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

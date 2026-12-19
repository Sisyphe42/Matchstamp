import type { Battle } from "./model";
export type BulkChange = { id: string } & (
  | { key: "tags"; before?: string[]; after: string[] }
  | { key: "session"; before?: string; after?: string }
  | { key: "favorite"; before?: boolean; after: true }
);
export function changes(
  rows: Battle[],
  key: BulkChange["key"],
  val: string,
): BulkChange[] {
  return rows.map((b) => {
    const id = b.id;
    if (key === "favorite") return { id, key, before: b.favorite, after: true };
    if (key === "session")
      return { id, key, before: b.session, after: val || undefined };
    return {
      id,
      key,
      before: b.tags?.slice(),
      after: [
        ...new Set([...(b.tags || []), ...val.split(/\s+/).filter(Boolean)]),
      ],
    };
  });
}
export function applyChanges(
  rows: Battle[],
  batch: BulkChange[],
  undo = false,
) {
  const map = new Map(batch.map((b) => [b.id, b]));
  for (const row of rows) {
    const change = map.get(row.id);
    if (!change) continue;
    if (
      undo &&
      JSON.stringify(row[change.key]) !== JSON.stringify(change.after)
    )
      continue;
    const value = undo ? change.before : change.after;
    Object.assign(row, {
      [change.key]: Array.isArray(value) ? value.slice() : value,
    });
  }
}

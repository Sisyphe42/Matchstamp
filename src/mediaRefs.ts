import type { Profile } from "./model";

export function countExternalMediaRefs(
  profile: Profile,
  mediaId: string,
): number {
  let count = 0;
  for (const shift of profile.coops ?? []) {
    if (shift.recording?.mediaId === mediaId) count++;
  }
  const collections = profile.collections;
  if (collections && typeof collections === "object") {
    for (const rows of Object.values(collections)) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        const rec = row as {
          mediaId?: unknown;
          recording?: { mediaId?: unknown };
        };
        if (rec.mediaId === mediaId || rec.recording?.mediaId === mediaId) {
          count++;
        }
      }
    }
  }
  return count;
}

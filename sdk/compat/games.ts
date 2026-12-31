import type { Profile } from "./model";

// v1 profiles do not need a rewrite. Preserving their IDs also preserves the
// browser file handle keys (profile ID + media ID) and all battle references.
export const defaultGameId = "splatoon3";
export function gameId(p: Profile): string {
  return p.game?.id ?? defaultGameId;
}

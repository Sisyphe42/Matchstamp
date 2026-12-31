import type { Battle } from "../../../sdk/compat";

export function isEventBattle(b: Battle) {
  return b.lobby === "event" || !!(b.eventKey?.trim() || b.eventName?.trim());
}

// Keep the original rule on the record for match details and exports.
export function statisticalRule(b: Battle) {
  return isEventBattle(b) ? "event" : b.mode;
}

export function matchesBattleRule(b: Battle, mode: string, event: boolean) {
  return b.mode === mode && isEventBattle(b) === event;
}

export function countsForStage(b: Battle) {
  if (isEventBattle(b)) return false;
  if (b.mode === "nawabari")
    return [
      "regular",
      "splatfest",
      "splatfest_open",
      "splatfest_challenge",
    ].includes(b.lobby);
  return (
    ["area", "yagura", "hoko", "asari"].includes(b.mode) &&
    ["bankara", "bankara_open", "bankara_challenge", "xmatch"].includes(b.lobby)
  );
}

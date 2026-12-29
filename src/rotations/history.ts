import type { Battle, CoopShift, Profile } from "../model";
import { coopStageCanonicalName } from "../splatTerms";
import { stageName } from "../stageNames";
import type { Slot } from "./schedule";

type Shift = Extract<Slot, { kind: "coop" }>;
export function sameShift(slot: Shift, c: CoopShift) {
  if (
    c.private ||
    c.rule !== slot.rule ||
    (c.shiftStart != null && c.shiftStart !== slot.start) ||
    (c.shiftEnd != null && c.shiftEnd !== slot.end) ||
    (c.time != null && !(slot.start <= c.time && c.time < slot.end))
  )
    return false;
  const exact = c.shiftStart === slot.start && c.shiftEnd === slot.end;
  if (!exact && c.time == null && c.shiftStart == null) return false;
  const stage = coopStageCanonicalName(c.stage, c.stageKey);
  return (
    slot.stages.includes(stage) ||
    slot.stages.includes("各地同时发生") ||
    (exact && (!slot.stages.length || !stage || stage === "未知场地"))
  );
}

export type HistoryFilter = "rule" | "shift" | number;
export function history(profile: Profile, slot: Slot, filter: HistoryFilter) {
  const stage = typeof filter === "number" ? slot.stages[filter] : undefined;
  const newest = (a: Battle | CoopShift, b: Battle | CoopShift) =>
    (b.time ?? 0) - (a.time ?? 0);
  if (slot.kind === "battle")
    return profile.battles
      .filter((b) =>
        filter === "rule"
          ? b.mode === slot.rule
          : stage && stageName(b.stage, b.stageKey) === stage,
      )
      .sort(newest);
  return (profile.coops ?? [])
    .filter((c) => {
      if (c.private) return false;
      if (filter === "shift") return sameShift(slot, c);
      if (filter === "rule") return c.rule === slot.rule;
      return stage && coopStageCanonicalName(c.stage, c.stageKey) === stage;
    })
    .sort(newest);
}

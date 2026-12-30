import type { Battle, CoopShift, Profile } from "../model";
import { isValid, wins } from "../metrics";
import {
  countsForStage,
  isEventBattle,
  matchesBattleRule,
} from "../battleRules";
import events from "./events.json";
import { coopModes } from "../coopRotation";
import { coopStageCanonicalName } from "../splatTerms";
import { stageName } from "../stageNames";
import { rules, type Slot } from "./schedule";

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

export type HistoryFilter = "rule" | "shift" | "event" | number;
export function recordStage(row: Battle | CoopShift) {
  return "mode" in row
    ? stageName(row.stage, row.stageKey ?? row.extra?.["地图键"])
    : coopStageCanonicalName(row.stage, row.stageKey);
}

export function history(profile: Profile, slot: Slot, filter: HistoryFilter) {
  const stage = typeof filter === "number" ? slot.stages[filter] : undefined;
  const newest = (a: Battle | CoopShift, b: Battle | CoopShift) =>
    (b.time ?? 0) - (a.time ?? 0);
  if (slot.kind === "battle")
    return profile.battles
      .filter((b) => {
        if (stage) return recordStage(b) === stage;
        if (filter === "rule")
          return matchesBattleRule(b, slot.rule, slot.group === "event");
        if (
          filter === "event" &&
          slot.group === "event" &&
          slot.event &&
          isEventBattle(b)
        ) {
          const id = b.eventKey?.trim();
          const title =
            id && Object.hasOwn(events, id)
              ? events[id as keyof typeof events]
              : b.eventName?.trim();
          return title === slot.event;
        }
        return false;
      })
      .sort(newest);
  return (profile.coops ?? [])
    .filter((c) => {
      if (c.private) return false;
      if (filter === "shift") return sameShift(slot, c);
      if (filter === "rule") return c.rule === slot.rule;
      return stage && recordStage(c) === stage;
    })
    .sort(newest);
}

export function stageStats(profile: Profile, slot: Slot, index: number) {
  const records = history(profile, slot, index);
  if (slot.kind === "battle") {
    const valid = records.filter(
      (b): b is Battle => "mode" in b && countsForStage(b) && isValid(b),
    );
    return (["nawabari", "area", "yagura", "hoko", "asari"] as const).map(
      (rule) => {
        const rows = valid.filter((b) => b.mode === rule);
        return {
          kind: "battle",
          rule,
          label: rules[rule],
          rows,
          count: wins(rows),
        } as const;
      },
    );
  }
  const settled = records.filter(
    (c): c is CoopShift => !("mode" in c) && typeof c.cleared === "boolean",
  );
  return (["regular", "big_run", "eggstra_work"] as const).map((rule) => {
    const rows = settled.filter((c) => c.rule === rule);
    const count = rows.filter((c) => c.cleared).length;
    return { kind: "coop", rule, label: coopModes[rule], rows, count } as const;
  });
}

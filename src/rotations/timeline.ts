import {
  battles,
  groups,
  type BattleSlot,
  type Group,
  type Schedule,
  type Slot,
} from "./schedule";

export type Filter = Group | "all" | "bankara" | "festival";
type Interval = Pick<Slot, "start" | "end">;
export type EventPeriod = Interval & {
  eventKey: string;
  slots: [BattleSlot];
  sessions: BattleSlot[];
};
export type Period =
  EventPeriod | (Interval & { slots: Slot[]; sessions?: never });

const festival: Group[] = ["splatfest_open", "splatfest_challenge", "tricolor"];
export function modes(kind: Slot["kind"], filter: Filter): Group[] {
  if (filter === "bankara") return ["bankara_challenge", "bankara_open"];
  if (filter === "festival") return festival;
  if (filter !== "all") return [filter];
  return (Object.keys(groups) as Group[]).filter(
    (g) => Object.hasOwn(battles, g) === (kind === "battle"),
  );
}

export function timeline(
  data: Schedule,
  visible: Group[],
  now: number,
  stale: boolean,
) {
  const slots = data.slots
    .filter((s) => visible.includes(s.group))
    .sort(
      (a, b) =>
        a.start - b.start ||
        a.end - b.end ||
        visible.indexOf(a.group) - visible.indexOf(b.group),
    );
  const periods: Period[] = [];
  const events = new Map<string, BattleSlot[]>();
  for (const slot of slots) {
    const { start, end } = slot;
    if (slot.kind === "battle" && slot.group === "event") {
      // Older files have only the shared title, rule and stages.
      const key = JSON.stringify([
        slot.eventGroup ?? (slot.event ? null : start),
        slot.event,
        slot.rule,
        slot.stages,
      ]);
      const sessions = events.get(key) ?? [];
      const last = sessions.at(-1);
      if (last?.start !== start || last.end !== end) sessions.push(slot);
      events.set(key, sessions);
      continue;
    }
    if (!stale && end <= now) continue;
    const prev = periods.at(-1);
    if (prev?.start === start && prev.end === end && !prev.sessions)
      prev.slots.push(slot);
    else periods.push({ start, end, slots: [slot] });
  }
  for (const [eventKey, sessions] of events) {
    const anchor = sessions.find((s) => stale || now < s.end);
    if (!anchor) continue;
    periods.push({
      eventKey,
      start: anchor.start,
      end: anchor.end,
      slots: [anchor],
      sessions,
    });
  }
  periods.sort((a, b) => a.start - b.start || a.end - b.end);
  const empty = new Map<string, Group[]>();
  for (const g of visible) {
    if (periods.some((p) => p.slots.some((s) => s.group === g))) continue;
    const status = stale
      ? "cached"
      : festival.includes(g) && data.festival && data.festival.end > now
        ? "festival"
        : !data.known.includes(g) || data.slots.some((s) => s.group === g)
          ? "unpublished"
          : "none";
    const names = empty.get(status) ?? [];
    names.push(g);
    empty.set(status, names);
  }
  return { periods, empty };
}

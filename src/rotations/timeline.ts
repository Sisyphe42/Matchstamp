import {
  battles,
  groups,
  type Group,
  type Schedule,
  type Slot,
} from "./schedule";

export type Filter = Group | "all" | "bankara" | "festival";
export type Period = { start: number; end: number; slots: Slot[] };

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
    .filter((s) => visible.includes(s.group) && (stale || s.end > now))
    .sort(
      (a, b) =>
        a.start - b.start ||
        a.end - b.end ||
        visible.indexOf(a.group) - visible.indexOf(b.group),
    );
  const periods: Period[] = [];
  for (const slot of slots) {
    const { start, end } = slot;
    const prev = periods.at(-1);
    if (prev?.start === start && prev.end === end) prev.slots.push(slot);
    else periods.push({ start, end, slots: [slot] });
  }
  const empty = new Map<string, Group[]>();
  for (const g of visible) {
    if (slots.some((s) => s.group === g)) continue;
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

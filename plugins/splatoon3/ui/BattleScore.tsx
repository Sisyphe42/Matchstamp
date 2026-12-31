import type { Battle } from "../../../sdk/compat";

const inkFallbacks = ["#c7f432", "#ff4f79", "#5e75fc"];

export function teamInk(b: Battle, team: number) {
  const color = b.teams?.[team]?.color?.trim();
  return color && /^(?:#[0-9a-f]{3,8}|rgba?\([\d.,\s/%]+\))$/i.test(color)
    ? color
    : inkFallbacks[team];
}

export function TricolorBar({ b }: { b: Battle }) {
  return [b.ours, b.theirs, b.third].map((score, team) => (
    <i
      key={team}
      style={{
        flex: Math.max(0, score ?? 0),
        backgroundColor: teamInk(b, team),
      }}
    />
  ));
}

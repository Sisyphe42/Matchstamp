import type { Battle } from "../../../sdk/compat";
import { dimValue, grouped, measure, type Metric } from "./metrics";

export const defaultRules = [
  "area",
  "yagura",
  "hoko",
  "asari",
  "nawabari",
] as const;

export function ruleStats<T extends string>(
  rows: Battle[],
  rules: readonly T[],
) {
  const buckets = new Map(grouped(rows, (row) => dimValue(row, "mode")));
  return rules.map((rule) => {
    const win = measure(buckets.get(rule) ?? [], "win");
    return { rule, rows: win.used, count: win.numerator, win };
  });
}

export function winStyle(win: Metric) {
  if (win.value == null) return;
  const gap = win.value - 50;
  const tone =
    gap === 0 ? "var(--muted)" : gap > 0 ? "var(--success)" : "var(--danger)";
  const small = win.used.length < 5;
  const strength =
    gap === 0
      ? 8
      : small
        ? 11 + Math.abs(gap) * 0.15
        : 18 + Math.min(20, Math.abs(gap) * 0.85);
  return {
    backgroundColor: `color-mix(in srgb, ${tone} ${strength}%, var(--surface))`,
    boxShadow: `inset 0 -${small ? 2 : 3}px color-mix(in srgb, ${tone} ${small ? 48 : 82}%, transparent)`,
  };
}

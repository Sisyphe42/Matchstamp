/** Each metric selects its own observations and retains the rows behind it. */
export function aggregate<T>(
  rows: readonly T[],
  sample: (row: T) => readonly [number, number] | undefined,
) {
  let numerator = 0,
    denominator = 0;
  const used: T[] = [],
    excluded: T[] = [];
  for (const row of rows) {
    const pair = sample(row);
    if (!pair || !Number.isFinite(pair[0]) || !Number.isFinite(pair[1])) {
      excluded.push(row);
      continue;
    }
    numerator += pair[0];
    denominator += pair[1];
    used.push(row);
  }
  return { numerator, denominator, used, excluded };
}

export const dateKey = (ms?: number) => {
  if (ms == null || !Number.isFinite(ms)) return "";
  const t = new Date(ms);
  if (!Number.isFinite(+t)) return "";
  return [
    t.getFullYear(),
    String(t.getMonth() + 1).padStart(2, "0"),
    String(t.getDate()).padStart(2, "0"),
  ].join("-");
};
export function grouped<T>(list: T[], field: (item: T) => string) {
  const out = new Map<string, T[]>();
  for (const item of list) {
    const key = field(item);
    const bucket = out.get(key);
    if (bucket) bucket.push(item);
    else out.set(key, [item]);
  }
  return [...out].sort((a, b) => b[1].length - a[1].length);
}

export function summary(
  rows: readonly { result: "win" | "lose" | "other"; duration?: number }[],
) {
  let wins = 0,
    losses = 0,
    seconds = 0,
    timed = 0;
  for (const b of rows) {
    if (b.result === "win") wins++;
    if (b.result === "lose") losses++;
    if (b.duration && b.duration > 0) {
      seconds += b.duration;
      timed++;
    }
  }
  const known = wins + losses;
  return {
    count: rows.length,
    wins,
    losses,
    known,
    unsettled: rows.length - known,
    seconds,
    timed,
    rate: known ? Math.round((1000 * wins) / known) / 10 : null,
  };
}

export type MatchSummaryStats = ReturnType<typeof summary>;

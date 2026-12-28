import type { Battle } from "./model";
import { eligible } from "./core";

export const performanceKeys = [
  "kills",
  "assists",
  "deaths",
  "specials",
  "ink",
] as const;
export const names = {
  win: "胜率",
  ko: "KO 占比",
  duration: "场均局时",
  kd: "纯击倒 / 阵亡",
  kills: "纯击倒",
  assists: "助攻",
  deaths: "阵亡",
  specials: "特殊武器",
  ink: "涂地量",
};
export type Key = keyof typeof names;
export type Unit = "累计" | "场均" | "每分钟";
export const keys = Object.keys(names) as Key[];
export const units: Unit[] = ["累计", "场均", "每分钟"];
export const metricName = (key: Key, unit: Unit) =>
  (["win", "ko", "duration", "kd"].includes(key) ? "" : unit) + names[key];
export const isValid = (b: Battle) =>
  eligible(b) && (b.result === "win" || b.result === "lose");
export function settlementCounts(rows: Battle[]) {
  const counts = { events: 0, multipliers: 0, conchClashes: 0 };
  for (const b of rows) {
    if (!isValid(b) || b.lobby === "private") continue;
    if (b.eventName || b.eventKey || b.lobby === "event") counts.events++;
    if (b.festDragon) counts.multipliers++;
    if (b.conchClash) counts.conchClashes++;
  }
  return counts;
}
const positive = (n?: number): n is number => Number.isFinite(n) && n! > 0;
const validCount = (n?: number): n is number => Number.isFinite(n) && n! >= 0;
export const knowsKO = (b: Battle) =>
  ["area", "asari", "hoko", "yagura"].includes(b.mode) &&
  typeof b.ko === "boolean";
export const wins = (list: Battle[]) =>
  list.reduce((n, r) => n + Number(r.result === "win"), 0);
export const winLoss = (list: Battle[]) => {
  const w = wins(list);
  return w + " 胜 " + (list.length - w) + " 负";
};
export const byTime = (a: Battle, b: Battle) =>
  (a.time ?? Infinity) - (b.time ?? Infinity) || a.id.localeCompare(b.id);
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

export function wilson(w: number, n: number) {
  if (!n) return "";
  const z = 1.96,
    p = w / n,
    scale = 1 + (z * z) / n,
    center = (p + (z * z) / (2 * n)) / scale,
    margin = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / scale;
  return [Math.max(0, center - margin), Math.min(1, center + margin)]
    .map((x) => (100 * x).toFixed(1) + "%")
    .join(" – ");
}

// Each measure owns its eligible subset. In particular, exclude missing fields
// from BOTH numerator and denominator without dropping them for other measures.
export function measure(rows: Battle[], key: Key, unit: Unit = "每分钟") {
  let numerator = 0,
    denominator = 0;
  const used: Battle[] = [],
    excluded: Battle[] = [];
  for (const b of rows) {
    let valid = isValid(b),
      n = 0,
      d = 1;
    switch (key) {
      case "win":
        n = Number(b.result === "win");
        break;
      case "ko":
        valid &&= knowsKO(b);
        n = Number(!!b.ko);
        break;
      case "duration":
        valid &&= positive(b.duration);
        n = b.duration!;
        break;
      case "kd":
        valid &&= validCount(b.kills) && validCount(b.deaths);
        n = b.kills!;
        d = b.deaths!;
        break;
      default:
        valid &&= validCount(b[key]);
        n = b[key]!;
        if (unit === "每分钟") {
          valid &&= positive(b.duration);
          d = b.duration!;
        }
    }
    if (!valid) {
      excluded.push(b);
      continue;
    }
    used.push(b);
    numerator += n;
    denominator += d;
  }
  const pct = key === "win" || key === "ko";
  const count = key !== "duration" && key !== "kd" && !pct;
  const sum = count && unit === "累计",
    perMinute = count && unit === "每分钟";
  const value = !denominator
    ? null
    : sum
      ? numerator
      : (numerator * (pct ? 100 : perMinute ? 60 : 1)) / denominator;
  const label = metricName(key, unit);
  const calculation = !used.length
    ? "无有效样本"
    : sum
      ? numerator + "（" + used.length + " 局合计）"
      : numerator +
        (perMinute ? " × 60" : "") +
        " ÷ " +
        denominator +
        (perMinute
          ? " 秒"
          : pct
            ? " × 100%"
            : key === "kd"
              ? " 次阵亡"
              : " 局");
  const text =
    value == null
      ? used.length && key === "kd"
        ? "无阵亡"
        : "—"
      : pct
        ? value.toFixed(1) + "%"
        : key === "duration"
          ? value.toFixed(1) + " 秒"
          : sum
            ? String(value)
            : value.toFixed(2);
  return {
    numerator,
    denominator,
    used,
    excluded,
    value,
    text,
    calculation,
    label,
    pct,
    key,
    unit,
  };
}
export type Metric = ReturnType<typeof measure>;

export function gap(a: Metric, b: Metric) {
  if (a.value == null || b.value == null) return "—";
  const n = a.value - b.value;
  return (
    (n > 0 ? "+" : "") +
    n.toFixed(a.pct || a.key === "duration" ? 1 : 2) +
    (a.pct ? " 个百分点" : a.key === "duration" ? " 秒" : "")
  );
}
export function intersection(a: Battle[], b: Battle[]) {
  const left = new Set(a.map((x) => x.id)),
    right = new Set(b.map((x) => x.id));
  return {
    both: a.filter((x) => right.has(x.id)),
    onlyA: a.filter((x) => !right.has(x.id)),
    onlyB: b.filter((x) => !left.has(x.id)),
  };
}

export const dimensions = [
  "lobby",
  "mode",
  "version",
  "stage",
  "weapon",
  "result",
  "ko",
] as const;
export type Dim = (typeof dimensions)[number];
export type Scope = Partial<Record<Dim | "from" | "to", string>>;
export function dimValue(b: Battle, key: Dim) {
  if (key === "ko")
    return knowsKO(b) ? (b.ko ? "KO" : "非 KO") : "未知或不适用";
  if (key === "result") return b.result === "win" ? "胜" : "负";
  if (key === "weapon" && b.extra?.["武器键"])
    return (b.weapon || "未知") + " · " + b.extra["武器键"];
  return b[key] || "未知";
}
export function scoped(rows: Battle[], scope: Scope) {
  return rows.filter((b) => {
    if (scope.from || scope.to) {
      const when = dateKey(b.time);
      if (
        !when ||
        (scope.from && when < scope.from) ||
        (scope.to && when > scope.to)
      )
        return false;
    }
    return dimensions.every((d) => !scope[d] || scope[d] === dimValue(b, d));
  });
}

export type Point = {
  label: string;
  date: string;
  version: string;
  rows: Battle[];
  split: boolean;
  afterGap: boolean;
};
export function trend(rows: Battle[], daily: boolean) {
  const points: Point[] = [];
  const sorted = rows.filter((r) => dateKey(r.time)).sort(byTime);
  for (const row of sorted) {
    const prev = points.at(-1),
      date = dateKey(row.time);
    const split = !!prev && prev.version !== row.version;
    if (daily && prev?.date === date && !split) {
      prev.rows.push(row);
      continue;
    }
    const afterGap =
      !!prev && Date.parse(date) - Date.parse(prev.date) > 86400000;
    const time = new Date(row.time!).toTimeString().slice(0, 5);
    points.push({
      date,
      version: row.version,
      split,
      afterGap,
      rows: [row],
      label: daily ? date : date + " " + time,
    });
  }
  return points;
}

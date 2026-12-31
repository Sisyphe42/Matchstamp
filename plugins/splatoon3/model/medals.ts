import type { Battle } from "../../../sdk/compat";
import { medalName } from "./splatTerms";
import names from "../data/medalNames.json" with { type: "json" };

const gold = new Set([
  "真格蛤蜊运送时间No.1",
  "敌阵涂墨No.1",
  "击倒数No.1",
  "本阵涂墨No.1",
  "对战No.1",
  "夺目时间No.1",
  "计数推进No.1",
  "助攻数No.1",
  "真格区域前线把控No.1",
  "真格区域涂墨No.1",
  "同伴跳跃目标No.1",
  "涂墨点数No.1",
  "刷新最佳计数",
]);
const compact = (s: string) => s.replace(/\s/g, "");
const known = new Set(Object.values(names).map(compact));
export function medalTier(b: Battle, index: number) {
  const explicit = b.medalTiers?.[index];
  if (explicit && explicit !== "unknown") return explicit;
  const name = compact(medalName(b.medals?.[index] ?? ""));
  if (gold.has(name) || /第一名|^金/.test(name)) return "gold";
  if (known.has(name) || /第二名|^银/.test(name)) return "silver";
  return "unknown";
}
export const tierLabels = { gold: "金", silver: "银", unknown: "未分级" };
export function medalCounts(b: Battle) {
  const counts = { gold: 0, silver: 0, unknown: 0 };
  b.medals?.forEach((_, i) => counts[medalTier(b, i)]++);
  return counts;
}
export function medalOptions(b: Battle) {
  if (!b.medals?.length) return ["无徽章记录"];
  const counts = medalCounts(b);
  return [
    ...(["gold", "silver", "unknown"] as const).flatMap((t) =>
      counts[t] ? [tierLabels[t] + "徽章"] : [],
    ),
    ...b.medals,
  ];
}

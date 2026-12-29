import rotations from "./coopRotations.json";
import type { CoopShift } from "./model";
import { coopStageCanonicalName, weaponName } from "./splatTerms";

export const coopModes = {
  regular: "平时的打工",
  random1: "随机 ×1",
  random4: "随机 ×4",
  grizzco: "熊先生印章武器",
  big_run: "大型跑",
  eggstra_work: "团队打工竞赛",
} as const;
export type CoopMode = keyof typeof coopModes;

const schedule = rotations.map(([from, to, stage, mode]) => ({
  from: Date.parse(from),
  to: Date.parse(to),
  stage,
  mode: mode as CoopMode,
}));

function byTime(c: CoopShift) {
  const time = c.shiftStart ?? c.time;
  if (time == null) return;
  const entry = schedule.find((s) => s.from <= time && time < s.to);
  if (
    !entry ||
    (c.shiftStart != null && entry.from !== c.shiftStart) ||
    (c.shiftEnd != null && entry.to !== c.shiftEnd)
  )
    return;
  const stage = coopStageCanonicalName(c.stage, c.stageKey);
  if (
    stage === entry.stage ||
    (stage === "未知场地" &&
      c.shiftStart === entry.from &&
      c.shiftEnd === entry.to)
  )
    return entry.mode;
}

export function randomSlot(name: string) {
  const key = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_-]/gu, "");
  if (
    [
      "??",
      "goldenrandom",
      "goldenrotation",
      "random(rare)",
      "randomrare",
      "黄金随机",
      "金随机",
      "随机武器(稀有)",
    ].includes(key)
  )
    return "rare";
  if (
    ["?", "random", "randomrotation", "随机武器", "随机", "ランダム"].includes(
      key,
    )
  )
    return "normal";
}

function byWaves(c: CoopShift): CoopMode {
  const players = c.players;
  if (players?.length !== 4 || players.some((p) => p.disconnected))
    return "regular";
  // Only compare complete team loadouts. The extra wave has its own rules.
  const waves = [0, 1, 2]
    .map((i) => players.map((p) => p.weapons?.[i] || ""))
    .filter((weapons) => weapons.every(Boolean));
  if (waves.length < 2) return "regular";
  const bear = (w: string) => weaponName(w).startsWith("熊先生印章");
  if (waves.every((weapons) => weapons.every(bear))) return "grizzco";
  const common = new Set(
    waves[0].filter((w) => waves.every((set) => set.includes(w))),
  );
  if (common.size === 3 && new Set(waves.flat()).size > 4) return "random1";
  if (common.size < 3 && new Set(waves.flat()).size > 5) return "random4";
  return "regular";
}

export function coopMode(c: CoopShift): CoopMode {
  if (c.rule !== "regular" || c.private) return c.rule;
  const weapons = c.suppliedWeapons;
  if (weapons?.length === 4 && weapons.every(Boolean)) {
    const slots = weapons.map(randomSlot);
    if (slots.every((slot) => slot === "rare")) return "grizzco";
    if (slots.every((slot) => slot === "normal"))
      return byTime(c) === "grizzco" ? "grizzco" : "random4";
    if (slots.filter(Boolean).length === 1 && slots.includes("normal"))
      return "random1";
    return "regular";
  }
  return byTime(c) ?? byWaves(c);
}

export function coopRuleName(rule: CoopMode | CoopShift) {
  return coopModes[typeof rule === "string" ? rule : coopMode(rule)];
}

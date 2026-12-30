import { suppliedRandom, coopModes } from "../coopRotation";
import type { CoopShift } from "../model";
import {
  coopBossCanonicalName,
  coopStageCanonicalName,
  weaponName,
} from "../splatTerms";
import { stageName } from "../stageNames";
import events from "./events.json";

function group(title: string, queue?: "挑战" | "开放") {
  return { title, queue, label: queue ? `${title}（${queue}）` : title };
}

export const battles = {
  regular: group("一般比赛"),
  bankara_challenge: group("蛮颓比赛", "挑战"),
  bankara_open: group("蛮颓比赛", "开放"),
  xmatch: group("X 比赛"),
  event: group("活动比赛"),
  splatfest_open: group("祭典比赛", "开放"),
  splatfest_challenge: group("祭典比赛", "挑战"),
  tricolor: group("三色夺宝比赛"),
};
export const groups = {
  ...battles,
  coop: group(coopModes.regular),
  big_run: group(coopModes.big_run),
  eggstra_work: group(coopModes.eggstra_work),
};
export const rules = {
  nawabari: "占地对战",
  area: "真格区域",
  yagura: "真格塔楼",
  hoko: "真格鱼虎对战",
  asari: "真格蛤蜊",
  tricolor: "三色夺宝对战",
};
type Mode = keyof typeof rules;
export type Group = keyof typeof groups;
type Period = { start: number; end: number };
export type Slot = Period & { stages: string[] } & (
    | {
        kind: "battle";
        group: keyof typeof battles;
        rule: Mode;
        event?: string;
        eventGroup?: number;
      }
    | {
        kind: "coop";
        group: "coop" | "big_run" | "eggstra_work";
        rule: CoopShift["rule"];
        weapons: string[];
        boss?: string;
      }
  );
export type BattleSlot = Extract<Slot, { kind: "battle" }>;
export type Schedule = { slots: Slot[]; known: Group[]; festival?: Period };

const ruleKeys = new Map<string, Mode>([
  ["TURF_WAR", "nawabari"],
  ["AREA", "area"],
  ["LOFT", "yagura"],
  ["GOAL", "hoko"],
  ["CLAM", "asari"],
  ["TRI_COLOR", "tricolor"],
  ["Turf War", "nawabari"],
  ["Splat Zones", "area"],
  ["Tower Control", "yagura"],
  ["Rainmaker", "hoko"],
  ["Clam Blitz", "asari"],
  ["Tricolor Turf War", "tricolor"],
]);

type Fields = Record<string, unknown>;
function fields(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error();
  return value as Fields;
}
function list(value: unknown, max = 100) {
  if (!Array.isArray(value) || value.length > max) throw Error();
  return value.map(fields);
}
function label(value: unknown) {
  if (typeof value !== "string" || value.length > 160 || !value.trim())
    throw Error();
  return value.trim().replace(/\s+/g, " ");
}
function timestamp(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
  )
    throw Error();
  const ms = Date.parse(value);
  const date = value.slice(0, 10);
  if (
    !Number.isFinite(ms) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw Error();
  return ms;
}
function period(node: Fields): Period {
  const start = timestamp(node.startTime),
    end = timestamp(node.endTime);
  if (start >= end) throw Error();
  return { start, end };
}
function stage(s: Fields) {
  return stageName(label(s.name), String(s.vsStageId ?? ""));
}

function battle(
  group: keyof typeof battles,
  setting: Fields,
  time: Period,
): BattleSlot {
  const ruleField = fields(setting.vsRule);
  const rule = ruleKeys.get(label(ruleField.rule ?? ruleField.name));
  const stages = list(setting.vsStages, 2).map(stage);
  if (!rule || !stages.length) throw Error();
  const info =
    setting.leagueMatchEvent == null
      ? undefined
      : fields(setting.leagueMatchEvent);
  const id = info?.leagueMatchEventId;
  const event =
    typeof id === "string" && Object.hasOwn(events, id)
      ? events[id as keyof typeof events]
      : info?.name
        ? label(info.name)
        : undefined;
  return { ...time, kind: "battle", group, stages, rule, event };
}

function shift(rule: CoopShift["rule"], node: Fields): Slot {
  const s = fields(node.setting);
  const rawStage = fields(s.coopStage).name;
  const stages =
    rawStage === "" ? [] : [coopStageCanonicalName(label(rawStage))];
  const weapons = list(s.weapons, 5).map((w) => {
    const image = w.image == null ? undefined : fields(w.image).url;
    return (
      suppliedRandom(w, typeof image === "string" ? image : "") ??
      weaponName(label(w.name))
    );
  });
  if (
    weapons.length !== 4 &&
    !(rule === "eggstra_work" && weapons.length === 5)
  )
    throw Error();
  const king = s.boss == null ? undefined : fields(s.boss);
  const boss =
    king?.id === "Q29vcEVuZW15LTMx" || king?.name === "Random"
      ? "随机"
      : king
        ? coopBossCanonicalName(label(king.name))
        : undefined;
  return {
    ...period(node),
    kind: "coop",
    group: rule === "regular" ? "coop" : rule,
    rule,
    stages,
    weapons,
    boss,
  };
}

// A published empty group and an absent group carry different information.
export function parseSchedule(input: unknown): Schedule {
  const root = fields(input);
  if (root.errors != null && list(root.errors).length) throw Error();
  const data = fields(root.data);
  const known: Group[] = [];
  const slots: Slot[] = [];
  let festival: Period | undefined;
  function nodes(source: Fields, key: string, ...names: Group[]) {
    if (source[key] === undefined) return [];
    const rows = list(fields(source[key]).nodes);
    known.push(...names);
    return rows;
  }
  for (const [key, group, setting] of [
    ["regularSchedules", "regular", "regularMatchSetting"],
    ["xSchedules", "xmatch", "xMatchSetting"],
  ] as const) {
    for (const node of nodes(data, key, group)) {
      const time = period(node);
      if (node[setting] !== null)
        slots.push(battle(group, fields(node[setting]), time));
    }
  }
  for (const [key, open, challenge, setting, mode] of [
    [
      "bankaraSchedules",
      "bankara_open",
      "bankara_challenge",
      "bankaraMatchSettings",
      "bankaraMode",
    ],
    [
      "festSchedules",
      "splatfest_open",
      "splatfest_challenge",
      "festMatchSettings",
      "festMode",
    ],
  ] as const) {
    for (const node of nodes(data, key, open, challenge)) {
      const time = period(node);
      if (node[setting] === null) continue;
      for (const item of list(node[setting], 2)) {
        const m = item[mode];
        if (
          m !== "CHALLENGE" &&
          m !== (mode === "festMode" ? "REGULAR" : "OPEN")
        )
          throw Error();
        slots.push(battle(m === "CHALLENGE" ? challenge : open, item, time));
      }
    }
  }
  for (const [eventGroup, node] of nodes(
    data,
    "eventSchedules",
    "event",
  ).entries()) {
    const periods = list(node.timePeriods).map(period);
    if (!periods.length) throw Error();
    const entry = battle("event", fields(node.leagueMatchSetting), periods[0]);
    for (const time of periods) slots.push({ ...entry, ...time, eventGroup });
  }
  if (data.currentFest !== undefined) known.push("tricolor");
  if (data.currentFest != null) {
    const fest = fields(data.currentFest);
    if (fest.startTime != null) festival = period(fest);
    const stages = list(fest.tricolorStages ?? []).map(stage);
    if (!stages.length && fest.tricolorStage)
      stages.push(stage(fields(fest.tricolorStage)));
    if (fest.midtermTime != null)
      slots.push({
        ...period({ startTime: fest.midtermTime, endTime: fest.endTime }),
        kind: "battle",
        group: "tricolor",
        rule: "tricolor",
        stages,
      });
  }
  const coop = fields(data.coopGroupingSchedule ?? {});
  for (const [key, group, rule] of [
    ["regularSchedules", "coop", "regular"],
    ["bigRunSchedules", "big_run", "big_run"],
    ["teamContestSchedules", "eggstra_work", "eggstra_work"],
  ] as const)
    for (const node of nodes(coop, key, group)) slots.push(shift(rule, node));
  if (!slots.length || slots.length > 500) throw Error();
  slots.sort((a, b) => a.start - b.start);
  return { slots, known, festival };
}

export function phase(slot: Period, now: number) {
  return now < slot.start ? "next" : now < slot.end ? "now" : "past";
}

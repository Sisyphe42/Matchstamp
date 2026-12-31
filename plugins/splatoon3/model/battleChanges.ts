import { getLanguage, msg, uiLabel } from "../i18n";
import { term } from "../i18n/game";
import {
  day,
  duration,
  type Battle,
  type CoopShift,
} from "../../../sdk/compat";
import { lobbyName, modeName } from "./labels";
import { stageName } from "./stageNames";

export const fieldNames: Record<string, string> = {
  sourceId: "来源记录编号",
  extra: "上传编号",
  sourceAgent: "采集工具",
  sourceCreated: "上传时间",
  sourcePeriod: "轮换编号",
  stageKey: "场地键",
  sourceNote: "站内公开备注",
  sourceLink: "站内关联链接",
  automated: "自动上传",
  eventName: "活动名称",
  eventKey: "活动编号",
  festDragon: "祭典倍率赛",
  conchClash: "海螺争夺战",
  ourTeamInk: "己方总涂地",
  theirTeamInk: "对方总涂地",
  thirdTeamInk: "第三队总涂地",
  rankExpBefore: "赛前段位分",
  rankExpAfter: "赛后段位分",
  cashBefore: "赛前金钱",
  cashAfter: "赛后金钱",
  weaponKey: "武器键",
  time: "开局时间",
  stage: "地图",
  weapon: "武器",
  mode: "规则",
  lobby: "模式",
  duration: "局时",
  version: "版本",
  result: "结果",
  ko: "KO",
  kills: "纯击倒",
  totalKills: "合计",
  assists: "助攻",
  deaths: "阵亡",
  specials: "特殊武器",
  ink: "涂地量",
  ours: "己方分数",
  theirs: "对方分数",
  third: "第三队占比",
  signal: "信号",
  teamRank: "队内排名",
  levelBefore: "赛前等级",
  levelAfter: "赛后等级",
  challengeWins: "挑战胜场",
  challengeLosses: "挑战负场",
  cloutBefore: "赛前贡献度",
  cloutAfter: "赛后贡献度",
  cloutChange: "获得贡献度",
  scoreUnit: "计分单位",
  players: "队伍成员",
  medals: "徽章",
  medalTiers: "徽章等级",
  rankBefore: "赛前段位",
  rankAfter: "赛后段位",
  rankExpChange: "段位分变化",
  rankUp: "升段战",
  powerBefore: "赛前战力",
  powerAfter: "赛后战力",
  powerKind: "战力类型",
  replayCode: "对战记忆",
  teams: "队伍信息",
  issue: "有效性",
  title: "标题",
  notes: "笔记",
  tags: "标签",
  favorite: "收藏",
  session: "场次",
};

export const sourceLabels: Record<string, string> = {
  ...fieldNames,
  predictedKing: "排班预计头目",
  scenarioCode: "剧本码",
  kingKey: "头目键",
  waves: "波次",
  bosses: "巨大鲑鱼",
  suppliedWeapons: "提供武器",
  jobScore: "打工分数",
  jobPoint: "获得点数",
  jobRate: "评价倍率",
  jobBonus: "奖励",
  shiftStart: "排班开始",
  shiftEnd: "排班结束",
  kingMeter: "头目槽",
  cleared: "通关结果",
  gradePointDelta: "评价变化",
  scales: "鳞片",
  king: "头目",
  kingDefeated: "讨伐结果",
  goldenEggs: "金鲑鱼卵",
  powerEggs: "鲑鱼卵",
  private: "私人打工",
  gradeBefore: "打工前评价",
  gradePointBefore: "打工前评价点数",
  grade: "评价",
  gradePoint: "评价点数",
  clearedWaves: "通关波数",
  hazardLevel: "危险度",
};

export function coopChangeLabels(before: CoopShift, after: CoopShift) {
  const fields = (
    Object.keys({ ...before, ...after }) as (keyof CoopShift)[]
  ).filter(
    (key) =>
      key !== "extra" &&
      JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
  return (
    fields
      .map((key) => uiLabel(sourceLabels[key] ?? key))
      .join(getLanguage() === "en" ? ", " : "、") || msg("来源信息")
  );
}

function summary(b: Battle, key: keyof Battle) {
  const value = key === "extra" ? b.extra?.["上传编号"] : b[key];
  if (key === "issue" && !value) return msg("可计入双队统计");
  if (value == null || value === "") return msg("未填");
  switch (key) {
    case "sourceCreated":
      return new Date(b.sourceCreated!).toLocaleString(getLanguage());
    case "time":
      return day(b.time) + " " + new Date(b.time!).toTimeString().slice(0, 8);
    case "duration":
      return duration(b.duration);
    case "mode":
      return term(modeName(b.mode));
    case "stage":
      return term(stageName(b.stage));
    case "lobby":
      return term(lobbyName(b.lobby));
    case "weapon":
    case "eventName":
      return term(String(value));
    case "source":
    case "scoreUnit":
    case "issue":
      return uiLabel(String(value));
    case "result":
      return msg(value === "win" ? "胜" : value === "lose" ? "负" : "其他");
    case "tags":
      return b.tags?.join(getLanguage() === "en" ? ", " : "、") || msg("无");
    case "medalTiers":
      return (
        b.medalTiers
          ?.map((t) =>
            msg(t === "gold" ? "金" : t === "silver" ? "银" : "未分级"),
          )
          .join(getLanguage() === "en" ? ", " : "、") || msg("无")
      );
    case "medals":
      return (
        b.medals?.map(term).join(getLanguage() === "en" ? ", " : "、") ||
        msg("无")
      );
    case "rankExpChange":
      return typeof value === "number" && value > 0
        ? "+" + value
        : String(value);
    case "teams":
      return (
        b.teams
          ?.map((t) =>
            [t.name, t.role, t.streak != null ? msg("{0}连胜", t.streak) : ""]
              .filter(Boolean)
              .join("/"),
          )
          .filter(Boolean)
          .join(" vs ") ||
        (b.teams?.length ? msg("{0} 队", b.teams.length) : msg("无"))
      );
    case "players":
      return (
        b.players
          ?.map((t) => t.length)
          .join(getLanguage() === "zh-CN" ? " 对 " : " vs ") || msg("无")
      );
  }
  if (typeof value === "boolean") return msg(value ? "是" : "否");
  return String(value);
}
export function changes(a: Battle, b: Battle, keys = Object.keys(fieldNames)) {
  const result: { field: string; before: string; after: string }[] = [];
  for (const key of keys) {
    const k = key as keyof Battle;
    if (JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
    const before = summary(a, k),
      after = summary(b, k);
    if (before === after && key === "players") {
      const changed = b.players?.flatMap((team, i) =>
        team.filter(
          (p, j) => JSON.stringify(a.players?.[i]?.[j]) !== JSON.stringify(p),
        ),
      ).length;
      if (changed)
        result.push({
          field: msg("成员资料"),
          before: msg("原阵容"),
          after: msg("更新 {0} 名成员", changed),
        });
    } else if (before !== after) {
      result.push({ field: uiLabel(fieldNames[k] || k), before, after });
    }
  }
  return result;
}
export function diff(a: Battle, b: Battle, keys?: string[]) {
  return changes(a, b, keys)
    .map((item) => item.field + " " + item.before + " → " + item.after)
    .join(getLanguage() === "en" ? ", " : getLanguage() === "ja" ? "、" : "，");
}

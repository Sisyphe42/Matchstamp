import {
  type Scope,
  defaultGameId,
  gameId,
  type Battle,
  type CoopShift,
  type Profile,
} from "../../../sdk/compat/index.js";
import gearNames from "../data/gearNames.json" with { type: "json" };
import medalNames from "../data/medalNames.json" with { type: "json" };
import byname from "../data/byname.json" with { type: "json" };
import { stageName } from "./stageNames.js";
import {
  BUNDLED_BRAND_ALIASES,
  BUNDLED_COOP_ENEMY_ALIASES,
  BUNDLED_COOP_SKIN_ALIASES,
  BUNDLED_SKILL_ALIASES,
  BUNDLED_SPECIAL_ALIASES,
  BUNDLED_SUB_ALIASES,
  BUNDLED_WEAPON_ALIASES,
} from "./splatAliases.js";

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_'"’·\-()]/gu, "");

// The first label in each icon alias group is its Simplified Chinese name.
function terms(
  groups: [string, string[]][],
  extra: Record<string, string> = {},
) {
  const map = new Map<string, string>();
  for (const [stem, names] of groups) {
    for (const name of [stem, ...names]) {
      if (!/\p{Script=Han}/u.test(name) || /[ぁ-ヿ]/u.test(name))
        map.set(norm(name), names[0]);
    }
  }
  for (const [name, zh] of Object.entries(extra)) map.set(norm(name), zh);
  return (name: string) => map.get(norm(name)) ?? name.trim();
}

export const weaponName = terms(BUNDLED_WEAPON_ALIASES, {
  Random: "随机武器",
  "Random (Rare)": "随机武器（稀有）",
});

const adjectives = new Map(Object.entries(byname.adjective));
const subjects = new Map(Object.entries(byname.subject));
function playerTitle(title: string) {
  if (title.length > 160) return title;
  const words = title.trim().replace(/\s+/gu, " ").replace(/’/gu, "'");
  for (let i = words.indexOf(" "); i > 0; i = words.indexOf(" ", i + 1)) {
    const first = adjectives.get(words.slice(0, i));
    const last = subjects.get(words.slice(i + 1));
    if (first && last) return first + last;
  }
  return title;
}
const sub = terms(BUNDLED_SUB_ALIASES);
const special = terms(BUNDLED_SPECIAL_ALIASES);
const brand = terms(BUNDLED_BRAND_ALIASES);
const ability = terms(BUNDLED_SKILL_ALIASES);
export const gearName = terms([], gearNames);
export const medalName = terms([], medalNames);
const uniform = terms(BUNDLED_COOP_SKIN_ALIASES);
export const coopGradeName = terms([], {
  Apprentice: "新手",
  "Part-Timer": "半吊子",
  "Go-Getter": "独当一面",
  Overachiever: "熟练",
  Profreshional: "达人",
  "Profreshional +1": "达人+1",
  "Profreshional +2": "达人+2",
  "Profreshional +3": "达人+3",
  "Eggsecutive VP": "传说",
});
const tideKey = terms([], {
  "Low Tide": "low",
  "High Tide": "high",
  "Mid Tide": "normal",
  "Normal Tide": "normal",
  mid: "normal",
});
const stageAlias = terms([], {
  漂浮巨轮: "漂浮落难船",
  生筋子学院: "生筋子系统交流道遗址",
  发电所: "麦年海洋发电所",
  烟熏工房: "时不知鲑烟熏工房",
  斗技场: "鲑鱼心脏斗技场",
  "Multiple Sites": "各地同时发生",
});
export function coopStageCanonicalName(stage: string, key?: string) {
  return stageName(stageAlias(stage.trim()), key);
}
export const coopBossCanonicalName = terms(BUNDLED_COOP_ENEMY_ALIASES, {
  ヨコヅナ: "横纲",
  タツ: "辰龙",
  ジョー: "巨颚",
  オカシラ連合: "头目联合",
  Triumvirate: "头目联合",
  Snatcher: "拾蛋鱼",
  Smallfry: "小鲑鱼",
  Chum: "鲑鱼",
  Cohock: "大胖鱼",
  爆弹: "炸弹鱼",
  高塔: "高塔鱼",
  潜鱼: "潜水鱼",
  直升机鲑鱼: "走私鱼",
});
export const coopEventCanonicalName = terms([], {
  搬运车: "走私鱼来袭",
  巨大龙卷风: "巨型龙卷风",
  烤架鱼: "烤架鱼进发",
  泥鲑鱼: "泥鲑鱼喷发",
  "Cohock Charge": "大胖鱼大量出现",
  Fog: "雾",
  "Giant Tornado": "巨型龙卷风",
  "Goldie Seeking": "寻找金鲑鱼",
  "Mudmouth Eruptions": "泥鲑鱼喷发",
  Rush: "狂潮",
  "The Griller": "烤架鱼进发",
  Griller: "烤架鱼进发",
  "The Mothership": "走私鱼来袭",
  Mothership: "走私鱼来袭",
  Normal: "普通",
});
export const coopFailReasonName = terms([], {
  全员阵亡: "全军覆没",
  金蛋不足: "时间到",
  "Wipe out": "全军覆没",
  "Wipeout!": "全军覆没",
  "Time is up": "时间到",
  "Time Up": "时间到",
});

// Only run on newly parsed records or freshly decoded storage, before editing.
export function localizeBattle(b: Battle) {
  const splatNet = b.source === "SplatNet 3";
  if (!splatNet && b.source !== "stat.ink" && b.source !== "Splashcat") return;
  const manual = new Set(b.extra?.["手改字段"]?.split(","));
  // Older SplatNet exports copied display names into the source key fields.
  if (splatNet) {
    if (b.stageKey === b.stage) delete b.stageKey;
    if (b.weaponKey === b.weapon) delete b.weaponKey;
  }
  if (!manual.has("stage")) b.stage = stageName(b.stage, b.stageKey);
  if (!manual.has("weapon")) b.weapon = weaponName(b.weapon);
  if (b.medals && !manual.has("medals"))
    b.medals = [...new Set(b.medals.map(medalName))];
  if (manual.has("players")) return;
  for (const team of b.players ?? []) {
    for (const p of team) {
      if (splatNet && p.weaponKey === p.weapon) delete p.weaponKey;
      if (p.title) p.title = playerTitle(p.title);
      p.weapon = weaponName(p.weapon);
      if (p.sub) p.sub = sub(p.sub);
      if (p.special) p.special = special(p.special);
      for (const g of p.gear ?? []) {
        if (g.name) g.name = gearName(g.name);
        if (g.brand) g.brand = brand(g.brand);
        g.main = ability(g.main);
        if (g.subs) g.subs = g.subs.map(ability);
      }
    }
  }
}

export function localizeCoop(c: CoopShift) {
  if (c.source !== "stat.ink" && c.source !== "SplatNet 3") return;
  c.stage = coopStageCanonicalName(c.stage, c.stageKey);
  if (c.gradeBefore) c.gradeBefore = coopGradeName(c.gradeBefore);
  if (c.grade) c.grade = coopGradeName(c.grade);
  if (c.king) {
    const old = c.king;
    c.king = coopBossCanonicalName(old);
    const hp = c.recording?.kingHp;
    if (old !== c.king && hp && Object.hasOwn(hp, old)) {
      hp[c.king] = hp[old];
      delete hp[old];
    }
  }
  if (c.predictedKing) c.predictedKing = coopBossCanonicalName(c.predictedKing);
  if (c.extra?.["失败原因"])
    c.extra["失败原因"] = coopFailReasonName(c.extra["失败原因"]);
  if (c.suppliedWeapons) c.suppliedWeapons = c.suppliedWeapons.map(weaponName);
  for (const b of c.bosses ?? []) b.name = coopBossCanonicalName(b.name);
  for (const w of c.waves ?? []) {
    if (w.tide) w.tide = tideKey(w.tide);
    if (w.event) w.event = coopEventCanonicalName(w.event);
    if (w.specialUses) w.specialUses = w.specialUses.map(special);
  }
  for (const p of c.players ?? []) {
    if (p.title) p.title = playerTitle(p.title);
    if (p.weapons) p.weapons = p.weapons.map(weaponName);
    if (p.special) p.special = special(p.special);
    if (p.uniform) p.uniform = uniform(p.uniform);
  }
}

export function localizeImportedProfile(p: Profile) {
  if (gameId(p) !== defaultGameId) return;
  const changed = {
    weapon: new Map<string, string>(),
    stage: new Map<string, string>(),
  };
  for (const b of p.battles) {
    const { weapon, stage } = b;
    localizeBattle(b);
    if (b.weapon !== weapon) changed.weapon.set(weapon, b.weapon);
    if (b.stage !== stage) changed.stage.set(stage, b.stage);
  }
  // Saved exact filters must still include unchanged manual rows of the same name.
  function updateScope(scope?: Scope) {
    if (!scope?.fields) return;
    for (const field of ["weapon", "stage"] as const) {
      const values = scope.fields[field];
      if (!values || !changed[field].size) continue;
      const next = values.flatMap((v) => {
        const label = changed[field].get(v);
        if (!label) return [v];
        return p.battles.some((b) => b[field] === v) ? [v, label] : [label];
      });
      scope.fields[field] = [...new Set(next)];
    }
  }
  updateScope(p.prefs.scope as Scope | undefined);
  for (const view of (p.prefs.views as { q: Scope }[] | undefined) ?? [])
    updateScope(view.q);
  for (const c of p.coops ?? []) localizeCoop(c);
  // Undo compares whole snapshots to the current records.
  for (const revision of p.history) {
    if (revision.before) localizeBattle(revision.before);
    if (revision.after) localizeBattle(revision.after);
  }
  for (const batch of p.batches) {
    for (const change of batch.coopChanges ?? []) {
      localizeCoop(change.before);
      localizeCoop(change.after);
    }
  }
}

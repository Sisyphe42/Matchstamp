import type { Battle, CoopShift, Player, Profile } from "../../../sdk/compat";
import { example } from "./workspaceCore";
import { demoCoops, demoRuleBattles, demoViews } from "./demoData";
import {
  coopBossCanonicalName,
  coopEventCanonicalName,
  coopFailReasonName,
  coopStageCanonicalName,
} from "../import/coopImport";

function isSampleBattleId(id: string): boolean {
  const m = /^sample-(\d+)$/.exec(id);
  if (!m) return false;
  const idx = Number(m[1]);
  return Number.isInteger(idx) && idx >= 0 && idx <= 59;
}

const LEGACY_DEMO_GEAR_NAMES = new Set([
  "工作帽",
  "复刻夹克",
  "高帮球鞋",
  "战术护目镜",
  "暗影连帽衫",
  "厚底短靴",
  "复古头盔",
  "工装马甲",
  "重型工装靴",
  "渔夫帽",
  "学院风卫衣",
  "轻便跑鞋",
  "棒球反戴帽",
  "机能冲锋衣",
  "竞速钉鞋",
  "经典贝雷帽",
  "条纹针织衫",
  "帆布板鞋",
]);

const LEGACY_DEMO_PLAYER_NAMES = new Set([
  "我",
  "小墨",
  "浪花",
  "阿鲑",
  "海盐",
  "潮汐",
  "浮标",
  "Sora",
  "Kaito99",
  "しお",
  "Mochi",
  "はるき",
  "Yuzu_07",
  "おかか",
  "NekoWave",
  "いえもん",
  "Riku3",
  "まぐろ",
  "TacoInk",
  "すだち",
  "Luna.x",
  "こはく",
  "Kira24",
  "たこやき",
  "Vex88",
  "あおい",
  "Peko",
  "わかば",
  "Zeph",
  "みかん",
  "Nori_5",
  "くるみ",
]);

function isLegacyDemoPlayerName(name?: string): boolean {
  if (!name) return false;
  return LEGACY_DEMO_PLAYER_NAMES.has(name) || /^选手\s*\d+$/.test(name);
}

function needsBattleEnrichment(b: Battle): boolean {
  if (!isSampleBattleId(b.id)) return false;
  if (!b.rankAfter && !b.medals?.length) return true;
  if (
    b.players?.some((team) =>
      team.some((p) => !p.nameplate || isLegacyDemoPlayerName(p.name)),
    )
  )
    return true;
  if (
    b.players?.some((team) =>
      team.some((p) =>
        p.gear?.some(
          (g) => (g.name && LEGACY_DEMO_GEAR_NAMES.has(g.name)) || !g.brand,
        ),
      ),
    )
  )
    return true;
  return false;
}

function cloneGear(gear: Player["gear"]): Player["gear"] {
  return gear?.map((piece) => ({
    ...piece,
    ...(piece.subs ? { subs: [...piece.subs] } : {}),
  }));
}

function cloneNameplate(np: Player["nameplate"]): Player["nameplate"] {
  if (!np) return undefined;
  return {
    ...np,
    ...(np.badges ? { badges: [...np.badges] } : {}),
  };
}

function mergeSampleGear(
  current: Player["gear"],
  ref: Player["gear"],
): Player["gear"] {
  if (!ref) return current;
  if (!current) return cloneGear(ref);
  return current.map((piece, idx) => {
    const refPiece = ref.find((r) => r.slot === piece.slot) || ref[idx];
    if (!refPiece) return piece;
    const nextName =
      refPiece.name && (!piece.name || LEGACY_DEMO_GEAR_NAMES.has(piece.name))
        ? refPiece.name
        : piece.name;
    const nextBrand =
      !piece.brand && refPiece.brand ? refPiece.brand : piece.brand;
    if (nextName !== piece.name || nextBrand !== piece.brand) {
      return {
        ...piece,
        ...(nextName ? { name: nextName } : {}),
        ...(nextBrand ? { brand: nextBrand } : {}),
      };
    }
    return piece;
  });
}

function mergeSamplePlayers(
  current: Player[][] | undefined,
  sample: Player[][] | undefined,
): Player[][] | undefined {
  if (!sample) return current;
  if (!current) {
    return sample.map((team) =>
      team.map((player) => ({
        ...player,
        ...(player.nameplate
          ? { nameplate: cloneNameplate(player.nameplate) }
          : {}),
        ...(player.gear ? { gear: cloneGear(player.gear) } : {}),
      })),
    );
  }
  return current.map((team, ti) =>
    team.map((player, si) => {
      const ref = sample[ti]?.[si];
      if (!ref) return player;
      const gear = mergeSampleGear(player.gear, ref.gear);
      return {
        ...player,
        ...(isLegacyDemoPlayerName(player.name) ? { name: ref.name } : {}),
        ...(player.tag === undefined && ref.tag !== undefined
          ? { tag: ref.tag }
          : {}),
        ...(player.title === undefined && ref.title !== undefined
          ? { title: ref.title }
          : {}),
        ...(player.crown === undefined && ref.crown !== undefined
          ? { crown: ref.crown }
          : {}),
        ...(player.nameplate === undefined && ref.nameplate !== undefined
          ? { nameplate: cloneNameplate(ref.nameplate) }
          : {}),
        ...(gear ? { gear } : {}),
      };
    }),
  );
}

function mergeSampleBattle(b: Battle, ref: Battle): Battle {
  return {
    ...b,
    rankBefore: b.rankBefore ?? ref.rankBefore,
    rankAfter: ref.rankAfter,
    rankExpChange: b.rankExpChange ?? ref.rankExpChange,
    ...(b.rankUp === undefined && ref.rankUp ? { rankUp: ref.rankUp } : {}),
    powerKind: b.powerKind ?? ref.powerKind,
    powerBefore: b.powerBefore ?? ref.powerBefore,
    powerAfter: b.powerAfter ?? ref.powerAfter,
    ...(ref.medals?.length ? { medals: [...ref.medals] } : {}),
    ...(b.replayCode === undefined && ref.replayCode
      ? { replayCode: ref.replayCode }
      : {}),
    teams: b.teams ?? ref.teams?.map((t) => ({ ...t })),
    players: mergeSamplePlayers(b.players, ref.players),
  };
}

const previousRotations = new Map([
  ["demo-coop-10", ["新叶射击枪", "电动马达滚筒", "桶装旋转枪", "双重清洁枪"]],
  ["demo-coop-12", ["斯普拉射击枪", "斯普拉机动枪", ".96加仑", "飞溅泼桶"]],
]);

function hasOriginalRotation(c: CoopShift) {
  const old = previousRotations.get(c.id);
  return (
    !!old &&
    c.source === "演示" &&
    (!c.suppliedWeapons ||
      (c.suppliedWeapons.length === 4 &&
        old.every((name, i) => c.suppliedWeapons![i] === name))) &&
    c.players?.length === 4 &&
    c.players.every(
      (p, i) =>
        p.weapons?.length === 3 &&
        p.weapons.every((name, j) => name === old[(i + j) % 4]),
    )
  );
}

const LEGACY_COOP_WEAPONS = new Map([
  ["洗洁精", "回旋泼桶"],
  ["九六加仑", ".96加仑"],
  ["斯普拉泼桶", "飞溅泼桶"],
  ["长热泡枪", "远距爆破枪"],
  ["重桶旋转枪", "桶装旋转枪"],
  ["双枪杜宾", "双重清洁枪"],
]);

/**
 * Losslessly upgrades legacy `demo-splatoon3` profiles:
 * - Backfills 12 Salmon Run shifts when `coops === undefined` (respects empty `[]`).
 * - Enriches `sample-0..59` battles missing `rankAfter` and `medals`, preserving all
 *   user edits (`notes`, `tags`, `favorite`, `title`, `session`, `extra`).
 * - Backfills preset views only when `prefs.views === undefined`.
 * - Preserves `media`, `history`, `batches`, `name`, and all existing `prefs`.
 */
export function upgradeDemoProfile(p: Profile): Profile {
  if (p.id !== "demo-splatoon3" || !p.demo || p.game) return p;

  const needsCoops = p.coops === undefined;
  const needsCoopNames = Boolean(
    p.coops?.some(
      (c) =>
        c.id.startsWith("demo-coop-") &&
        (c.stage === "漂浮巨轮" ||
          c.stage === "生筋子学院" ||
          hasOriginalRotation(c) ||
          c.suppliedWeapons === undefined ||
          c.jobPoint === undefined ||
          c.bosses?.some((b) => b.name === "爆弹" || b.name === "高塔") ||
          c.waves?.some(
            (w) =>
              w.event === "搬运车" ||
              w.event === "巨大龙卷风" ||
              w.event === "烤架鱼",
          ) ||
          c.extra?.["失败原因"] === "全员阵亡" ||
          c.extra?.["失败原因"] === "金蛋不足" ||
          c.players?.some(
            (pl) =>
              isLegacyDemoPlayerName(pl.name) ||
              pl.uniform === undefined ||
              pl.special === undefined ||
              pl.weapons?.some((w) => LEGACY_COOP_WEAPONS.has(w)),
          )),
    ),
  );
  const needsViews = p.prefs.views === undefined;
  const needsBattles = p.battles.some(needsBattleEnrichment);
  const addRules =
    !p.demoRulesAdded && p.battles.some((b) => isSampleBattleId(b.id));

  let battles = p.battles;
  if (needsBattles) {
    const refById = new Map(example().battles.map((b) => [b.id, b]));
    battles = p.battles.map((b) => {
      if (!needsBattleEnrichment(b)) return b;
      const ref = refById.get(b.id);
      return ref ? mergeSampleBattle(b, ref) : b;
    });
  }

  if (addRules) {
    const existing = new Set(battles.map((b) => b.id));
    battles = battles.concat(
      demoRuleBattles().filter((b) => !existing.has(b.id)),
    );
  }

  let coops = p.coops;
  if (needsCoops) {
    coops = demoCoops();
  } else if (needsCoopNames && p.coops) {
    const refCoopById = new Map(demoCoops().map((c) => [c.id, c]));
    const next = p.coops.map((c) => {
      if (!c.id.startsWith("demo-coop-")) return c;
      const ref = refCoopById.get(c.id);
      if (!ref) return c;
      const refreshRotation = hasOriginalRotation(c);
      const stage = coopStageCanonicalName(c.stage);
      const bosses = c.bosses?.map((b) => {
        const name = coopBossCanonicalName(b.name);
        return name === b.name ? b : { ...b, name };
      });
      const waves = c.waves?.map((w, wi) => {
        const event = w.event ? coopEventCanonicalName(w.event) : w.event;
        const specialUses = w.specialUses ?? ref.waves?.[wi]?.specialUses;
        if (event === w.event && specialUses === w.specialUses) return w;
        return {
          ...w,
          ...(event !== undefined ? { event } : {}),
          ...(specialUses !== undefined ? { specialUses } : {}),
        };
      });
      const oldFail = c.extra?.["失败原因"];
      const nextFail = oldFail ? coopFailReasonName(oldFail) : undefined;
      const extra =
        oldFail && nextFail !== oldFail
          ? { ...c.extra, 失败原因: nextFail! }
          : c.extra;
      const players = c.players?.map((pl, idx) => {
        const refPl = ref.players?.[idx];
        const name = isLegacyDemoPlayerName(pl.name) && refPl?.name;
        const weapons = refreshRotation
          ? refPl?.weapons
          : pl.weapons?.some((w) => LEGACY_COOP_WEAPONS.has(w))
            ? pl.weapons.map((w) => LEGACY_COOP_WEAPONS.get(w) ?? w)
            : undefined;
        const special = pl.special === undefined ? refPl?.special : undefined;
        const uniform = pl.uniform === undefined ? refPl?.uniform : undefined;
        const tag = pl.tag === undefined ? refPl?.tag : undefined;
        const title = pl.title === undefined ? refPl?.title : undefined;
        const nameplate =
          pl.nameplate === undefined && refPl?.nameplate
            ? cloneNameplate(refPl.nameplate)
            : undefined;
        if (
          !name &&
          !weapons &&
          !special &&
          !uniform &&
          !tag &&
          !title &&
          !nameplate
        )
          return pl;
        return {
          ...pl,
          ...(name ? { name } : {}),
          ...(weapons ? { weapons } : {}),
          ...(special ? { special } : {}),
          ...(uniform ? { uniform } : {}),
          ...(tag ? { tag } : {}),
          ...(title ? { title } : {}),
          ...(nameplate ? { nameplate } : {}),
        };
      });
      const changed =
        stage !== c.stage ||
        extra !== c.extra ||
        (c.suppliedWeapons === undefined && ref.suppliedWeapons !== undefined) ||
        (c.jobPoint === undefined && ref.jobPoint !== undefined) ||
        Boolean(bosses?.some((b, i) => b !== c.bosses?.[i])) ||
        Boolean(waves?.some((w, i) => w !== c.waves?.[i])) ||
        Boolean(players?.some((pl, i) => pl !== c.players?.[i]));
      if (!changed) return c;
      return {
        ...c,
        stage,
        ...(extra ? { extra } : {}),
        ...(bosses ? { bosses } : {}),
        ...(waves ? { waves } : {}),
        ...(players ? { players } : {}),
        ...((refreshRotation || c.suppliedWeapons === undefined) &&
        ref.suppliedWeapons
          ? { suppliedWeapons: [...ref.suppliedWeapons] }
          : {}),
        ...(c.jobPoint === undefined && ref.jobPoint !== undefined
          ? {
              jobPoint: ref.jobPoint,
              jobScore: ref.jobScore,
              jobRate: ref.jobRate,
              jobBonus: ref.jobBonus,
            }
          : {}),
      };
    });
    if (next.some((c, i) => c !== p.coops?.[i])) coops = next;
  }

  if (coops === p.coops && !needsViews && battles === p.battles) return p;

  return {
    ...p,
    battles,
    ...(addRules ? { demoRulesAdded: true } : {}),
    ...(coops !== p.coops ? { coops } : {}),
    ...(needsViews ? { prefs: { ...p.prefs, views: demoViews() } } : {}),
  };
}

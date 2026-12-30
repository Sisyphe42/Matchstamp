import { aggregate, dateKey, grouped, summary } from "../../sdk/analysis";
import { coopRuleName, coopStageCanonicalName } from "../coopImport";
import { modeName } from "../labels";
import { statisticalRule } from "../battleRules";
import { isValid, keys, measure } from "../metrics";
import type { Battle, CoopShift, Profile } from "../model";
import {
  Access,
  paginate,
  privateFields,
  requireAccess,
  short,
  type Item,
} from "./access";
import type { Query } from "./protocol";
import { readHighlights } from "./highlights";

type Row = Battle | CoopShift;
const isBattle = (r: Row): r is Battle => "result" in r;
const outcome = (r: Row) =>
  isBattle(r)
    ? r.result
    : r.cleared == null
      ? "other"
      : r.cleared
        ? "clear"
        : "fail";
const mode = (r: Row) => (isBattle(r) ? r.mode : r.rule);
const stage = (r: Row) =>
  isBattle(r) ? r.stage : coopStageCanonicalName(r.stage);
const label = (r: Row, generic: boolean) =>
  isBattle(r) ? (generic ? r.mode : modeName(r.mode)) : coopRuleName(r);

function selected(p: Profile, q: Query, forAnalysis = false) {
  const coop = q.kind === "coop";
  requireAccess(!coop || !p.game, "自建游戏没有打工记录。");
  requireAccess(!coop || !q.weapon, "打工记录不支持按单一武器筛选。");
  requireAccess(
    !q.from || !q.to || q.from <= q.to,
    "起始日须早于或等于结束日。",
  );
  const all: Row[] = coop ? (p.coops ?? []) : p.battles;
  return all
    .filter((r) => {
      if (q.from || q.to) {
        const day = dateKey(r.time);
        if (!day || (q.from && day < q.from) || (q.to && day > q.to))
          return false;
      }
      if (q.mode) {
        const byRule = forAnalysis && !p.game && isBattle(r);
        const key = byRule ? statisticalRule(r) : mode(r);
        if (
          q.mode !== key &&
          q.mode !== (byRule ? modeName(key) : label(r, !!p.game))
        )
          return false;
      }
      return (
        (!q.outcome || q.outcome === outcome(r)) &&
        (!q.stage || q.stage === r.stage || q.stage === stage(r)) &&
        (!q.weapon || (isBattle(r) && q.weapon === r.weapon))
      );
    })
    .sort((a, b) => (b.time ?? -Infinity) - (a.time ?? -Infinity))
    .slice(0, q.recent);
}

function brief(p: Profile, r: Row, access: Access) {
  const kind = isBattle(r) ? "battle" : "coop";
  return {
    handle: access.handle(kind, r.id),
    kind,
    time: r.time,
    date: dateKey(r.time),
    outcome: outcome(r),
    mode: short(mode(r)),
    modeLabel: short(label(r, !!p.game)),
    stage: short(stage(r)),
    favorite: !!r.favorite,
    ...(isBattle(r)
      ? {
          duration: r.duration,
          weapon: short(r.weapon),
          eligible: p.game ? r.result !== "other" : isValid(r),
        }
      : {
          goldenEggs: r.goldenEggs,
          powerEggs: r.powerEggs,
          clearedWaves: r.clearedWaves,
          hazardLevel: r.hazardLevel,
        }),
    ...(access.grants.privateText && isBattle(r)
      ? { title: short(r.title) }
      : {}),
  };
}

export function listRecords(p: Profile, q: Query, access: Access) {
  const { items, ...page } = paginate(selected(p, q), q);
  return { ...page, items: items.map((r) => brief(p, r, access)) };
}

function stats(rows: Row[], kind: Query["kind"], generic: boolean) {
  if (kind === "coop") {
    const coops = rows.filter((r): r is CoopShift => !isBattle(r));
    const mean = (field: "goldenEggs" | "powerEggs" | "hazardLevel") => {
      const { numerator, denominator } = aggregate(coops, (r) =>
        r[field] != null ? [r[field], 1] : undefined,
      );
      return {
        samples: denominator,
        mean: denominator ? numerator / denominator : null,
      };
    };
    const cleared = coops.filter((r) => r.cleared === true).length;
    const settled = coops.filter((r) => r.cleared != null).length;
    return {
      count: rows.length,
      cleared,
      settled,
      clearRate: settled ? (100 * cleared) / settled : null,
      goldenEggs: mean("goldenEggs"),
      powerEggs: mean("powerEggs"),
      hazardLevel: mean("hazardLevel"),
    };
  }
  const battles = rows.filter(isBattle);
  if (generic) return summary(battles);
  const valid = battles.filter(isValid);
  const metrics = Object.fromEntries(
    keys.map((key) => {
      const { used, value, label } = measure(valid, key, "场均");
      return [key, { samples: used.length, value: value ?? null, label }];
    }),
  );
  return {
    ...summary(valid),
    unsettled: battles.filter((b) => b.result === "other").length,
    count: rows.length,
    excluded: rows.length - valid.length,
    metrics,
  };
}

export function analyze(
  p: Profile,
  q: Query & { groupBy?: "date" | "outcome" | "weapon" | "mode" | "stage" },
) {
  const rows = selected(p, q, true);
  const totals = stats(rows, q.kind, !!p.game);
  const { groupBy } = q;
  if (!groupBy) return { totals };
  requireAccess(
    q.kind !== "coop" || groupBy !== "weapon",
    "打工不支持按单一武器分组。",
  );
  const { items, ...page } = paginate(
    grouped(rows, (r) => {
      switch (groupBy) {
        case "date":
          return dateKey(r.time);
        case "weapon":
          return isBattle(r) ? r.weapon : "";
        case "outcome":
          return outcome(r);
        case "mode":
          return !p.game && isBattle(r) ? statisticalRule(r) : mode(r);
        case "stage":
          return stage(r);
      }
    }),
    q,
  );
  return {
    totals,
    groupBy,
    groups: {
      ...page,
      items: items.map(([key, list]) => ({
        key: short(key),
        ...stats(list, q.kind, !!p.game),
      })),
    },
  };
}

export function linked(p: Profile, item: Item) {
  requireAccess(item.kind !== "media", "请使用对局或打工句柄。");
  if (item.kind === "coop")
    return p.media.filter((m) => m.id === item.row.recording?.mediaId);
  return p.media.filter((m) => m.links.some((l) => l.battleId === item.row.id));
}

export function getRecord(
  p: Profile,
  q: { handle: string; limit: number; offset: number },
  access: Access,
) {
  const item = access.lookup(p, q.handle);
  requireAccess(item.kind !== "media", "请使用对局或打工句柄。");
  const r = item.row;
  const base = {
    ...brief(p, r, access),
    ...(access.grants.privateText ? privateFields(r) : {}),
    reviews: access.reviews(p, item, q),
    highlights:
      access.grants.media && access.grants.highlights
        ? readHighlights(
            p,
            {
              action: "list_highlights",
              args: {
                record: q.handle,
                state: "accepted",
                limit: q.limit,
                offset: q.offset,
              },
            },
            access,
          )
        : undefined,
    media: access.grants.media
      ? paginate(
          linked(p, item).map((m) => ({
            handle: access.handle("media", m.id),
            kind: m.kind,
            duration: m.duration,
            time: item.kind === "coop" ? item.row.recording?.time : undefined,
            ranges:
              item.kind === "battle"
                ? paginate(
                    m.links
                      .filter((l) => l.battleId === r.id)
                      .map(({ start, end, offset }) => ({
                        start,
                        end,
                        offset,
                      })),
                    { offset: 0, limit: 50 },
                  )
                : undefined,
          })),
          q,
        )
      : undefined,
  };
  if (isBattle(r)) {
    const {
      lobby,
      kills,
      totalKills,
      assists,
      deaths,
      specials,
      ink,
      ko,
      ours,
      theirs,
      third,
      powerBefore,
      powerAfter,
    } = r;
    return {
      ...base,
      lobby: short(lobby),
      kills,
      totalKills,
      assists,
      deaths,
      specials,
      ink,
      ko,
      ours,
      theirs,
      third,
      powerBefore,
      powerAfter,
      teams: r.players?.slice(0, 3).map((team) =>
        team
          .slice(0, 8)
          .map(
            ({
              me,
              weapon,
              kills,
              assists,
              deaths,
              specials,
              ink,
              disconnected,
            }) => ({
              me,
              weapon: short(weapon),
              kills,
              assists,
              deaths,
              specials,
              ink,
              disconnected,
            }),
          ),
      ),
    };
  }
  return {
    ...base,
    grade: short(r.grade),
    jobScore: r.jobScore,
    king: short(r.king),
    kingDefeated: r.kingDefeated,
    waves: r.waves
      ?.slice(0, 10)
      .map(({ num, tide, event, quota, delivered, cleared }) => ({
        num,
        tide: short(tide),
        event: short(event),
        quota,
        delivered,
        cleared,
      })),
    players: r.players
      ?.slice(0, 8)
      .map(
        ({ me, golden, power, rescues, rescued, bosses, assist, weapons }) => ({
          me,
          golden,
          power,
          rescues,
          rescued,
          bosses,
          assist,
          weapons: weapons?.slice(0, 8).map(short),
        }),
      ),
    bosses: r.bosses
      ?.slice(0, 30)
      .map(({ name, appearances, defeated, teamDefeated }) => ({
        name: short(name),
        appearances,
        defeated,
        teamDefeated,
      })),
  };
}

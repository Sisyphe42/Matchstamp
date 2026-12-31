import { aggregate, dateKey, grouped, summary } from "../../../sdk/analysis";
import {
  AdapterRuleError,
  type AccessCtx,
  type AnalyzeQuery,
  type GameAiAdapter,
  type RecordQuery,
  type ReviewSubjectChoice,
} from "../../../sdk/v3";
import { modeName, modes } from "../model/labels";
import type { Battle, CoopShift, Media, Profile } from "../../../sdk/compat";
import {
  coopRuleName,
  coopStageCanonicalName,
  coopTideName,
} from "../import/coopImport";
import { revision } from "../import/importer";
import { statisticalRule } from "../model/battleRules";
import { isValid, keys, measure } from "../model/metrics";

type Row = Battle | CoopShift;
const isBattle = (r: Row): r is Battle => "result" in r;
const short = (s?: string) => s?.slice(0, 200);
const privateFields = (row: {
  title?: string;
  tags?: string[];
  notes?: string;
}) => ({
  title: short(row.title),
  tags: row.tags?.slice(0, 32).map(short),
  notes: row.notes?.slice(0, 4000),
});
function paginate<T>(rows: T[], page: { limit?: number; offset?: number }) {
  const limit = page.limit ?? 20;
  const offset = page.offset ?? 0;
  return {
    total: rows.length,
    offset,
    nextOffset: offset + limit < rows.length ? offset + limit : null,
    items: rows.slice(offset, offset + limit),
  };
}
function requireRule(ok: unknown, message: string): asserts ok {
  if (!ok) throw new AdapterRuleError(message);
}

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
const label = (r: Row) =>
  isBattle(r) ? modeName(r.mode) : coopRuleName(r);

function selected(p: Profile, q: RecordQuery, forAnalysis = false): Row[] {
  const coop = q.kind === "coop";
  requireRule(!q.kind || q.kind === "battle" || coop, "不支持的记录类型。");
  requireRule(!coop || !q.weapon, "打工记录不支持按单一武器筛选。");
  requireRule(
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
        const byRule = forAnalysis && isBattle(r);
        const key = byRule ? statisticalRule(r) : mode(r);
        if (q.mode !== key && q.mode !== (byRule ? modeName(key) : label(r)))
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

function brief(
  r: Row,
  privateText: boolean,
  handleFn?: (kind: string, id: string) => string,
) {
  const kind = isBattle(r) ? "battle" : "coop";
  return {
    ...(handleFn ? { handle: handleFn(kind, r.id) } : { id: r.id }),
    kind,
    time: r.time,
    date: dateKey(r.time),
    outcome: outcome(r),
    mode: short(mode(r)),
    modeLabel: short(label(r)),
    stage: short(stage(r)),
    favorite: !!r.favorite,
    ...(isBattle(r)
      ? {
          duration: r.duration,
          weapon: short(r.weapon),
          eligible: isValid(r),
        }
      : {
          goldenEggs: r.goldenEggs,
          powerEggs: r.powerEggs,
          clearedWaves: r.clearedWaves,
          hazardLevel: r.hazardLevel,
        }),
    ...(privateText && isBattle(r) ? { title: short(r.title) } : {}),
  };
}

function stats(rows: Row[], kind: RecordQuery["kind"]) {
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
  const valid = battles.filter(isValid);
  const metrics = Object.fromEntries(
    keys.map((key) => {
      const { used, value, label: metricLabel } = measure(valid, key, "场均");
      return [
        key,
        { samples: used.length, value: value ?? null, label: metricLabel },
      ];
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

function findLinkedMedia(
  profile: unknown,
  item: { kind: string; row: Record<string, unknown> },
): Media[] {
  const p = profile as Profile;
  if (item.kind === "coop") {
    const recording = item.row.recording as { mediaId?: string } | undefined;
    return p.media.filter((m) => m.id === recording?.mediaId);
  }
  return p.media.filter((m) => m.links.some((l) => l.battleId === item.row.id));
}

export const splatoonAiAdapter: GameAiAdapter = {
  gameLabel: "斯普拉遁 3",
  weaponLabel: "武器",
  hasRichHudAnalysis: true,
  supportsKind: (kind) => kind === "battle" || kind === "coop",
  supportsOpenTarget: (target) => target === "coop",
  normalizeCreateMode: (rawMode) =>
    Object.keys(modes).find((k) => modes[k] === rawMode) ?? rawMode,
  formatModeLabel: (rawMode) => modeName(rawMode),
  listLegacyRecords(profile, q: RecordQuery, access: AccessCtx) {
    const p = profile as Profile;
    const { items, ...page } = paginate(selected(p, q), q);
    return {
      ...page,
      items: items.map((r) => brief(r, access.privateText)),
    };
  },
  getLegacyRecord(profile, handle, query, helpers) {
    const item = helpers.lookup(profile, handle);
    requireRule(item.kind !== "media", "请使用对局或打工句柄。");
    const r = item.row as unknown as Row;
    const base = {
      ...brief(r, helpers.grants.privateText, helpers.handle),
      ...(helpers.grants.privateText ? privateFields(r) : {}),
      reviews: helpers.reviews(item),
      highlights:
        helpers.grants.media && helpers.grants.highlights
          ? helpers.highlights(handle)
          : undefined,
      media: helpers.grants.media
        ? paginate(
            findLinkedMedia(profile, item).map((m) => ({
              handle: helpers.handle("media", m.id),
              kind: m.kind,
              duration: m.duration,
              time:
                item.kind === "coop"
                  ? (r as CoopShift).recording?.time
                  : undefined,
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
            query,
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
          ({
            me,
            golden,
            power,
            rescues,
            rescued,
            bosses,
            assist,
            weapons,
          }) => ({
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
  },
  analyzeLegacy(profile, q: AnalyzeQuery) {
    const p = profile as Profile;
    const rows = selected(p, q, true);
    const totals = stats(rows, q.kind);
    const { groupBy } = q;
    if (!groupBy) return { totals };
    requireRule(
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
            return isBattle(r) ? statisticalRule(r) : mode(r);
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
          ...stats(list, q.kind),
        })),
      },
    };
  },
  linkedMedia: findLinkedMedia,
  mediaRecordLinks(profile, mediaId, handleFn) {
    const p = profile as Profile;
    return (p.coops ?? [])
      .filter((c) => c.recording?.mediaId === mediaId)
      .map((c) => ({ record: handleFn("coop", c.id), time: c.recording?.time }));
  },
  recentReviewSubjects(profile): ReviewSubjectChoice[] {
    const p = profile as Profile;
    return [
      ...p.battles.map((b) => ({
        subject: { kind: "battle", id: b.id },
        label: "对局 · " + (b.title || b.stage || b.mode || "手记"),
        time: b.time,
      })),
      ...(p.coops ?? []).map((c) => ({
        subject: { kind: "coop", id: c.id },
        label: "打工 · " + c.stage,
        time: c.time,
      })),
    ]
      .sort((a, b) => (b.time ?? 0) - (a.time ?? 0))
      .slice(0, 30);
  },
  recordFacts(row, kind) {
    const facts: string[] = [];
    const add = (name: string, value?: unknown) => {
      if (value != null && value !== "") facts.push(name + " " + String(value));
    };
    if (kind === "battle" || ("kills" in row && "weapon" in row)) {
      add("武器", row.weapon);
      add("时长（秒）", row.duration);
      add("我方成绩", row.ours);
      add("对手成绩", row.theirs);
      add("纯击倒", row.kills);
      add("助攻", row.assists);
      add("阵亡", row.deaths);
      add("特殊武器使用次数", row.specials);
      add("涂地量", row.ink);
      if (row.ko != null) add("KO", row.ko ? "是" : "否");
    } else if (kind === "coop" || ("waves" in row && "goldenEggs" in row)) {
      if (row.hazardLevel != null)
        add("危险度", String(row.hazardLevel) + "%");
      add("通关波数", row.clearedWaves);
      add("团队金鲑鱼卵", row.goldenEggs);
      add("团队鲑鱼卵", row.powerEggs);
      const players = Array.isArray(row.players)
        ? (row.players as Record<string, unknown>[])
        : [];
      const me = players.find((x) => x.me);
      add("个人交付", me?.golden);
      add("个人救援", me?.rescues);
      add("个人被救", me?.rescued);
      add("个人击倒头目", me?.bosses);
      const waves = Array.isArray(row.waves)
        ? (row.waves as Record<string, unknown>[])
        : [];
      for (const wave of waves) {
        const delivered =
          typeof wave.delivered === "number" ? wave.delivered : undefined;
        const quota = typeof wave.quota === "number" ? wave.quota : undefined;
        const progress = delivered != null ? "交付 " + delivered : "";
        const quotaText = quota != null ? "配额 " + quota : "";
        const met =
          delivered != null && quota != null
            ? delivered >= quota
              ? "已达配额"
              : "未达配额"
            : "";
        add(
          "第 " + wave.num + " 波",
          [
            coopTideName(typeof wave.tide === "string" ? wave.tide : undefined),
            typeof wave.event === "string" ? wave.event : undefined,
            progress,
            quotaText,
            met,
          ]
            .filter(Boolean)
            .join(" ")
            .slice(0, 250),
        );
      }
    }
    return facts;
  },
  recentFacts(totals, kind) {
    const facts = [
      "本档案最近 " + totals.count + (kind === "coop" ? " 次打工" : " 场对局"),
    ];
    if ("cleared" in totals) {
      facts.push(
        "已结算 " + totals.settled + " 次，其中通关 " + totals.cleared + " 次",
      );
      const goldenEggs = totals.goldenEggs as
        | { mean?: number | null; samples?: number }
        | undefined;
      if (goldenEggs?.mean != null)
        facts.push(
          "平均金鲑鱼卵 " +
            goldenEggs.mean.toFixed(1) +
            "（" +
            goldenEggs.samples +
            " 次）",
        );
    } else {
      facts.push("有效胜负 " + totals.wins + " 胜 " + totals.losses + " 负");
      const metrics = totals.metrics as
        | Record<
            string,
            { value?: number | null; label?: string; samples?: number }
          >
        | undefined;
      if (metrics) {
        for (const name of ["kills", "deaths", "assists", "specials"]) {
          const metric = metrics[name];
          if (metric?.value != null)
            facts.push(
              metric.label +
                " " +
                metric.value.toFixed(1) +
                "（" +
                metric.samples +
                " 局）",
            );
        }
      }
    }
    return facts;
  },
  onLegacyRecordCreated(profile, record) {
    revision(profile as Profile, "外部 AI 新增", undefined, record as Battle);
  },
};

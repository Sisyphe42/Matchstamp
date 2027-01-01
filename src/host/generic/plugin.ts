import { msg } from "../../i18n";
import { dateKey, grouped, summary } from "../../../sdk/analysis";
import {
  AdapterRuleError,
  defineGamePlugin,
  type AccessCtx,
  type AnalyzeQuery,
  type RecordQuery,
  type ReviewSubjectChoice,
} from "../../../sdk/v3";
import type { Battle, Media, Profile } from "../../model";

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
function assertBattleKind(kind?: string) {
  if (!kind || kind === "battle") return;
  throw new AdapterRuleError("当前游戏不支持该记录类型。");
}
function selectedBattles(p: Profile, q: RecordQuery): Battle[] {
  assertBattleKind(q.kind);
  requireRule(
    !q.from || !q.to || q.from <= q.to,
    "起始日须早于或等于结束日。",
  );
  return p.battles
    .filter((r) => {
      if (q.from || q.to) {
        const day = dateKey(r.time);
        if (!day || (q.from && day < q.from) || (q.to && day > q.to))
          return false;
      }
      return (
        (!q.mode || q.mode === r.mode) &&
        (!q.outcome || q.outcome === r.result) &&
        (!q.stage || q.stage === r.stage) &&
        (!q.weapon || q.weapon === r.weapon)
      );
    })
    .sort((a, b) => (b.time ?? -Infinity) - (a.time ?? -Infinity))
    .slice(0, q.recent);
}
function briefBattle(
  r: Battle,
  privateText: boolean,
  handleFn?: (kind: string, id: string) => string,
) {
  return {
    ...(handleFn ? { handle: handleFn("battle", r.id) } : { id: r.id }),
    kind: "battle",
    time: r.time,
    date: dateKey(r.time),
    outcome: r.result,
    mode: short(r.mode),
    modeLabel: short(r.mode),
    stage: short(r.stage),
    favorite: !!r.favorite,
    duration: r.duration,
    weapon: short(r.weapon),
    eligible: r.result !== "other",
    ...(privateText ? { title: short(r.title) } : {}),
  };
}
function linkedBattleMedia(
  profile: unknown,
  item: { kind: string; row: Record<string, unknown> },
): Media[] {
  const p = profile as Profile;
  return p.media.filter((m) => m.links.some((l) => l.battleId === item.row.id));
}

export const genericPlugin = defineGamePlugin({
  manifest: {
    apiVersion: 3,
    id: "generic",
    name: "通用记录",
    version: "1.0.0",
    runtime: "module",
    builtin: true,
    entry: "index.js",
  },
  workspace: {
    recordKinds: [{ id: "battle", get label() { return msg("对局|single"); } }],
    search(profile, term, helpers) {
      const q = term.trim().toLowerCase();
      if (!q) return [];
      return (profile as Profile).battles
        .filter((b) =>
          [b.title, b.stage, b.mode, b.weapon, b.notes, ...(b.tags ?? [])]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
        .map((b) => ({
          id: b.id,
          kind: "battle",
          title: b.title || b.stage || b.mode || msg("未命名对局"),
          subtitle: [b.stage, b.weapon].filter(Boolean).join(" · "),
          time: b.time,
          open: () => helpers.openDetail(b.id, "battle"),
        }));
    },
  },
  ai: {
    get weaponLabel() { return msg("角色或装备"); },
    hasRichHudAnalysis: false,
    supportsKind: (k) => k === "battle",
    supportsOpenTarget: () => false,
    normalizeCreateMode: (mode) => mode,
    formatModeLabel: (mode) => mode,
    analyze(profile) {
      const stats = summary(profile.battles);
      return {
        total: stats.count,
        wins: stats.wins,
        losses: stats.losses,
        stats,
      };
    },
    listLegacyRecords(profile, q: RecordQuery, access: AccessCtx) {
      const p = profile as Profile;
      const { items, ...page } = paginate(selectedBattles(p, q), q);
      return {
        ...page,
        items: items.map((r) => briefBattle(r, access.privateText)),
      };
    },
    getLegacyRecord(profile, handle, query, helpers) {
      const item = helpers.lookup(profile, handle);
      requireRule(item.kind === "battle", "请使用记录句柄。");
      const r = item.row as unknown as Battle;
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
        ...briefBattle(r, helpers.grants.privateText, helpers.handle),
        ...(helpers.grants.privateText ? privateFields(r) : {}),
        reviews: helpers.reviews(item),
        highlights:
          helpers.grants.media && helpers.grants.highlights
            ? helpers.highlights(handle)
            : undefined,
        media: helpers.grants.media
          ? paginate(
              linkedBattleMedia(profile, item).map((m) => ({
                handle: helpers.handle("media", m.id),
                kind: m.kind,
                duration: m.duration,
                time: undefined,
                ranges: paginate(
                  m.links
                    .filter((l) => l.battleId === r.id)
                    .map(({ start, end, offset }) => ({
                      start,
                      end,
                      offset,
                    })),
                  { offset: 0, limit: 50 },
                ),
              })),
              query,
            )
          : undefined,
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
    },
    analyzeLegacy(profile, q: AnalyzeQuery) {
      const p = profile as Profile;
      const rows = selectedBattles(p, q);
      const totals = summary(rows);
      const { groupBy } = q;
      if (!groupBy) return { totals };
      const { items, ...page } = paginate(
        grouped(rows, (r) => {
          switch (groupBy) {
            case "date":
              return dateKey(r.time);
            case "weapon":
              return r.weapon;
            case "outcome":
              return r.result;
            case "mode":
              return r.mode;
            case "stage":
              return r.stage;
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
            ...summary(list),
          })),
        },
      };
    },
    linkedMedia: linkedBattleMedia,
    mediaRecordLinks: () => [],
    recentReviewSubjects(profile): ReviewSubjectChoice[] {
      const p = profile as Profile;
      return p.battles
        .map((b) => ({
          subject: { kind: "battle", id: b.id },
          label: msg("对局 · ") + (b.title || b.stage || b.mode || msg("手记")),
          time: b.time,
        }))
        .sort((a, b) => (b.time ?? 0) - (a.time ?? 0))
        .slice(0, 30);
    },
    recordFacts(row, kind) {
      if (kind !== "battle") return [];
      const facts: string[] = [];
      const add = (name: string, value?: unknown) => {
        if (value != null && value !== "")
          facts.push(name + " " + String(value));
      };
      add(msg("角色或装备"), row.weapon);
      add(msg("时长（秒）"), row.duration);
      add(msg("我方成绩"), row.ours);
      add(msg("对手成绩"), row.theirs);
      add(msg("纯击倒"), row.kills);
      add(msg("助攻"), row.assists);
      add(msg("阵亡"), row.deaths);
      add(msg("特殊武器使用次数"), row.specials);
      add(msg("涂地量"), row.ink);
      if (row.ko != null) add("KO", row.ko ? msg("是") : msg("否"));
      return facts;
    },
    recentFacts(totals) {
      return [
        msg("本档案最近 {0} 场对局", String(totals.count)),
        msg("有效胜负 {0} 胜 {1} 负", String(totals.wins), String(totals.losses)),
      ];
    },
  },
});

import { AdapterRuleError, type AccessCtx, type GameAiAdapter } from "../../sdk/v3";
import { gameId } from "../games";
import { resolveGamePlugin } from "../host/registry/builtins";
import type { Media, Profile, ReviewTarget } from "../model";
import { Access, OperationError, requireAccess, short, type Item } from "./access";
import { readHighlights } from "./highlights";
import type { Query } from "./protocol";

function toAccessCtx(p: Profile, access: Access): AccessCtx {
  return {
    profileId: p.id,
    gameId: gameId(p),
    privateText: access.grants.privateText,
    media: access.grants.media,
    analysis: access.grants.analysis,
    highlights: access.grants.highlights,
    write: access.grants.write,
  };
}

function invokeAdapter<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof OperationError) throw err;
    if (
      err instanceof AdapterRuleError ||
      (err instanceof Error &&
        (err as { safeForCaller?: unknown }).safeForCaller === true)
    ) {
      throw new OperationError(err.message);
    }
    throw new OperationError("插件查询失败，请检查查询参数。");
  }
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function nullableFiniteNumber(value: unknown): number | null | undefined {
  if (value === null) return null;
  return finiteNumber(value);
}

function safeString(value: unknown, limit = 200): string | undefined {
  return typeof value === "string" ? value.slice(0, limit) : undefined;
}

function safeBool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function copyDefined<T extends Record<string, unknown>>(
  target: T,
  key: string,
  value: unknown,
) {
  if (value !== undefined) (target as Record<string, unknown>)[key] = value;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function projectPageMeta(raw: Record<string, unknown>, items: unknown[]) {
  const total = finiteNumber(raw.total) ?? items.length;
  const offset = finiteNumber(raw.offset) ?? 0;
  const nextOffset =
    raw.nextOffset === null ? null : (finiteNumber(raw.nextOffset) ?? null);
  return { total, offset, nextOffset, items };
}

function projectBriefItem(
  item: Record<string, unknown>,
  access: Access,
  includeHandleFromId: boolean,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const rawKind = item.kind;
  const validKind: ReviewTarget | undefined =
    rawKind === "battle" || rawKind === "coop" ? rawKind : undefined;

  if (includeHandleFromId) {
    if (typeof item.id === "string" && validKind) {
      out.handle = access.handle(validKind, item.id);
    } else if (typeof item.handle === "string") {
      out.handle = short(item.handle);
    }
  } else if (typeof item.handle === "string") {
    out.handle = short(item.handle);
  }
  copyDefined(out, "kind", validKind);
  copyDefined(out, "time", finiteNumber(item.time));
  copyDefined(out, "date", safeString(item.date, 64));
  copyDefined(out, "outcome", safeString(item.outcome, 32));
  copyDefined(out, "mode", safeString(item.mode));
  copyDefined(out, "modeLabel", safeString(item.modeLabel));
  copyDefined(out, "stage", safeString(item.stage));
  copyDefined(out, "favorite", safeBool(item.favorite));
  copyDefined(out, "duration", finiteNumber(item.duration));
  copyDefined(out, "weapon", safeString(item.weapon));
  copyDefined(out, "eligible", safeBool(item.eligible));
  copyDefined(out, "goldenEggs", finiteNumber(item.goldenEggs));
  copyDefined(out, "powerEggs", finiteNumber(item.powerEggs));
  copyDefined(out, "clearedWaves", finiteNumber(item.clearedWaves));
  copyDefined(out, "hazardLevel", finiteNumber(item.hazardLevel));
  if (access.grants.privateText) {
    copyDefined(out, "title", safeString(item.title));
  }
  return out;
}

function projectStats(raw: unknown): Record<string, unknown> {
  if (!isPlainRecord(raw)) return { count: 0 };
  const out: Record<string, unknown> = {};
  const numericKeys = [
    "count",
    "wins",
    "losses",
    "draws",
    "known",
    "timed",
    "seconds",
    "unsettled",
    "excluded",
    "cleared",
    "settled",
  ];
  for (const key of numericKeys) {
    copyDefined(out, key, finiteNumber(raw[key]));
  }
  copyDefined(out, "rate", nullableFiniteNumber(raw.rate));
  copyDefined(out, "winRate", nullableFiniteNumber(raw.winRate));
  copyDefined(out, "clearRate", nullableFiniteNumber(raw.clearRate));
  for (const statKey of ["goldenEggs", "powerEggs", "hazardLevel"]) {
    const stat = raw[statKey];
    if (isPlainRecord(stat)) {
      const projected: Record<string, unknown> = {};
      copyDefined(projected, "samples", finiteNumber(stat.samples));
      copyDefined(projected, "mean", nullableFiniteNumber(stat.mean));
      copyDefined(projected, "value", nullableFiniteNumber(stat.value));
      copyDefined(projected, "label", safeString(stat.label, 64));
      out[statKey] = projected;
    }
  }
  if (isPlainRecord(raw.metrics)) {
    const metrics: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw.metrics)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") {
        continue;
      }
      if (!isPlainRecord(v)) continue;
      const entry: Record<string, unknown> = {};
      copyDefined(entry, "samples", finiteNumber(v.samples));
      copyDefined(entry, "value", nullableFiniteNumber(v.value));
      copyDefined(entry, "label", safeString(v.label, 64));
      metrics[k.slice(0, 64)] = entry;
    }
    out.metrics = metrics;
  }
  return out;
}

function projectMediaEntry(raw: unknown): Record<string, unknown> | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const out: Record<string, unknown> = {};
  copyDefined(out, "handle", safeString(raw.handle, 128));
  copyDefined(out, "kind", safeString(raw.kind, 32));
  copyDefined(out, "duration", finiteNumber(raw.duration));
  copyDefined(out, "time", finiteNumber(raw.time));
  if (isPlainRecord(raw.ranges)) {
    const rawItems = Array.isArray(raw.ranges.items) ? raw.ranges.items : [];
    const ranges = rawItems
      .slice(0, 50)
      .filter(isPlainRecord)
      .map((r) => {
        const entry: Record<string, unknown> = {};
        copyDefined(entry, "start", finiteNumber(r.start));
        copyDefined(entry, "end", finiteNumber(r.end));
        copyDefined(entry, "offset", finiteNumber(r.offset));
        return entry;
      });
    out.ranges = projectPageMeta(raw.ranges, ranges);
  }
  return out;
}

function projectRecordDetail(
  raw: unknown,
  access: Access,
  expectedKind: ReviewTarget,
  authoritativeReviews: ReturnType<Access["reviews"]>,
  authoritativeHighlights: ReturnType<typeof readHighlights> | undefined,
): Record<string, unknown> {
  if (!isPlainRecord(raw)) {
    throw new OperationError("插件查询失败，请检查查询参数。");
  }
  const out = projectBriefItem(raw, access, false);
  out.kind = expectedKind;
  copyDefined(out, "lobby", safeString(raw.lobby));
  for (const key of [
    "kills",
    "totalKills",
    "assists",
    "deaths",
    "specials",
    "ink",
    "ours",
    "theirs",
    "third",
    "powerBefore",
    "powerAfter",
    "jobScore",
  ]) {
    copyDefined(out, key, finiteNumber(raw[key]));
  }
  copyDefined(out, "ko", safeBool(raw.ko));
  copyDefined(out, "grade", safeString(raw.grade));
  copyDefined(out, "king", safeString(raw.king));
  copyDefined(out, "kingDefeated", safeBool(raw.kingDefeated));

  if (Array.isArray(raw.teams)) {
    out.teams = raw.teams.slice(0, 3).map((team) =>
      Array.isArray(team)
        ? team
            .slice(0, 8)
            .filter(isPlainRecord)
            .map((player) => {
              const entry: Record<string, unknown> = {};
              copyDefined(entry, "me", safeBool(player.me));
              copyDefined(entry, "weapon", safeString(player.weapon));
              for (const k of [
                "kills",
                "assists",
                "deaths",
                "specials",
                "ink",
              ]) {
                copyDefined(entry, k, finiteNumber(player[k]));
              }
              copyDefined(entry, "disconnected", safeBool(player.disconnected));
              return entry;
            })
        : [],
    );
  }
  if (Array.isArray(raw.waves)) {
    out.waves = raw.waves
      .slice(0, 10)
      .filter(isPlainRecord)
      .map((wave) => {
        const entry: Record<string, unknown> = {};
        copyDefined(entry, "num", finiteNumber(wave.num));
        copyDefined(entry, "tide", safeString(wave.tide));
        copyDefined(entry, "event", safeString(wave.event));
        copyDefined(entry, "quota", finiteNumber(wave.quota));
        copyDefined(entry, "delivered", finiteNumber(wave.delivered));
        copyDefined(entry, "cleared", safeBool(wave.cleared));
        return entry;
      });
  }
  if (Array.isArray(raw.players)) {
    out.players = raw.players
      .slice(0, 8)
      .filter(isPlainRecord)
      .map((player) => {
        const entry: Record<string, unknown> = {};
        copyDefined(entry, "me", safeBool(player.me));
        for (const k of [
          "golden",
          "power",
          "rescues",
          "rescued",
          "bosses",
          "assist",
        ]) {
          copyDefined(entry, k, finiteNumber(player[k]));
        }
        if (Array.isArray(player.weapons)) {
          entry.weapons = player.weapons
            .slice(0, 8)
            .map((w) => safeString(w))
            .filter((w): w is string => w !== undefined);
        }
        return entry;
      });
  }
  if (Array.isArray(raw.bosses)) {
    out.bosses = raw.bosses
      .slice(0, 30)
      .filter(isPlainRecord)
      .map((boss) => {
        const entry: Record<string, unknown> = {};
        copyDefined(entry, "name", safeString(boss.name));
        copyDefined(entry, "appearances", finiteNumber(boss.appearances));
        copyDefined(entry, "defeated", finiteNumber(boss.defeated));
        copyDefined(entry, "teamDefeated", finiteNumber(boss.teamDefeated));
        return entry;
      });
  }

  if (access.grants.privateText) {
    if (Array.isArray(raw.tags)) {
      out.tags = raw.tags
        .slice(0, 32)
        .map((tag) => safeString(tag))
        .filter((tag): tag is string => tag !== undefined);
    }
    copyDefined(out, "notes", safeString(raw.notes, 4000));
    copyDefined(out, "reviews", authoritativeReviews);
  }
  if (access.grants.media && isPlainRecord(raw.media)) {
    const rawItems = Array.isArray(raw.media.items) ? raw.media.items : [];
    const projectedMedia = rawItems
      .map(projectMediaEntry)
      .filter((entry): entry is Record<string, unknown> => Boolean(entry));
    out.media = projectPageMeta(raw.media, projectedMedia);
  }
  if (access.grants.media && access.grants.highlights && authoritativeHighlights) {
    out.highlights = authoritativeHighlights;
  }
  return out;
}

export function listRecords(p: Profile, q: Query, access: Access) {
  const ai = resolveGamePlugin(gameId(p)).ai;
  requireAccess(ai?.listLegacyRecords, "当前游戏不支持查询记录。");
  const raw = invokeAdapter(() =>
    ai.listLegacyRecords!(p, q, toAccessCtx(p, access)),
  );
  if (!isPlainRecord(raw) || !Array.isArray(raw.items)) {
    throw new OperationError("插件查询失败，请检查查询参数。");
  }
  const items = raw.items
    .filter(isPlainRecord)
    .map((item) => projectBriefItem(item, access, true));
  return projectPageMeta(raw, items);
}

export type AnalyzeOutput = {
  totals: { count: number; [key: string]: unknown };
  groupBy?: "date" | "outcome" | "weapon" | "mode" | "stage";
  groups?: {
    total: number;
    offset: number;
    nextOffset: number | null;
    items: { key?: string; count: number; [key: string]: unknown }[];
  };
};

export function analyze(
  p: Profile,
  q: Query & { groupBy?: "date" | "outcome" | "weapon" | "mode" | "stage" },
): AnalyzeOutput {
  const ai = resolveGamePlugin(gameId(p)).ai;
  requireAccess(ai?.analyzeLegacy, "当前游戏不支持统计分析。");
  const raw = invokeAdapter(() => ai.analyzeLegacy!(p, q));
  if (!isPlainRecord(raw)) {
    throw new OperationError("插件查询失败，请检查查询参数。");
  }
  const totals = projectStats(raw.totals) as AnalyzeOutput["totals"];
  const validGroup =
    raw.groupBy === "date" ||
    raw.groupBy === "outcome" ||
    raw.groupBy === "weapon" ||
    raw.groupBy === "mode" ||
    raw.groupBy === "stage"
      ? raw.groupBy
      : undefined;
  if (!validGroup || !isPlainRecord(raw.groups)) {
    return { totals };
  }
  const rawGroupItems = Array.isArray(raw.groups.items) ? raw.groups.items : [];
  const groupItems = rawGroupItems
    .filter(isPlainRecord)
    .map((entry) => {
      const projected = projectStats(entry);
      copyDefined(projected, "key", safeString(entry.key));
      return projected as { key?: string; count: number; [key: string]: unknown };
    });
  return {
    totals,
    groupBy: validGroup,
    groups: projectPageMeta(raw.groups, groupItems) as AnalyzeOutput["groups"],
  };
}

export function linked(p: Profile, item: Item): Media[] {
  requireAccess(item.kind !== "media", "请使用记录句柄。");
  const ai = resolveGamePlugin(gameId(p)).ai;
  return (
    ai?.linkedMedia?.(
      p,
      item as unknown as { kind: string; row: Record<string, unknown> },
    ) ?? p.media.filter((m) => m.links.some((l) => l.battleId === item.row.id))
  );
}

export function getRecord(
  p: Profile,
  q: { handle: string; limit: number; offset: number },
  access: Access,
) {
  const ai = resolveGamePlugin(gameId(p)).ai;
  requireAccess(ai?.getLegacyRecord, "当前游戏不支持查询单条记录。");
  const target = access.lookup(p, q.handle);
  requireAccess(target.kind !== "media", "请使用对局或打工句柄。");
  const authoritativeReviews = access.reviews(p, target, {
    limit: q.limit,
    offset: q.offset,
  });
  const authoritativeHighlights =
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
      : undefined;
  const raw = invokeAdapter(() =>
    (ai.getLegacyRecord as NonNullable<GameAiAdapter["getLegacyRecord"]>)(
      p,
      q.handle,
      { limit: q.limit, offset: q.offset },
      {
        lookup: (profile, handle) =>
          access.lookup(profile as Profile, handle) as unknown as {
            kind: string;
            row: Record<string, unknown>;
          },
        handle: (kind, id) => access.handle(kind as ReviewTarget, id),
        grants: toAccessCtx(p, access),
        reviews: (item) =>
          access.reviews(p, item as unknown as Item, {
            limit: q.limit,
            offset: q.offset,
          }),
        highlights: (handle) =>
          access.grants.media && access.grants.highlights
            ? readHighlights(
                p,
                {
                  action: "list_highlights",
                  args: {
                    record: handle,
                    state: "accepted",
                    limit: q.limit,
                    offset: q.offset,
                  },
                },
                access,
              )
            : undefined,
      },
    ),
  );
  return projectRecordDetail(
    raw,
    access,
    target.kind,
    authoritativeReviews,
    authoritativeHighlights,
  );
}

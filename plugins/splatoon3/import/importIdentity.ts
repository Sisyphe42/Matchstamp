import { msg } from "../i18n";
import type { Battle, CoopShift, Profile } from "../../../sdk/compat";

type Row = Battle | CoopShift;
type Identity = Pick<Row, "source" | "account" | "extra">;
const providers = ["stat.ink", "SplatNet 3", "Splashcat"];

export type ImportDecision = {
  approvedMismatch?: string;
  renameTo?: string;
};

export type ImportReview = {
  warning?: {
    kind: "account" | "tag";
    key: string;
    title: string;
    previous: string;
    incoming: string;
  };
  suggestedName?: string;
};

export function linked(b: Pick<Battle, "extra">): string[] {
  try {
    const v = JSON.parse(b.extra?.["关联来源"] || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function accountLabel(rows: Row[], source: string, id: string) {
  const player = selfNames(
    rows.filter((r) => r.source === source && r.account === id),
  ).latest;
  return player ? player + " · " + id : id;
}

function accounts(rows: Identity[], source: string) {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.source === source && row.account) ids.add(row.account);
    for (const link of linked(row)) {
      try {
        const key = JSON.parse(link);
        if (
          Array.isArray(key) &&
          key[0] === source &&
          typeof key[1] === "string" &&
          key[1]
        )
          ids.add(key[1]);
      } catch {
        continue;
      }
    }
  }
  return ids;
}

function incomingAccounts(rows: Identity[]) {
  const incoming = new Map<string, string>();
  for (const { source, account } of rows) {
    if (!providers.includes(source)) continue;
    if (!account) throw Error(msg("缺少 {0} 账号，无法校验来源。", source));
    if (incoming.has(source) && incoming.get(source) !== account)
      throw Error(
        msg("文件包含多个 {0} 账号，请按账号拆分并分别导入独立档案。", source),
      );
    incoming.set(source, account);
  }
  return incoming;
}

const mismatch = (title: string) =>
  msg("{0}。请切换到独立档案，或重新核对后强行导入。", title);

export function checkAccounts(
  existing: Identity[],
  rows: Identity[],
  mode?: "preview",
) {
  const incoming = incomingAccounts(rows);
  if (mode === "preview") return;
  for (const [source, id] of incoming) {
    const previous = accounts(existing, source);
    if (previous.size && !previous.has(id))
      throw Error(mismatch(msg("{0} 账号与当前档案不一致", source)));
  }
}

function selfNames(rows: Row[]) {
  // Some providers include the same player under several historical names.
  const tags = new Set<string>();
  let latest: string | undefined;
  let time = -Infinity;
  for (const row of rows) {
    if (!providers.includes(row.source) || !row.players) continue;
    const self = ("mode" in row ? row.players.flat() : row.players).filter(
      (p) => p.me,
    );
    if (self.length !== 1) continue;
    const name = self[0].name.trim();
    if (!name || name === "未知打工仔" || name === "我") continue;
    const tag = self[0].tag?.trim().replace(/^#/, "");
    const label = tag ? name + "#" + tag : name;
    if (tag) tags.add(label);
    if ((row.time ?? 0) > time) {
      latest = label;
      time = row.time ?? 0;
    }
  }
  return { tags, latest };
}

export function reviewImport(p: Profile, rows: Row[]): ImportReview {
  const incoming = incomingAccounts(rows);
  if (!incoming.size) return {};
  const existing: Row[] = [...p.battles, ...(p.coops ?? [])];
  if (
    p.name === "我的档案" &&
    !p.batches.length &&
    existing.every((r) => r.source === "手录" && !linked(r).length)
  ) {
    const suggestedName =
      selfNames(rows).latest ??
      incoming.get("stat.ink") ??
      incoming.get("Splashcat");
    return { suggestedName };
  }
  const batch = [p.id, rows[0].id, rows.length];
  let recognized = false;
  for (const [source, id] of incoming) {
    const previous = accounts(existing, source);
    if (!previous.size) continue;
    if (!previous.has(id))
      return {
        warning: {
          kind: "account",
          key: JSON.stringify([batch, source, [...previous].sort(), id]),
          title: msg("{0} 账号与当前档案不一致", source),
          previous:
            previous.size === 1
              ? accountLabel(existing, source, [...previous][0])
              : [...previous].join("、"),
          incoming: accountLabel(rows, source, id),
        },
      };
    recognized = true;
  }
  if (recognized) return {};

  // Account IDs from different services are unrelated. A name can change.
  const next = selfNames(rows).tags;
  if (!next.size) return {};
  const past = selfNames(existing).tags;
  if (!past.size || [...next].some((label) => past.has(label))) return {};
  return {
    warning: {
      kind: "tag",
      key: JSON.stringify([
        batch,
        [...incoming],
        [...past].sort(),
        [...next].sort(),
      ]),
      title: msg("本人名牌与历史记录不同"),
      previous: [...past].join("、"),
      incoming: [...next].join("、"),
    },
  };
}

export function verifyImport(
  p: Profile,
  rows: Row[],
  decision?: ImportDecision,
) {
  const { warning, suggestedName } = reviewImport(p, rows);
  if (warning?.key !== decision?.approvedMismatch) {
    if (warning) throw Error(mismatch(warning.title));
    throw Error("档案有变化，请重新预览。");
  }
  if (decision?.renameTo && decision.renameTo !== suggestedName)
    throw Error("档案名称有变化，请重新预览。");
  return decision?.renameTo;
}

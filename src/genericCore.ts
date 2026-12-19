import { day } from "./labels";
import type { Battle, Profile } from "./model";

export const outcomeLabels = { win: "胜", lose: "负", other: "未定" } as const;
export type Dimension = "stage" | "weapon" | "mode";
export type Selection = { key: Dimension; value: string } | undefined;
export type Filter = {
  query: string;
  outcome: "" | Battle["result"];
  favorites: boolean;
  selection?: Selection;
};

export function matching(all: Battle[], filter: Filter) {
  const term = filter.query.trim().toLocaleLowerCase();
  return all.filter(
    (b) =>
      (!filter.selection ||
        b[filter.selection.key] === filter.selection.value) &&
      (!filter.outcome || filter.outcome === b.result) &&
      (!filter.favorites || b.favorite) &&
      (!term ||
        [
          b.title,
          b.stage,
          b.mode,
          b.weapon,
          b.notes,
          day(b.time),
          ...(b.tags ?? []),
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(term)),
  );
}

export function summary(rows: Battle[]) {
  let wins = 0,
    losses = 0,
    seconds = 0,
    timed = 0;
  for (const b of rows) {
    if (b.result === "win") wins++;
    if (b.result === "lose") losses++;
    if (b.duration && b.duration > 0) {
      seconds += b.duration;
      timed++;
    }
  }
  const known = wins + losses;
  return {
    count: rows.length,
    wins,
    losses,
    known,
    unsettled: rows.length - known,
    seconds,
    timed,
    rate: known ? Math.round((1000 * wins) / known) / 10 : null,
  };
}

export function breakdown(rows: Battle[], key: Dimension | "date") {
  const groups = new Map<string, Battle[]>();
  for (const b of rows) {
    const v = key === "date" ? day(b.time) : b[key];
    if (!v && key === "date") continue;
    const g = groups.get(v);
    if (g) g.push(b);
    else groups.set(v, [b]);
  }
  return [...groups]
    .map(([label, items]) => ({ label, ...summary(items) }))
    .sort((a, b) =>
      key === "date"
        ? a.label.localeCompare(b.label)
        : b.count - a.count || a.label.localeCompare(b.label),
    );
}

export function removeRecord(profile: Profile, id: string) {
  profile.battles = profile.battles.filter((b) => b.id !== id);
  profile.history = profile.history.filter(
    (h) => h.before?.id !== id && h.after?.id !== id,
  );
  for (const m of profile.media)
    m.links = m.links.filter((l) => l.battleId !== id);
}

export function saveRecord(profile: Profile, b: Battle) {
  const index = profile.battles.findIndex((row) => row.id === b.id);
  if (index === -1) profile.battles.unshift(b);
  else profile.battles[index] = b;
}
export function genericCsv(rows: Battle[]) {
  function cell(value: unknown) {
    const raw = String(value ?? "");
    const text = /^\s*[=+@-]/.test(raw) ? "'" + raw : raw;
    return '"' + text.replaceAll('"', '""') + '"';
  }
  return (
    "\ufeff" +
    [
      [
        "开始时间（UTC）",
        "结果",
        "模式",
        "场地",
        "角色 / 配置",
        "我方分数",
        "对方分数",
        "用时（秒）",
      ],
      ...rows.map((b) => [
        b.time == null ? "" : new Date(b.time).toISOString(),
        outcomeLabels[b.result],
        b.mode,
        b.stage,
        b.weapon,
        b.ours,
        b.theirs,
        b.duration,
      ]),
    ]
      .map((line) => line.map(cell).join(","))
      .join("\r\n")
  );
}

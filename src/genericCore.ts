import { msg } from "./i18n";
import { removeReviews } from "./reviews";
import { detachNote } from "./highlights";
import { summary, grouped } from "../sdk/analysis";
export { summary } from "../sdk/analysis";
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

export function breakdown(rows: Battle[], key: Dimension | "date") {
  return grouped(rows, (b) => (key === "date" ? day(b.time) : b[key]))
    .filter(([label]) => key !== "date" || !!label)
    .map(([label, items]) => ({ label, ...summary(items) }))
    .sort((a, b) =>
      key === "date"
        ? a.label.localeCompare(b.label)
        : b.count - a.count || a.label.localeCompare(b.label),
    );
}

export function removeRecord(profile: Profile, id: string) {
  removeReviews(profile, "battle", id);
  profile.battles = profile.battles.filter((b) => b.id !== id);
  detachNote(profile, id);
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
        msg("开始时间（UTC）"),
        msg("结果"),
        msg("模式"),
        msg("场地"),
        msg("角色 / 配置"),
        msg("我方分数"),
        msg("对方分数"),
        msg("用时（秒）"),
      ],
      ...rows.map((b) => [
        b.time == null ? "" : new Date(b.time).toISOString(),
        msg(outcomeLabels[b.result]),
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

import { readDuration, scoreOption, specialWeapon } from "./battleFacets";
import { battleStageName } from "./stageNames";
import { medalOptions } from "./medals";
import { localizeImportedProfile } from "./splatTerms";
import { isEventBattle, statisticalRule } from "./battleRules";
import { validateBackup } from "./validation";
import type { Battle, Profile } from "./model";
import { day, lobbyName, modeName } from "./labels";
import {
  demoCoops,
  demoMedia,
  demoViews,
  demoBattles,
} from "./demoData";

export const uid = () => crypto.randomUUID();
export function blank(name: string): Profile {
  return {
    id: uid(),
    name,
    battles: [],
    media: [],
    batches: [],
    history: [],
    prefs: {},
  };
}
export { pages } from "./pages";
export function example(): Profile {
  const p = blank("演示档案");
  p.demo = true;
  p.demoRulesAdded = true;
  p.battles = demoBattles();
  p.coops = demoCoops();
  p.media = demoMedia();
  p.prefs = { views: demoViews() };
  return p;
}
export type Scope = {
  kind?: "standard" | "valid" | "archive";
  period?: string;
  from?: string;
  to?: string;
  query?: string;
  fav?: boolean;
  fields?: Record<string, string[]>;
  limit?: number;
};
export const standard = [
  "bankara_open",
  "bankara_challenge",
  "xmatch",
  "regular",
];
export function eligible(b: Battle) {
  return !b.issue && b.result !== "other" && b.mode !== "tricolor";
}
export function sessionIndex(rows: Battle[], gap: number) {
  const map = new Map<string, string>();
  let label = "",
    end = 0;
  for (const b of rows.slice().reverse()) {
    if (!b.time) {
      map.set(b.id, b.session || "");
      continue;
    }
    if (!end || b.time - end > gap * 60000)
      label = day(b.time) + " " + new Date(b.time).toTimeString().slice(0, 5);
    map.set(b.id, b.session || label);
    end = b.time + (b.duration || 0) * 1000;
  }
  return map;
}
export function sortRows(rows: Battle[]) {
  return [...rows].sort(
    (a, b) => (b.time || 0) - (a.time || 0) || a.id.localeCompare(b.id),
  );
}
export function value(
  b: Battle,
  k: string,
  s: Map<string, string>,
  linked?: ReadonlySet<string>,
) {
  if (k === "hasNotes") return b.notes?.trim() ? "有笔记" : "无笔记";
  if (k === "hasMedia") return linked?.has(b.id) ? "已关联素材" : "未关联素材";
  if (k === "score") return scoreOption(b);
  if (k === "mode") return statisticalRule(b);
  if (k === "stage") return battleStageName(b);
  if (k === "time") return day(b.time);
  if (k === "specialWeapon") return specialWeapon(b);
  if (k === "rank") return b.rankAfter ?? b.rankBefore ?? "";
  if (k === "power") return String(b.powerAfter ?? b.powerBefore ?? "");
  if (k === "session") return s.get(b.id) || "";
  if (k === "ko") return b.ko === undefined ? "" : b.ko ? "KO" : "非 KO";
  if (k === "status") return eligible(b) ? "有效" : b.issue || "待确认";
  return String(b[k as keyof Battle] ?? "");
}
export function searchText(b: Battle, generic = false) {
  const myTitle = b.players?.flat().find((p) => p.me)?.title;
  return [
    b.title,
    day(b.time),
    b.stage,
    b.weapon,
    b.mode,
    b.lobby,
    generic ? "" : modeName(b.mode),
    generic ? "" : lobbyName(b.lobby),
    b.notes,
    ...(b.tags || []),
    ...(b.aliases || []),
    b.session,
    ...(b.medals || []),
    b.rankBefore,
    b.rankAfter,
    b.powerKind,
    b.replayCode,
    b.version,
    b.source,
    b.sourceId,
    b.extra?.["关联来源"],
    b.sourceAgent,
    b.sourceNote,
    b.sourcePeriod,
    b.stageKey,
    b.weaponKey,
    b.eventName,
    b.eventKey,
    b.festDragon && "祭典倍率赛 " + b.festDragon,
    b.conchClash && "海螺争夺战 " + b.conchClash,
    b.extra?.["上传编号"],
    b.extra?.["导出工具"],
    b.signal != null ? "信号 " + b.signal : "",
    b.cloutChange != null ? "贡献度 " + b.cloutChange : "",
    ...(b.players
      ?.flat()
      .filter((p) => p.me)
      .flatMap((p) => [
        p.weapon,
        p.sub,
        p.special,
        ...(p.gear?.flatMap((g) => [
          g.name,
          g.brand,
          g.main,
          ...(g.subs ?? []),
        ]) ?? []),
      ]) ?? []),
    ...(b.teams?.map((t) => t.name) || []),
    myTitle,
  ]
    .join(" ")
    .toLowerCase();
}
export function appendField(q: Scope, key: string, item: string): Scope {
  const chosen = q.fields?.[key] ?? [];
  if (chosen.includes(item)) return q;
  if (key === "duration") {
    const center = readDuration(item)?.seconds;
    if (
      center != null &&
      chosen.some((x) => readDuration(x)?.seconds === center)
    )
      return q;
  }
  return { ...q, fields: { ...q.fields, [key]: [...chosen, item] } };
}
export function filterRows(
  sorted: Battle[],
  q: Scope,
  s: Map<string, string>,
  linked?: ReadonlySet<string>,
) {
  const fields = Object.entries(q.fields || {}).filter(([, v]) => v.length);
  const ranges = q.fields?.duration?.map(readDuration);
  let rows = sorted.filter((b) => {
    if (
      q.kind !== "archive" &&
      (!eligible(b) ||
        ((q.kind || "standard") === "standard" &&
          (!standard.includes(b.lobby) || isEventBattle(b))))
    )
      return false;
    if (
      (q.fav && !b.favorite) ||
      (q.query && !searchText(b).includes(q.query.toLowerCase()))
    )
      return false;
    if (
      (q.from && day(b.time) < q.from) ||
      (q.to && (!b.time || day(b.time) > q.to))
    )
      return false;
    return fields.every(([k, v]) => {
      if (k === "duration") {
        const seconds = b.duration;
        return seconds == null
          ? v.includes("")
          : ranges?.some((r) => r && r.from <= seconds && seconds <= r.to);
      }
      if (k === "stage" && b.stage && v.includes(b.stage)) return true;
      if (k === "tags") return v.some((t) => b.tags?.includes(t));
      if (k === "medals") return medalOptions(b).some((m) => v.includes(m));
      // Older saved filters stored only the first two tricolor scores.
      if (k === "score" && b.third != null && v.includes(scoreOption(b, false)))
        return true;
      return v.includes(value(b, k, s, linked));
    });
  });
  if (q.period === "today")
    rows = rows.filter((b) => day(b.time) === day(Date.now()));
  if (q.period === "latest") {
    const date = day(rows[0]?.time);
    rows = rows.filter((b) => date && day(b.time) === date);
  }
  if (q.period === "session") {
    const label = s.get(rows.find((b) => s.get(b.id))?.id || "");
    rows = rows.filter((b) => label && s.get(b.id) === label);
  }
  if (q.limit) rows = rows.filter((b) => b.time).slice(0, q.limit);
  return rows;
}
export function download(filename: string, data: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], { type: "application/octet-stream" }),
  );
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function publicRows(rows: Battle[]) {
  return rows.map((b) => ({
    time: b.time ? new Date(b.time).toISOString() : "",
    mode: b.mode,
    lobby: b.lobby,
    stage: b.stage,
    weapon: b.weapon,
    version: b.version,
    result: b.result,
    ko: b.ko,
    duration: b.duration,
    kills: b.kills,
    assists: b.assists,
    deaths: b.deaths,
    specials: b.specials,
    ink: b.ink,
    ours: b.ours,
    theirs: b.theirs,
    scoreUnit: b.scoreUnit,
  }));
}
export function exportRows(rows: Battle[], format: "csv" | "json") {
  if (!rows.length) return;
  const clean = publicRows(rows);
  const cell = (v: unknown) => {
    const raw = String(v ?? "");
    return (
      '"' +
      (/^[\s]*[=+@-]/.test(raw) ? "'" : "") +
      raw.replaceAll('"', '""') +
      '"'
    );
  };
  download(
    "Matchstamp-" + rows.length + "局." + format,
    format === "json"
      ? JSON.stringify(clean, null, 2)
      : "\ufeff" +
          [Object.keys(clean[0]), ...clean.map((r) => Object.values(r))]
            .map((row) => row.map(cell).join(","))
            .join("\r\n"),
  );
}
export function backup(p: Profile) {
  return JSON.stringify({ type: "ink-archive", version: 1, profile: p });
}
export function restore(json: string): Profile {
  const p = validateBackup(json);
  localizeImportedProfile(p);
  return { ...p, id: uid(), name: p.name + " · 恢复" };
}

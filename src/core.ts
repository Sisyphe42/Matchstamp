import { backupV2 } from "./host/vault/migrate";
import { validateBackup } from "./validation";
import type { Battle, Profile } from "./model";
import { day } from "./labels";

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
  if (
    (p.collections && Object.keys(p.collections).length > 0) ||
    p.battles.some((b) => b.ext && Object.keys(b.ext).length > 0)
  ) {
    return backupV2(p, p.game);
  }
  return JSON.stringify({ type: "ink-archive", version: 1, profile: p });
}
let profileNormalizer: ((p: Profile) => void) | undefined;
export function setProfileNormalizer(fn: (p: Profile) => void): void {
  profileNormalizer = fn;
}
export function restore(
  json: string,
  options?: { normalize?: (p: Profile) => void },
): Profile {
  const p = validateBackup(json);
  (options?.normalize ?? profileNormalizer)?.(p);
  return { ...p, id: uid(), name: p.name + " · 恢复" };
}

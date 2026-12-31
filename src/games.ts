import type { Game, Profile } from "./model";
import type { Vault } from "./storage";
import { isCover } from "./covers";

// v1 profiles do not need a rewrite. Preserving their IDs also preserves the
// browser file handle keys (profile ID + media ID) and all battle references.
export const defaultGameId = "splatoon3";
export function gameId(p: Profile): string {
  return p.game?.id ?? defaultGameId;
}

export function recordCount(profile: Profile): number {
  let extra = 0;
  const collections = profile.collections;
  const hasCoopCollection = Boolean(
    collections &&
      typeof collections === "object" &&
      Array.isArray(collections.coop),
  );
  if (collections && typeof collections === "object") {
    for (const rows of Object.values(collections)) {
      if (Array.isArray(rows)) extra += rows.length;
    }
  }
  const standaloneCoops = hasCoopCollection ? 0 : (profile.coops?.length ?? 0);
  return profile.battles.length + extra + standaloneCoops;
}

export function profilesFor(db: Vault, id: string): Profile[] {
  return db.profiles.filter((p) => gameId(p) === id);
}

export function gamesIn(db: Vault): Game[] {
  const games = new Map<string, Game>();
  for (const { game } of db.profiles) {
    if (game && !games.has(game.id)) games.set(game.id, game);
  }
  return [...games.values()];
}

export function pickProfile(db: Vault, id: string): Profile | undefined {
  const profiles = profilesFor(db, id);
  return profiles.find((p) => p.id === db.lastProfiles?.[id]) ?? profiles[0];
}

const styles: Game["style"][] = ["arcade", "racing", "arena", "tactics"];
const canonical = (name: string) => name.trim().replace(/\s+/gu, " ");
const nameKey = (name: string) =>
  name
    .normalize("NFKC")
    .replace(/[\s\u200B-\u200F\uFEFF]/gu, "")
    .toLowerCase();

let reservedProvider: (() => ReadonlySet<string>) | undefined;
let builtinLabelProvider: ((id: string) => string | undefined) | undefined;

export function setReservedGameNamesProvider(
  fn: () => ReadonlySet<string>,
): void {
  reservedProvider = fn;
}

export function setBuiltinGameLabelProvider(
  fn: (id: string) => string | undefined,
): void {
  builtinLabelProvider = fn;
}

function metadata(
  name: string,
  style: Game["style"],
  cover?: Game["cover"],
  checkReserved = true,
) {
  if (
    typeof name !== "string" ||
    !nameKey(name) ||
    /[\u0000-\u001f\u007f]/u.test(name)
  )
    throw Error("请填写有效的游戏名称。");
  if (checkReserved) {
    const key = nameKey(name);
    if (key === defaultGameId || reservedProvider?.().has(key)) {
      const label = builtinLabelProvider?.(defaultGameId);
      throw Error(
        label
          ? `这款游戏已内置，请直接切换到${label}。`
          : "该游戏名称已被内置游戏保留。",
      );
    }
  }
  if (!styles.includes(style)) throw Error("未识别的游戏主题。");
  if (cover !== undefined && !isCover(cover)) throw Error("封面格式无效。");
  return {
    name: canonical(name),
    style,
    ...(cover ? { cover: { ...cover } } : {}),
  };
}

// Called both on backup input and before assigning a custom ID as a map key.
export function isCustomGame(value: unknown): value is Game {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const g = value as Game;
  if (
    Object.keys(value).some(
      (k) => !["id", "name", "style", "cover"].includes(k),
    ) ||
    typeof g.id !== "string" ||
    !/^[a-z0-9][a-z0-9_-]*$/i.test(g.id) ||
    g.id.toLowerCase() === defaultGameId ||
    g.id === "prototype" ||
    Object.hasOwn(Object.prototype, g.id)
  )
    return false;
  try {
    return metadata(g.name, g.style, g.cover, false).name === g.name;
  } catch {
    return false;
  }
}

function available(db: Vault, name: string, except?: string) {
  const key = nameKey(name);
  return !gamesIn(db).some((g) => g.id !== except && nameKey(g.name) === key);
}
export function newGame(
  name: string,
  style: Game["style"],
  db: Vault,
  cover?: Game["cover"],
): Game {
  const details = metadata(name, style, cover);
  if (!available(db, details.name))
    throw Error("游戏名称已存在，请直接切换或换一个名称。");
  return { id: crypto.randomUUID(), ...details };
}

export function renameGame(
  db: Vault,
  id: string,
  name: string,
  style: Game["style"],
  cover?: Game["cover"],
) {
  if (id === defaultGameId) throw Error("内置游戏不能重命名。");
  const profiles = profilesFor(db, id);
  if (!profiles.length) throw Error("找不到该游戏。");
  const details = metadata(name, style, cover);
  if (!available(db, details.name, id))
    throw Error("游戏名称已存在，请换一个名称。");
  for (const profile of profiles) profile.game = { id, ...details };
}

function resolveGame(db: Vault, game: Game): Game {
  if (!isCustomGame(game)) throw Error("游戏标识、名称或主题无效。");
  const known = gamesIn(db).find((g) => g.id === game.id);
  if (known) return { ...known };
  // Never join distinct games just because their display names coincide.
  let name = game.name;
  for (let i = 2; !available(db, name); i++)
    name = game.name + "（恢复 " + i + "）";
  return { ...game, name };
}

export function activate(db: Vault, next: Profile, add = false): void {
  const previous = db.profiles.find((p) => p.id === db.current);
  const existing = db.profiles.find((p) => p.id === next.id);
  if (add) {
    if (existing) throw Error("档案标识重复，未覆盖已有档案。");
    db.profiles.push(
      next.game ? { ...next, game: resolveGame(db, next.game) } : next,
    );
  } else if (!existing || gameId(existing) !== gameId(next)) {
    throw Error("找不到该游戏的档案。");
  }
  db.lastProfiles ??= {};
  if (previous) db.lastProfiles[gameId(previous)] = previous.id;
  db.lastProfiles[gameId(next)] = next.id;
  db.current = next.id;
}

import type { Vault } from "../storage";
import type { Profile } from "../model";
import type { Defaults, Field, GamePlugin } from "./api";

type Values = { game: Defaults; profiles: Record<string, Defaults> };
export type PluginSettingsByGame = Record<
  string,
  {
    active?: string;
    saved: Record<string, Values>;
  }
>;

export function binding(db: Vault, p: Profile) {
  return p.game ? db.plugins?.[p.game.id]?.active : undefined;
}

export function selectPlugin(db: Vault, p: Profile, plugin?: GamePlugin) {
  if (!p.game || db.current !== p.id) return;
  const games = (db.plugins ??= {});
  const game = (games[p.game.id] ??= { saved: {} });
  game.active = plugin?.id;
}

export function defaults(db: Vault, p: Profile, plugin?: GamePlugin): Defaults {
  const result: Defaults = {};
  if (!plugin || !p.game || binding(db, p) !== plugin.id) return result;
  const saved = db.plugins?.[p.game.id]?.saved[plugin.id];
  if (!saved) return result;
  for (const { field, scope, options } of plugin.settings ?? []) {
    const values = scope === "game" ? saved.game : saved.profiles[p.id];
    const value = values?.[field];
    if (value && options.includes(value)) result[field] = value;
  }
  return result;
}

export function setDefault(
  db: Vault,
  p: Profile,
  plugin: GamePlugin,
  field: Field,
  value: string,
) {
  const setting = plugin.settings?.find((s) => s.field === field);
  if (
    !p.game ||
    p.id !== db.current ||
    !setting ||
    (value && !setting.options.includes(value))
  )
    return;
  const game = db.plugins?.[p.game.id];
  if (game?.active !== plugin.id) return;
  const saved = (game.saved[plugin.id] ??= { game: {}, profiles: {} });
  const values =
    setting.scope === "game" ? saved.game : (saved.profiles[p.id] ??= {});
  if (value) values[field] = value;
  else delete values[field];
}

export function removeProfileDefaults(db: Vault, p: Profile) {
  if (!p.game) return;
  for (const values of Object.values(db.plugins?.[p.game.id]?.saved ?? {}))
    delete values.profiles[p.id];
}

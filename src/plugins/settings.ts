import type { Vault } from "../storage";
import type { Profile } from "../model";
import type { Defaults, Field, GamePlugin, PluginPreference } from "./api";

type Preferences = Record<string, string | boolean>;
type Personal = { preferences?: Preferences; read?: boolean; state?: string };
type Values = {
  stateVersion?: number;
  game: Defaults;
  profiles: Record<string, Defaults>;
  preferences?: Preferences;
  personal?: Record<string, Personal>;
};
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

function savedFor(db: Vault, p: Profile, plugin: GamePlugin) {
  if (!p.game || binding(db, p) !== plugin.id) return;
  const values = db.plugins?.[p.game.id]?.saved[plugin.id];
  if ((values?.stateVersion ?? 1) === (plugin.compatibility?.stateVersion ?? 1)) return values;
}

function editValues(db: Vault, p: Profile, plugin: GamePlugin) {
  if (!p.game || db.current !== p.id) return;
  const game = db.plugins?.[p.game.id];
  if (game?.active !== plugin.id) return;
  const version = plugin.compatibility?.stateVersion ?? 1;
  const saved = (game.saved[plugin.id] ??= {
    game: {},
    profiles: {},
    stateVersion: version,
  });
  if ((saved.stateVersion ?? 1) !== version) return;
  saved.stateVersion ??= version;
  return saved;
}

function personal(saved: Values, p: Profile): Personal {
  return ((saved.personal ??= {})[p.id] ??= {});
}

export function defaults(db: Vault, p: Profile, plugin?: GamePlugin): Defaults {
  const result: Defaults = {};
  if (!plugin) return result;
  const saved = savedFor(db, p, plugin);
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
  const saved = editValues(db, p, plugin);
  if (!saved) return;
  const values =
    setting.scope === "game" ? saved.game : (saved.profiles[p.id] ??= {});
  if (value) values[field] = value;
  else delete values[field];
}

function accepts(
  pref: PluginPreference,
  value: unknown,
): value is string | boolean {
  return pref.type === "toggle"
    ? typeof value === "boolean"
    : typeof value === "string" &&
        (pref.type === "select"
          ? pref.options.includes(value)
          : !/[\r\n]/.test(value));
}
export function preferences(
  db: Vault,
  p: Profile,
  plugin: GamePlugin,
): Preferences {
  const saved = savedFor(db, p, plugin);
  const result: Preferences = {};
  for (const pref of plugin.preferences ?? []) {
    const group = pref.scope === "game" ? saved : saved?.personal?.[p.id];
    const value = group?.preferences?.[pref.key];
    result[pref.key] = accepts(pref, value) ? value : pref.default;
  }
  return result;
}
export function setPreference(
  db: Vault,
  p: Profile,
  plugin: GamePlugin,
  key: string,
  value: unknown,
) {
  const pref = plugin.preferences?.find((x) => x.key === key);
  if (!pref || !accepts(pref, value)) return;
  const saved = editValues(db, p, plugin);
  if (!saved) return;
  const group = pref.scope === "game" ? saved : personal(saved, p);
  (group.preferences ??= {})[key] = value;
}
export function recordAccess(db: Vault, p: Profile, plugin: GamePlugin) {
  return (
    !!plugin.permissions?.includes("records:read") &&
    savedFor(db, p, plugin)?.personal?.[p.id]?.read === true
  );
}
export function setRecordAccess(
  db: Vault,
  p: Profile,
  plugin: GamePlugin,
  enabled: boolean,
) {
  if (!plugin.permissions?.includes("records:read")) return;
  const saved = editValues(db, p, plugin);
  if (saved) personal(saved, p).read = enabled;
}
export const maxStateBytes = 65536;
export function readState(db: Vault, p: Profile, plugin: GamePlugin) {
  if (!plugin.permissions?.includes("state:write")) return null;
  const value = savedFor(db, p, plugin)?.personal?.[p.id]?.state;
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
export function saveState(
  db: Vault,
  p: Profile,
  plugin: GamePlugin,
  value: unknown,
) {
  if (
    !plugin.permissions?.includes("state:write") ||
    typeof value !== "string" ||
    value.length > maxStateBytes ||
    new TextEncoder().encode(value).length > maxStateBytes
  )
    return;
  try {
    JSON.parse(value);
  } catch {
    return;
  }
  const saved = editValues(db, p, plugin);
  if (!saved) return;
  const group = personal(saved, p);
  if (value === "null") delete group.state;
  else group.state = value;
}

export function removeProfileDefaults(db: Vault, p: Profile) {
  if (!p.game) return;
  for (const values of Object.values(db.plugins?.[p.game.id]?.saved ?? {})) {
    delete values.profiles[p.id];
    if (values.personal) delete values.personal[p.id];
  }
}

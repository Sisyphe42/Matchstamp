import { msg } from "../../i18n";
import type { GameAiAdapter, GamePluginModule } from "../../../sdk/v3";
import { setProfileNormalizer } from "../../core";
import {
  gameId,
  setBuiltinGameLabelProvider,
  setReservedGameNamesProvider,
} from "../../games";
import { setLegacyLinkValidator } from "../vault/migrate";
import { genericPlugin } from "../generic/plugin";
import { checkHostCompatibility } from "./compatibility";

const builtinPlugins = new Map<string, GamePluginModule>([
  [genericPlugin.manifest.id, genericPlugin],
]);

const dynamicModulePlugins = new Map<string, GamePluginModule>();
const startupFailures = new WeakMap<GamePluginModule, string>();
let activeRemovedBuiltins: ReadonlySet<string> = new Set();

export function registerBuiltinPlugin(plugin: GamePluginModule): void {
  checkHostCompatibility(plugin.manifest);
  startupFailures.delete(plugin);
  builtinPlugins.set(plugin.manifest.id, plugin);
}

export function suspendBuiltin(plugin: GamePluginModule, error: unknown) {
  if (builtinPlugins.get(plugin.manifest.id) !== plugin) throw error;
  startupFailures.set(plugin, error instanceof Error ? error.message : msg("无法安全升级档案。"));
}

export function builtinStartupError(plugin: GamePluginModule) {
  return startupFailures.get(plugin);
}

export function unregisterBuiltinPlugin(id: string): void {
  if (id === genericPlugin.manifest.id) return;
  builtinPlugins.delete(id);
}

export function listBuiltinPlugins(): GamePluginModule[] {
  return [...builtinPlugins.values()];
}

export function setRemovedBuiltins(ids: Iterable<string>): void {
  activeRemovedBuiltins = new Set(ids);
}

export function syncDynamicModulePlugins(
  plugins: Iterable<GamePluginModule>,
): void {
  dynamicModulePlugins.clear();
  for (const plugin of plugins) {
    if (plugin.manifest.runtime === "module") {
      dynamicModulePlugins.set(plugin.manifest.id, plugin);
    }
  }
}

export function listActivePlugins(options?: {
  removedBuiltins?: ReadonlySet<string>;
}): GamePluginModule[] {
  const removed = options?.removedBuiltins ?? activeRemovedBuiltins;
  const active = new Map<string, GamePluginModule>();
  for (const [id, plugin] of builtinPlugins) {
    if (!removed.has(id) && !startupFailures.has(plugin)) active.set(id, plugin);
  }
  for (const [id, plugin] of dynamicModulePlugins) {
    active.set(id, plugin);
  }
  return [...active.values()];
}

export function getRegisteredPlugin(
  id: string,
  options?: { removedBuiltins?: ReadonlySet<string> },
): GamePluginModule | undefined {
  const dynamic = dynamicModulePlugins.get(id);
  if (dynamic) return dynamic;
  const removed = options?.removedBuiltins ?? activeRemovedBuiltins;
  if (removed.has(id)) return undefined;
  const plugin = builtinPlugins.get(id);
  return plugin && !startupFailures.has(plugin) ? plugin : undefined;
}

function mergeAiAdapter(
  base: GameAiAdapter | undefined,
  override: GameAiAdapter | undefined,
): GameAiAdapter | undefined {
  if (!override) return base;
  if (!base) return override;
  const merged: GameAiAdapter = { ...base };
  for (const key of Object.keys(override) as (keyof GameAiAdapter)[]) {
    if (override[key] !== undefined) {
      (merged as Record<string, unknown>)[key] = override[key];
    }
  }
  return merged;
}

export function isBuiltinModuleId(id: string): boolean {
  return builtinPlugins.get(id)?.manifest.runtime === "module";
}

export function resolveGamePlugin(
  id: string,
  options?: { removedBuiltins?: ReadonlySet<string> },
): GamePluginModule {
  const found = getRegisteredPlugin(id, options);
  if (!found) return genericPlugin;
  if (found === genericPlugin) return found;
  return { ...found, ai: mergeAiAdapter(genericPlugin.ai, found.ai) };
}

setProfileNormalizer((p) => {
  resolveGamePlugin(gameId(p)).data?.normalizeLegacyProfile?.(p);
});

setReservedGameNamesProvider(() => {
  const names = new Set<string>();
  for (const plugin of listActivePlugins()) {
    for (const key of plugin.data?.reservedGameNames ?? []) {
      names.add(key);
    }
  }
  return names;
});

setBuiltinGameLabelProvider((id) => getRegisteredPlugin(id)?.manifest.name);

setLegacyLinkValidator((p, ctx) => {
  const id = gameId(p);
  const plugin = getRegisteredPlugin(id) ?? builtinPlugins.get(id);
  if (plugin && startupFailures.has(plugin)) return true;
  return plugin?.data?.validateLegacyLinks?.(p, ctx) ?? true;
});

import { msg } from "../../i18n";
import type { GamePluginModule } from "../../../sdk/v3";
import { gameId } from "../../games";
import type { Vault } from "../../storage";
import { listActivePlugins, suspendBuiltin } from "../registry/builtins";
import { checkHostCompatibility } from "../registry/compatibility";
import { preservesStoredRecords, validateStoredProfile } from "./migrate";

export function upgradePluginProfiles(
  vault: Vault,
  plugin: GamePluginModule,
): Vault {
  const { data, manifest } = plugin;
  if (!data?.normalizeLegacyProfile && !data?.upgradeLegacyProfile)
    return vault;
  checkHostCompatibility(manifest, vault);
  let changed = false;
  const profiles = vault.profiles.map((original) => {
    if (gameId(original) !== manifest.id) return original;
    const copy = structuredClone(original);
    data.normalizeLegacyProfile?.(copy);
    const next = data.upgradeLegacyProfile
      ? data.upgradeLegacyProfile(copy)
      : copy;
    if (
      !validateStoredProfile(next) ||
      next.id !== original.id ||
      gameId(next) !== gameId(original)
    )
      throw new Error(msg("插件返回的档案格式或归属异常，原档案已保留。"));
    if (JSON.stringify(original) === JSON.stringify(next)) return original;
    if (!preservesStoredRecords(original, next))
      throw new Error(msg("插件升级会丢失或重复已有记录，原档案已保留。"));
    changed = true;
    return structuredClone(next);
  });
  return changed ? { ...vault, profiles } : vault;
}

export function upgradeVault(vault: Vault): Vault {
  const removedBuiltins = new Set(vault.pluginState?.removedBuiltins);
  let next = vault;
  for (const plugin of listActivePlugins({ removedBuiltins })) {
    try {
      next = upgradePluginProfiles(next, plugin);
    } catch (error) {
      suspendBuiltin(plugin, error);
    }
  }
  return next;
}

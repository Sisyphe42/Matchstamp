import { diagnostic } from "../../i18n";
import { appVersion } from "#matchstamp-version";
import {
  assertPluginCompatibility,
  pluginStateVersion,
  type SupportedPlugin,
} from "../../../sdk/v3/compatibility";
import type { Vault } from "../../storage";
import { vaultSchemaVersion } from "../vault/schema";

export function checkHostCompatibility(
  manifest: SupportedPlugin,
  vault?: Vault,
) {
  if (
    vault?.schemaVersion !== undefined &&
    vault.schemaVersion !== vaultSchemaVersion
  )
    throw new Error(diagnostic("请先使用兼容的 Matchstamp 打开并升级档案。"));
  assertPluginCompatibility(manifest, appVersion, vaultSchemaVersion);
  if (!vault?.plugins) return;
  const expected = pluginStateVersion(manifest);
  for (const game of Object.values(vault.plugins)) {
    const saved = game.saved[manifest.id];
    if (saved && (saved.stateVersion ?? 1) !== expected)
      throw new Error(
        diagnostic(
          "此插件使用本机设置格式 v{0}，已有设置为 v{1}。请安装支持原设置的版本，原数据已保留。",
          expected,
          saved.stateVersion ?? 1,
        ),
      );
  }
}

export function accessSignature(manifest: SupportedPlugin) {
  const network = manifest.apiVersion === 3 ? manifest.network : undefined;
  return JSON.stringify([
    [...(manifest.permissions ?? [])].sort(),
    [...(network?.direct ?? [])].sort(),
    (network?.proxy ?? []).map(({ id, method, path, upstream }) =>
      JSON.stringify([id, method, path, upstream]),
    ).sort(),
    (network?.credentials ?? []).map(({ id, origin, kind }) =>
      JSON.stringify([id, origin, kind]),
    ).sort(),
  ]);
}

export function samePluginAccess(saved: SupportedPlugin, actual: SupportedPlugin) {
  return accessSignature(saved) === accessSignature(actual);
}

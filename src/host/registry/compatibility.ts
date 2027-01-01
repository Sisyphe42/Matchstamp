import { msg } from "../../i18n";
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
    throw new Error(msg("请先使用兼容的 Matchstamp 打开并升级档案。"));
  assertPluginCompatibility(manifest, appVersion, vaultSchemaVersion);
  if (!vault?.plugins) return;
  const expected = pluginStateVersion(manifest);
  for (const game of Object.values(vault.plugins)) {
    const saved = game.saved[manifest.id];
    if (saved && (saved.stateVersion ?? 1) !== expected)
      throw new Error(
        msg(
          "此插件使用本机设置格式 v{0}，已有设置为 v{1}。请安装支持原设置的版本，原数据已保留。",
          expected,
          saved.stateVersion ?? 1,
        ),
      );
  }
}

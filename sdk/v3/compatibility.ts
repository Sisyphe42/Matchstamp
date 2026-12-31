import type { GamePlugin } from "../../src/plugins/api";
import { hasNewerRelease } from "../versions";
import {
  supportedPluginApis,
  validateCompatibility,
  type GamePluginManifestV3,
} from "./manifest";
import { vaultSchemaVersion } from "./model";

export type SupportedPlugin = GamePlugin | GamePluginManifestV3;

export function pluginStateVersion(manifest: SupportedPlugin): number {
  return manifest.compatibility?.stateVersion ?? 1;
}

export function assertPluginCompatibility(
  manifest: SupportedPlugin,
  hostVersion: string,
  vaultVersion: number = vaultSchemaVersion,
): void {
  if (!supportedPluginApis.includes(manifest.apiVersion))
    throw new Error("此版本的 Matchstamp 不支持该插件 API。");
  const rules = manifest.compatibility;
  if (rules !== undefined) {
    validateCompatibility(rules);
    if (hasNewerRelease(hostVersion, rules.minHost))
      throw new Error(
        "此插件需要 Matchstamp v" +
          rules.minHost +
          " 或更高版本，请先更新软件。",
      );
    if (rules.beforeHost && !hasNewerRelease(hostVersion, rules.beforeHost))
      throw new Error(
        "此插件只支持低于 v" +
          rules.beforeHost +
          " 的 Matchstamp，请安装兼容的插件版本。",
      );
  }
  // Manifests predating this contract were designed for the v2 vault.
  if (!(rules?.vaultVersions ?? [2]).includes(vaultVersion))
    throw new Error(
      "此插件不支持档案格式 v" + vaultVersion + "，请安装兼容的插件版本。",
    );
}

export function samePluginCompatibility(
  a: SupportedPlugin,
  b: SupportedPlugin,
): boolean {
  if (a.apiVersion !== b.apiVersion) return false;
  const left = a.compatibility;
  const right = b.compatibility;
  if (!left || !right) return left === right;
  validateCompatibility(left);
  validateCompatibility(right);
  return (
    left.minHost === right.minHost &&
    left.beforeHost === right.beforeHost &&
    pluginStateVersion(a) === pluginStateVersion(b) &&
    left.vaultVersions.length === right.vaultVersions.length &&
    left.vaultVersions.every((version) => right.vaultVersions.includes(version))
  );
}

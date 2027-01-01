import { msg } from "../../i18n";
import { createStore, del, get, keys, set, update } from "idb-keyval";
import type { GamePlugin } from "../../plugins/api";
import type { GamePluginManifestV3 } from "../../../sdk/v3";
import type { Vault } from "../../storage";

export type PluginInstallSource = "builtin" | "catalog" | "upload" | "dev-sync" | "url";

export type InstalledPluginRecord = {
  id: string;
  manifest: GamePlugin | GamePluginManifestV3;
  packageBytes: Uint8Array;
  sha256: string;
  source: Exclude<PluginInstallSource, "builtin">;
  sourceUrl?: string;
  installedAt: number;
  updatedAt: number;
};

const pluginStore = createStore("matchstamp-plugins", "packages");

export async function listInstalledPackages(): Promise<InstalledPluginRecord[]> {
  const allKeys = await keys<string>(pluginStore);
  const items: InstalledPluginRecord[] = [];
  for (const key of allKeys) {
    const record = await get<InstalledPluginRecord>(key, pluginStore);
    if (record && typeof record.id === "string" && record.packageBytes instanceof Uint8Array) {
      items.push(record);
    }
  }
  return items.sort((a, b) => a.id.localeCompare(b.id));
}

export async function getInstalledPackage(
  id: string,
): Promise<InstalledPluginRecord | undefined> {
  return get<InstalledPluginRecord>(id, pluginStore);
}

export async function saveInstalledPackage(
  record: InstalledPluginRecord,
): Promise<void> {
  await set(record.id, record, pluginStore);
}

export type PluginRevision = Pick<InstalledPluginRecord,
  "id" | "sha256" | "source" | "sourceUrl" | "updatedAt"
>;

export function requireRevision(
  current: InstalledPluginRecord | undefined,
  expected: PluginRevision,
): asserts current is InstalledPluginRecord {
  if (!current || current.id !== expected.id || current.sha256 !== expected.sha256 ||
      current.updatedAt !== expected.updatedAt || current.source !== expected.source ||
      current.sourceUrl !== expected.sourceUrl)
    throw new Error(msg("插件已在其他窗口变更，请刷新页面后重新检查。"));
}

export async function replaceInstalledPackage(
  record: InstalledPluginRecord,
  expected: PluginRevision,
) {
  await update<InstalledPluginRecord>(record.id, (current) => {
    requireRevision(current, expected);
    return record;
  }, pluginStore);
}

export async function deleteInstalledPackage(id: string): Promise<void> {
  await del(id, pluginStore);
}

export function isBuiltinRemoved(vault: Vault, id: string): boolean {
  return Boolean(vault.pluginState?.removedBuiltins?.includes(id));
}

export function markBuiltinRemoved(vault: Vault, id: string): void {
  const state = (vault.pluginState ??= {});
  const list = state.removedBuiltins ?? [];
  if (!list.includes(id)) {
    state.removedBuiltins = [...list, id].sort();
  }
}

export function clearBuiltinRemoved(vault: Vault, id: string): void {
  const list = vault.pluginState?.removedBuiltins;
  if (!list?.length) return;
  const next = list.filter((item) => item !== id);
  if (next.length) vault.pluginState = { ...vault.pluginState, removedBuiltins: next };
  else if (vault.pluginState) {
    delete vault.pluginState.removedBuiltins;
    if (!Object.keys(vault.pluginState).length) delete vault.pluginState;
  }
}

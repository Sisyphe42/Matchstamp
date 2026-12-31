import { defaultGameId, isCustomGame } from "../../games";
import type { Game, Profile } from "../../model";
import type { Vault } from "../../storage";
import {
  hasUnsafeKeyDeep,
  projectProfileV2ToLegacy,
  validateProfileV1,
  validateProfileV2,
  validateStoredProfile,
} from "./migrate";
import { vaultSchemaVersion } from "./schema";

export class VaultOpenError extends Error {}

function invalid(): never {
  throw new VaultOpenError("本地档案结构或关联异常，无法安全打开。");
}

export function assertVaultVersion(
  value: unknown,
): 1 | typeof vaultSchemaVersion {
  if (value === undefined || value === 1) return 1;
  if (value === vaultSchemaVersion) return value;
  if (typeof value === "number" && value > vaultSchemaVersion)
    throw new VaultOpenError("本地档案由新版 Matchstamp 保存，请先更新软件。");
  throw new VaultOpenError("无法识别本地档案的版本，请使用保存它的版本打开。");
}

export function normalizeVaultView(vault: Vault): Vault {
  assertVaultVersion(vault.schemaVersion);
  const games = { ...vault.games };
  for (const profile of vault.profiles) {
    if (profile.game && !Object.hasOwn(games, profile.game.id))
      games[profile.game.id] = profile.game;
  }
  return { ...vault, schemaVersion: vaultSchemaVersion, games };
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function identifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    !!value.trim() &&
    !Object.hasOwn(Object.prototype, value) &&
    value !== "prototype" &&
    !/[\u0000-\u001f]/.test(value)
  );
}

function validEnvelope(value: Record<string, unknown>) {
  const { rev, current, commit, games, lastProfiles, plugins, pluginState } =
    value;
  return (
    typeof rev === "number" &&
    Number.isSafeInteger(rev) &&
    rev >= 0 &&
    identifier(current) &&
    (commit === undefined || typeof commit === "string") &&
    (games === undefined ||
      (object(games) &&
        Object.entries(games).every(
          ([key, game]) => isCustomGame(game) && game.id === key,
        ))) &&
    (lastProfiles === undefined ||
      (object(lastProfiles) &&
        Object.entries(lastProfiles).every(
          ([key, id]) => identifier(key) && identifier(id),
        ))) &&
    (plugins === undefined ||
      (object(plugins) &&
        Object.entries(plugins).every(
          ([key, entry]) =>
            identifier(key) &&
            object(entry) &&
            object(entry.saved) &&
            Object.values(entry.saved).every(
              (settings) =>
                object(settings) &&
                object(settings.game) &&
                object(settings.profiles) &&
                (settings.stateVersion === undefined ||
                  (typeof settings.stateVersion === "number" &&
                    Number.isSafeInteger(settings.stateVersion) &&
                    settings.stateVersion > 0)),
            ) &&
            (entry.active === undefined || identifier(entry.active)),
        ))) &&
    (pluginState === undefined ||
      (object(pluginState) &&
        (pluginState.removedBuiltins === undefined ||
          (Array.isArray(pluginState.removedBuiltins) &&
            pluginState.removedBuiltins.every(identifier)))))
  );
}

export type OpenedVault = {
  vault: Vault;
  copies: Map<string, string>;
};

// Older clients wrote flat profiles. SDK snapshots carry gameId and a
// separate games index. The UI still consumes the flat representation.
export function openStoredVault(value: unknown): OpenedVault {
  if (!object(value)) return invalid();
  const version = assertVaultVersion(value.schemaVersion);
  if (!validEnvelope(value) || !Array.isArray(value.profiles)) return invalid();
  const games = value.games as Record<string, Game> | undefined;
  const canonical = value.profiles.some(
    (p) => object(p) && Object.hasOwn(p, "gameId"),
  );
  if (version === 1 && canonical) return invalid();
  const migrate = version === 1 || canonical;
  if (migrate && hasUnsafeKeyDeep(value)) return invalid();

  const ids = new Set<string>();
  const copies = new Map<string, string>();
  const profiles = value.profiles.map((profile: unknown): Profile => {
    if (!object(profile) || !identifier(profile.id) || ids.has(profile.id))
      return invalid();
    ids.add(profile.id);
    if (canonical) {
      if (!validateProfileV2(profile)) return invalid();
      const game = profile.game ?? games?.[profile.gameId];
      if (!game && profile.gameId !== defaultGameId) return invalid();
      copies.set(
        profile.id,
        JSON.stringify({ type: "ink-archive", version: 2, profile, game }),
      );
      return projectProfileV2ToLegacy(profile, games);
    }
    if (version === 1) {
      if (!validateProfileV1(profile)) return invalid();
      copies.set(
        profile.id,
        JSON.stringify({ type: "ink-archive", version: 1, profile }),
      );
      return profile;
    }
    if (!validateStoredProfile(profile)) return invalid();
    return profile;
  });
  if (!ids.has(value.current as string)) return invalid();
  const vault = normalizeVaultView({ ...(value as Vault), profiles });
  if (migrate) {
    if (!Number.isSafeInteger(vault.rev + 1)) return invalid();
    vault.rev++;
    vault.commit = crypto.randomUUID();
  }
  return { vault, copies };
}

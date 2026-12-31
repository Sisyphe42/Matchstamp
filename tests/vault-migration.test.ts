import assert from "node:assert/strict";
import { test } from "node:test";
import { blank } from "../src/core";
import { example } from "../plugins/splatoon3/model/workspaceCore";
import { validateBackup } from "../src/validation";
import { migrateVaultV1ToV2 } from "../src/host/vault/migrate";
import { openStoredVault, VaultOpenError } from "../src/host/vault/open";
import { replaceParent, type Vault } from "../src/storage";

function legacy() {
  const game = { id: "cards", name: "牌局", style: "tactics" as const };
  const personal = { ...blank("旧版个人"), id: "personal" };
  const custom = { ...blank("联赛"), id: "league", game };
  const settings = {
    game: {},
    profiles: {},
    personal: { league: { read: true, state: "local-only" } },
  };
  return {
    profiles: [personal, custom],
    current: custom.id,
    rev: 12,
    commit: "before",
    lastProfiles: { cards: custom.id },
    plugins: {
      cards: { active: "league-kit", saved: { "league-kit": settings } },
    },
    pluginState: { removedBuiltins: ["removed"] },
  };
}

test("open the earliest unversioned vault once and preserve IDs and local plugin settings", () => {
  for (const source of [legacy(), { ...legacy(), schemaVersion: 1 }]) {
    const before = structuredClone(source);
    const { vault, copies } = openStoredVault(source);
    assert.deepEqual(source, before);
    assert.equal(vault.schemaVersion, 2);
    assert.equal(vault.rev, source.rev + 1);
    assert.notEqual(vault.commit, source.commit);
    assert.deepEqual(vault.profiles, source.profiles);
    assert.deepEqual(vault.games, { cards: source.profiles[1].game });
    assert.equal(vault.current, "league");
    assert.deepEqual(vault.plugins, source.plugins);
    assert.deepEqual(vault.pluginState, source.pluginState);
    assert.deepEqual(vault.lastProfiles, source.lastProfiles);
    for (const profile of source.profiles) {
      const json = copies.get(profile.id)!;
      assert.deepEqual(validateBackup(json), profile);
      assert.doesNotMatch(json, /local-only|removedBuiltins/);
    }
    assert.deepEqual(openStoredVault(vault), { vault, copies: new Map() });
    assert.throws(
      () => replaceParent(vault, before as Vault, vault),
      /另一窗口/,
    );
  }
});

test("preserve record, batch, media and extension identities between runtime and SDK snapshots", () => {
  const source = legacy();
  const demo = example();
  demo.id = "personal";
  const game = source.profiles[1].game!;
  const raw: Vault = { ...source, profiles: [demo, source.profiles[1]] };
  const migrated = openStoredVault(raw);
  assert.deepEqual(migrated.vault.profiles[0], demo);
  assert.equal(
    validateBackup(migrated.copies.get(demo.id)!).battles.length,
    demo.battles.length,
  );
  const sdk = migrateVaultV1ToV2(raw);
  delete sdk.profiles[1].game;
  sdk.profiles[1].collections = {
    events: [{ id: "a", extra: { mark: "kept" } }],
  };
  const { vault, copies } = openStoredVault(sdk);
  assert.deepEqual(vault.profiles[1].game, game);
  assert.deepEqual(vault.profiles[1].collections, sdk.profiles[1].collections);
  assert.deepEqual(
    vault.profiles[0].battles.map((b) => b.id),
    demo.battles.map((b) => b.id),
  );
  assert.deepEqual(vault.profiles[0].media, demo.media);
  assert.deepEqual(vault.profiles[0].batches, demo.batches);
  assert.deepEqual(vault.profiles[0].coops, demo.coops);
  assert.deepEqual(validateBackup(copies.get("league")!).game, game);
  assert.deepEqual(openStoredVault(vault).vault, vault);
  assert.throws(() => openStoredVault({ ...sdk, games: {} }), VaultOpenError);
});

test("never silently reinterpret malformed, mixed or future vaults", () => {
  const data = legacy();
  const sdk = migrateVaultV1ToV2(data);
  for (const input of [
    null,
    [],
    {},
    1,
    ...[0, null, -1, 1.25, "2", 3, 91].map((schemaVersion) => ({
      ...data,
      schemaVersion,
    })),
    { ...data, rev: -1 },
    { ...data, rev: Number.MAX_SAFE_INTEGER },
    { ...data, current: "missing" },
    {
      ...data,
      schemaVersion: 2,
      profiles: [{ ...data.profiles[1], media: [null] }],
    },
    { ...data, profiles: [...data.profiles, data.profiles[0]] },
    { ...data, profiles: [{ ...data.profiles[1], media: null }] },
    {
      ...data,
      profiles: [{ ...data.profiles[1], prefs: { forbidden: true } }],
    },
    { ...data, pluginState: { removedBuiltins: "no" } },
    { ...data, games: { wrong: data.profiles[1].game } },
    { ...data, plugins: { test: { saved: [] } } },
    { ...data, profiles: sdk.profiles },
    { ...sdk, profiles: [sdk.profiles[0], data.profiles[1]] },
    { ...data, extra: JSON.parse('{"__proto__":{"bad":true}}') },
  ])
    assert.throws(() => openStoredVault(input), VaultOpenError);
});

test("a newer schema appearing between reading and saving cannot be replaced", () => {
  const { vault } = openStoredVault(legacy());
  const future = { ...vault, schemaVersion: 3 } as unknown as Vault;
  assert.throws(() => openStoredVault(future), /先更新软件/);
  assert.throws(() => replaceParent(future, vault, vault), /先更新软件/);
  assert.throws(() => replaceParent(vault, vault, future), /先更新软件/);
});

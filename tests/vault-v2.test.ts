import { test } from "node:test";
import assert from "node:assert/strict";
import { backup, blank } from "../src/core";
import { example } from "../plugins/splatoon3/model/workspaceCore";
import { updateBattle } from "../plugins/splatoon3/import/importer";
import type { Battle, Game, Profile } from "../src/model";
import type { Vault } from "../src/storage";
import { validateBackup } from "../src/validation";
import {
  backupV2,
  migrateProfileV1ToV2,
  migrateVaultV1ToV2,
  projectProfileV2ToLegacy,
  validateBackupV2,
} from "../src/host/vault/migrate";
import type { ProfileV2 } from "../src/host/vault/schema";

function sampleDemo(): Profile {
  const p = example();
  p.media.push({
    id: "custom-vid",
    kind: "video",
    name: "测试录像",
    links: [{ battleId: p.battles[0].id, start: 0, end: 60 }],
    marks: [{ id: "mark-1", time: 12, end: 18, title: "重点" }],
  });
  updateBattle(p, {
    ...p.battles[0],
    notes: "保留手记",
    extra: { 自定义键: "自定义值" },
  });
  return p;
}

function sampleCustom(): { game: Game; profile: Profile } {
  const game: Game = { id: "card-arena", name: "Card Arena", style: "tactics" };
  const profile: Profile = {
    ...blank("牌局档案"),
    game,
    battles: [
      {
        id: "m1",
        source: "手动",
        mode: "ranked",
        lobby: "",
        stage: "大厅",
        weapon: "快攻卡组",
        version: "2.1.0",
        result: "win",
        extra: { 对手: "对手 A" },
      },
    ],
  };
  return { game, profile };
}

test("migrateProfileV1ToV2 is lossless and idempotent on demo and custom profiles", () => {
  const demo = sampleDemo();
  const handleBefore = demo.media.map((m) => demo.id + ":" + m.id);
  const firstBattle = demo.battles[0] as Battle & {
    futureField?: { nested: number[]; flag: boolean };
  };
  firstBattle.futureField = { nested: [1, 2, 3], flag: true };

  const v2 = migrateProfileV1ToV2(demo);
  assert.equal(v2.gameId, "splatoon3");
  assert.equal("coops" in v2, false);
  assert.equal(Array.isArray(v2.collections?.coop), true);
  assert.equal(v2.collections?.coop.length, demo.coops!.length);
  assert.equal("lobby" in v2.battles[0], false);
  assert.equal(v2.battles[0].ext?.lobby, demo.battles[0].lobby);
  assert.deepEqual(v2.battles[0].ext?.futureField, {
    nested: [1, 2, 3],
    flag: true,
  });
  assert.deepEqual(v2.history, demo.history);
  assert.deepEqual(
    v2.media.map((m) => v2.id + ":" + m.id),
    handleBefore,
  );

  // Roundtrip projection preserves every legacy field, media ID, prefs, extra and unknown fields inside ext.
  const projected = projectProfileV2ToLegacy(v2);
  const { futureField: expectedFuture, ...expectedBattle0 } = demo.battles[0] as Battle & {
    futureField?: unknown;
  };
  assert.deepEqual(projected.battles[0], {
    ...expectedBattle0,
    ext: { futureField: expectedFuture },
  });
  assert.deepEqual(projected.battles.slice(1), demo.battles.slice(1));
  assert.deepEqual(projected.coops, demo.coops);
  assert.deepEqual(projected.media, demo.media);
  assert.deepEqual(projected.prefs, demo.prefs);

  // Idempotency: migrating twice equals migrating once and never nests ext.ext.
  const v2Again = migrateProfileV1ToV2(v2);
  assert.deepEqual(v2Again, v2);
  assert.equal("ext" in (v2Again.battles[0].ext ?? {}), false);

  // Merging an un-migrated top-level field does not erase existing ext keys or overwrite with undefined.
  const mixed = {
    ...v2,
    battles: [
      {
        ...v2.battles[0],
        extraProp: "added",
        lobby: undefined,
      } as unknown as ProfileV2["battles"][number],
      ...v2.battles.slice(1),
    ],
  };
  const merged = migrateProfileV1ToV2(mixed);
  assert.equal(merged.battles[0].ext?.lobby, demo.battles[0].lobby);
  assert.equal(merged.battles[0].ext?.extraProp, "added");

  // Preserve empty coops array vs absent coops semantics.
  const emptyCoops: Profile = { ...blank("空打工"), coops: [] };
  const emptyCoopsV2 = migrateProfileV1ToV2(emptyCoops);
  assert.deepEqual(emptyCoopsV2.collections?.coop, []);
  assert.deepEqual(projectProfileV2ToLegacy(emptyCoopsV2), emptyCoops);

  const noCoops = blank("无打工");
  const noCoopsV2 = migrateProfileV1ToV2(noCoops);
  assert.equal(noCoopsV2.collections, undefined);
  assert.equal("coops" in projectProfileV2ToLegacy(noCoopsV2), false);

  // Custom game profile roundtrip.
  const { game, profile } = sampleCustom();
  const customV2 = migrateProfileV1ToV2(profile);
  assert.equal(customV2.gameId, game.id);
  assert.deepEqual(customV2.game, game);
  assert.deepEqual(migrateProfileV1ToV2(customV2), customV2);
  assert.deepEqual(projectProfileV2ToLegacy(customV2), profile);
});

test("migrateVaultV1ToV2 builds games map and preserves vault metadata", () => {
  const demo = sampleDemo();
  const { game, profile } = sampleCustom();
  const vault: Vault = {
    profiles: [demo, profile],
    current: profile.id,
    lastProfiles: { splatoon3: demo.id, [game.id]: profile.id },
    plugins: { [game.id]: { active: "demo-plugin", saved: {} } },
    pluginState: { removedBuiltins: ["splatoon3"] },
    rev: 12,
    commit: "abc-123",
  };
  const v2 = migrateVaultV1ToV2(vault);
  assert.equal(v2.schemaVersion, 2);
  assert.deepEqual(v2.games, { [game.id]: game });
  assert.equal(v2.current, vault.current);
  assert.deepEqual(v2.lastProfiles, vault.lastProfiles);
  assert.deepEqual(v2.plugins, vault.plugins);
  assert.deepEqual(v2.pluginState, vault.pluginState);
  assert.equal(v2.rev, 12);
  assert.equal(v2.commit, "abc-123");
  assert.deepEqual(migrateVaultV1ToV2(v2), v2);
});

test("backupV2, validateBackupV2 and validateBackup handle v1/v2 roundtrips and preserve unknown plugin payloads", () => {
  const demo = sampleDemo();
  const v1Json = backup(demo);
  const v1Parsed = validateBackupV2(v1Json);
  assert.equal(v1Parsed.version, 1);
  assert.equal(v1Parsed.profile.gameId, "splatoon3");
  assert.deepEqual(projectProfileV2ToLegacy(v1Parsed.profile), demo);

  const demoV2Json = backupV2(demo);
  const demoV2Parsed = validateBackupV2(demoV2Json);
  assert.equal(demoV2Parsed.version, 2);
  assert.equal(demoV2Parsed.game, undefined);
  assert.deepEqual(projectProfileV2ToLegacy(demoV2Parsed.profile), demo);
  assert.deepEqual(validateBackup(demoV2Json), demo);

  const { game, profile } = sampleCustom();
  const customV2 = migrateProfileV1ToV2(profile);
  customV2.battles[0].ext = {
    deckCode: "DECK-99",
    rounds: [1, 2, 3],
    nested: { keeper: true },
  };
  customV2.collections = {
    customDeck: [
      { id: "d1", name: "快攻", cards: ["c1", "c2"], meta: { foil: true } },
    ],
  };
  const customV2NoEmbeddedGame: ProfileV2 = { ...customV2 };
  delete customV2NoEmbeddedGame.game;
  const customJson = backupV2(customV2NoEmbeddedGame, game);
  const customParsed = validateBackupV2(customJson);
  assert.equal(customParsed.version, 2);
  assert.deepEqual(customParsed.game, game);
  assert.deepEqual(customParsed.profile.battles[0].ext, customV2.battles[0].ext);
  assert.deepEqual(customParsed.profile.collections, customV2.collections);

  // validateBackup preserves unknown plugin collections and unknown ext across restore -> edit -> re-export -> restore.
  const legacyFromV2 = validateBackup(customJson);
  assert.deepEqual(legacyFromV2.game, game);
  assert.equal(legacyFromV2.battles[0].lobby, "");
  assert.deepEqual(legacyFromV2.battles[0].ext, customV2.battles[0].ext);
  assert.deepEqual(legacyFromV2.collections, customV2.collections);
  assert.equal("gameId" in legacyFromV2, false);
  const edited: Profile = {
    ...legacyFromV2,
    battles: [{ ...legacyFromV2.battles[0], notes: "edited note" }],
  };
  const reExported = backup(edited);
  assert.equal(JSON.parse(reExported).version, 2);
  const reRestored = validateBackup(reExported);
  assert.equal(reRestored.battles[0].notes, "edited note");
  assert.deepEqual(reRestored.battles[0].ext, customV2.battles[0].ext);
  assert.deepEqual(reRestored.collections, customV2.collections);

  // Reject custom-game v2 backup missing game metadata rather than falling back to splatoon3.
  const missingGameMeta = JSON.stringify({
    type: "ink-archive",
    version: 2,
    profile: customV2NoEmbeddedGame,
  });
  assert.throws(() => validateBackupV2(missingGameMeta), /备份结构/);
  assert.throws(() => validateBackup(missingGameMeta), /备份结构/);

  // Reject malformed known Splatoon fields nested inside battle.ext.
  const badExtPlayers = structuredClone(JSON.parse(backupV2(demo)));
  badExtPlayers.profile.battles[0].ext.players = "not-an-array";
  assert.throws(() => validateBackupV2(JSON.stringify(badExtPlayers)), /备份结构/);
  const badExtMedals = structuredClone(JSON.parse(backupV2(demo)));
  badExtMedals.profile.battles[0].ext.medals = [123];
  assert.throws(() => validateBackupV2(JSON.stringify(badExtMedals)), /备份结构/);
});

test("validateBackupV2 and validateBackup reject unsupported versions, corruption, prototype keys and broken refs", () => {
  const demo = sampleDemo();
  const goodV2 = JSON.parse(backupV2(demo));

  for (const version of [3, 99, "2", null]) {
    const raw = JSON.stringify({ ...goodV2, version });
    assert.throws(() => validateBackupV2(raw), /备份结构/);
    assert.throws(() => validateBackup(raw), /备份结构/);
  }
  assert.throws(() => validateBackupV2("{"), /备份结构/);
  assert.throws(() => validateBackup("{"), /备份结构/);
  assert.throws(
    () => validateBackupV2(JSON.stringify({ ...goodV2, extraTop: 1 })),
    /备份结构/,
  );

  // Prototype keys inside ext and collections must be rejected.
  const protoExt = backupV2(demo).replace(
    '"lobby":"bankara_open"',
    '"lobby":"bankara_open","__proto__":{"polluted":true}',
  );
  assert.throws(() => validateBackupV2(protoExt), /备份结构/);
  assert.throws(() => validateBackup(protoExt), /备份结构/);

  const protoCollection = backupV2(demo).replace(
    '"collections":{',
    '"collections":{"__proto__":[{"id":"bad"}],',
  );
  assert.throws(() => validateBackupV2(protoCollection), /备份结构/);

  const protoInCollectionItem = JSON.stringify({
    ...goodV2,
    profile: {
      ...goodV2.profile,
      collections: {
        customDeck: [JSON.parse('{"id":"x","__proto__":{"bad":1}}')],
      },
    },
  });
  assert.throws(() => validateBackupV2(protoInCollectionItem), /备份结构/);

  // Invalid gameId and mismatched game metadata must be rejected.
  for (const gameId of ["", "__proto__", "constructor", "bad/id", "a b"]) {
    const badGameId = JSON.stringify({
      ...goodV2,
      profile: { ...goodV2.profile, gameId },
    });
    assert.throws(() => validateBackupV2(badGameId), /备份结构/);
  }
  const { game, profile } = sampleCustom();
  const mismatch = JSON.stringify({
    ...JSON.parse(backupV2(profile, game)),
    game: { ...game, id: "other-game" },
  });
  assert.throws(() => validateBackupV2(mismatch), /备份结构/);

  // Broken references inside v2 backup must be rejected.
  const brokenLink = structuredClone(goodV2);
  brokenLink.profile.media[0].links[0].battleId = "missing";
  assert.throws(() => validateBackupV2(JSON.stringify(brokenLink)), /备份结构/);

  const dupBattle = structuredClone(goodV2);
  dupBattle.profile.battles.push(dupBattle.profile.battles[0]);
  assert.throws(() => validateBackupV2(JSON.stringify(dupBattle)), /备份结构/);

  const brokenBatch = structuredClone(goodV2);
  brokenBatch.profile.battles[0].batch = "missing";
  assert.throws(
    () => validateBackupV2(JSON.stringify(brokenBatch)),
    /备份结构/,
  );

  // Malformed v1 backup is rejected strictly by validateBackupV2.
  const badV1 = JSON.parse(backup(demo));
  badV1.profile.prefs = { start: "constructor" };
  assert.throws(() => validateBackupV2(JSON.stringify(badV1)), /备份结构/);
});

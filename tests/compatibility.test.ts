import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { appVersion } from "#matchstamp-version";
import packageInfo from "../package.json" with { type: "json" };
import historical from "./fixtures/vault-0.1.0.json" with { type: "json" };
import {
  assertPluginCompatibility,
  packPluginPackage,
  parseAnyPluginManifest,
  parseManifestV3,
  pluginStateVersion,
  samePluginCompatibility,
  unpackPluginPackage,
  vaultSchemaVersion,
  type GamePluginManifestV3,
  type PluginCompatibility,
} from "../sdk/v3";
import {
  createPlugin,
  checkAuthoredPlugin,
  distributionPlugins,
  readPlugin,
  examplePath,
} from "../scripts/plugin-catalog";
import { moduleSchemaFile, schemaV3 } from "../scripts/plugin-schema";
import { blank } from "../src/core";
import { checkHostCompatibility } from "../src/host/registry/compatibility";
import {
  loadUnpackedPlugin,
  toBundledSandboxPlugin,
} from "../src/host/registry/loader";
import {
  approvalSignature,
  previewPackageBytes,
} from "../src/host/registry/installers";
import { readState, saveState, selectPlugin } from "../src/plugins/settings";
import type { Vault } from "../src/storage";
import { openStoredVault } from "../src/host/vault/open";
import { upgradePluginProfiles, upgradeVault } from "../src/host/vault/upgrade";
import {
  builtinStartupError,
  getRegisteredPlugin,
  registerBuiltinPlugin,
  unregisterBuiltinPlugin,
} from "../src/host/registry/builtins";
import { validateBackup } from "../src/validation";

const legacy: GamePluginManifestV3 = {
  apiVersion: 3,
  id: "cards-kit",
  name: "牌局",
  version: "9.3.0",
  runtime: "module",
  entry: "index.js",
};
const range: PluginCompatibility = {
  minHost: "1.9.0",
  beforeHost: "2.0.0",
  vaultVersions: [2],
  stateVersion: 1,
};
const manifest = { ...legacy, compatibility: range };

test("preserve a frozen v0.1.0 record and its backup through migration and a second open", () => {
  const expected = structuredClone(historical);
  const { vault, copies } = openStoredVault(historical);
  assert.deepEqual(vault.profiles, expected.profiles);
  assert.equal(vault.current, expected.current);
  assert.equal(vault.schemaVersion, vaultSchemaVersion);
  assert.equal(vault.rev, expected.rev + 1);
  assert.deepEqual(
    validateBackup(copies.get(expected.current)!),
    expected.profiles[0],
  );
  assert.deepEqual(openStoredVault(vault), { vault, copies: new Map() });
});

test("explicit support covers stable host boundaries independently of plugin and vault versions", () => {
  assert.equal(appVersion, packageInfo.version);
  assert.equal(vaultSchemaVersion, 2);
  assert.doesNotThrow(() => assertPluginCompatibility(manifest, "1.9.0"));
  assert.doesNotThrow(() =>
    assertPluginCompatibility(manifest, "1.10.0+build"),
  );
  assert.throws(
    () => assertPluginCompatibility(manifest, "1.9.0-rc.1"),
    /先更新软件/,
  );
  assert.throws(
    () => assertPluginCompatibility(manifest, "1.8.99"),
    /先更新软件/,
  );
  assert.throws(
    () => assertPluginCompatibility(manifest, "2.0.0"),
    /安装兼容的插件/,
  );
  assert.throws(
    () => assertPluginCompatibility(manifest, "1.10.0", 3),
    /档案格式 v3/,
  );
  assert.throws(() => assertPluginCompatibility(manifest, "bad"));
  const broad = {
    ...manifest,
    compatibility: { ...range, vaultVersions: [2, 3] },
  };
  assert.doesNotThrow(() => assertPluginCompatibility(broad, "1.10.0", 3));
  assert.ok(
    samePluginCompatibility(broad, {
      ...broad,
      compatibility: { ...range, vaultVersions: [3, 2] },
    }),
  );
  assert.equal(samePluginCompatibility(broad, legacy), false);
  assert.equal(samePluginCompatibility(manifest, broad), false);
});

test("an upgrade hook can only replace validated copies of the same game's profiles", () => {
  const game = { id: legacy.id, name: "牌局", style: "tactics" as const };
  const one = { ...blank("旧名"), game };
  const two = {
    ...blank("保留"),
    game,
    collections: { goals: [{ id: "kept" }] },
  };
  const other = blank("其他游戏");
  const vault: Vault = {
    profiles: [one, two, other],
    current: one.id,
    rev: 2,
    schemaVersion: 2,
  };
  const before = structuredClone(vault);
  for (const invalid of [
    { media: null },
    { game: undefined },
    { id: "bad" },
    { collections: {} },
    { collections: { goals: [{ id: "kept" }, { id: "kept" }] } },
  ]) {
    assert.throws(
      () =>
        upgradePluginProfiles(vault, {
          manifest: legacy,
          data: {
            upgradeLegacyProfile(p) {
              const row = p as typeof one;
              Object.assign(
                row,
                row.id === two.id ? invalid : { name: "意外改名" },
              );
              return p;
            },
          },
        }),
      /原档案已保留/,
    );
    assert.deepEqual(vault, before);
  }
  const normalized = upgradePluginProfiles(vault, {
    manifest: legacy,
    data: {
      normalizeLegacyProfile(p) {
        const row = p as typeof one;
        if (row.name === "旧名") row.name = "新名";
      },
    },
  });
  assert.equal(normalized.profiles[0].name, "新名");
  assert.equal(normalized.profiles[1], two);
  assert.equal(normalized.profiles[2], other);
  assert.deepEqual(vault, before);
});

test("legacy v1/v2 sandbox manifests and original v3 modules retain their actual format limits", () => {
  const sample = readPlugin(examplePath);
  const v1 = {
    apiVersion: 1,
    name: sample.name,
    id: sample.id,
    settings: sample.settings,
  };
  const { compatibility: _, ...v2 } = sample;
  for (const input of [v1, v2, legacy]) {
    const parsed = parseAnyPluginManifest(input);
    assert.doesNotThrow(() => checkHostCompatibility(parsed));
    assert.throws(() => checkAuthoredPlugin(parsed), /必须声明兼容范围/);
    assert.equal(pluginStateVersion(parsed), 1);
    assert.throws(
      () => assertPluginCompatibility(parsed, appVersion, 3),
      /档案格式/,
    );
  }
  assert.throws(
    () => parseAnyPluginManifest({ ...legacy, apiVersion: 4 }),
    /apiVersion/,
  );
  assert.throws(
    () =>
      parseAnyPluginManifest({
        ...sample,
        compatibility: { ...range, minHost: "2" },
      }),
    /compatibility.minHost/,
  );
});

test("a broken preinstalled adapter cannot stop startup or mark the plugin as removed", (t) => {
  const plugin = {
    manifest: legacy,
    data: {
      upgradeLegacyProfile() {
        throw new Error("unreadable legacy field");
      },
    },
  };
  registerBuiltinPlugin(plugin);
  t.after(() => unregisterBuiltinPlugin(legacy.id));
  const first = {
    ...blank("旧档案"),
    game: { id: legacy.id, name: "牌局", style: "tactics" as const },
  };
  const original: Vault = {
    current: first.id,
    profiles: [first, blank("其他档案")],
    rev: 5,
    schemaVersion: 2,
  };
  assert.equal(upgradeVault(original), original);
  assert.equal(getRegisteredPlugin(legacy.id), undefined);
  assert.equal(builtinStartupError(plugin), "unreadable legacy field");
  assert.equal(original.pluginState, undefined);
});

test("reject ambiguous versions and misspelled constraints before packing", () => {
  assert.deepEqual(parseManifestV3(manifest), manifest);
  for (const compatibility of [
    null,
    1,
    {},
    [],
    { minHost: "1.0.0" },
    { vaultVersions: [2] },
    { ...range, host: "2" },
    { ...range, minHost: "01.0.0" },
    { ...range, minHost: "1.0" },
    { ...range, minHost: "1.1.0-alpha" },
    { ...range, beforeHost: "1.9.0" },
    { ...range, beforeHost: "1.1.0" },
    ...[null, [], [1, 1], ["2"], [0], [2.3], [Number.MAX_SAFE_INTEGER + 1]].map(
      (vaultVersions) => ({ ...range, vaultVersions }),
    ),
    ...[null, "1", -1, 0, 3.5, Infinity].map((stateVersion) => ({
      ...range,
      stateVersion,
    })),
  ])
    assert.throws(
      () => parseManifestV3({ ...legacy, compatibility }),
      /compatibility/,
    );
});

test("an incompatible package cannot be previewed or staged for import", async () => {
  const incompatible = {
    ...legacy,
    compatibility: { minHost: "1000000.0.0", vaultVersions: [2] },
  };
  const packed = await packPluginPackage(incompatible, {
    "index.js": new TextEncoder().encode("throw Error('unreachable')"),
  });
  const pkg = await unpackPluginPackage(packed.bytes);
  await assert.rejects(
    previewPackageBytes(packed.bytes, "upload"),
    /请先更新软件/,
  );
  await assert.rejects(
    loadUnpackedPlugin(pkg, { localServer: true }),
    /请先更新软件/,
  );
  await assert.rejects(
    loadUnpackedPlugin(pkg, { localServer: false }),
    /请先更新软件/,
  );
  const signature = {
    id: legacy.id,
    runtime: legacy.runtime,
    permissions: [],
    networkDomains: [],
  };
  assert.notEqual(
    approvalSignature(signature),
    approvalSignature({ ...signature, compatibility: range }),
  );
});

test("settings are shared only across compatible state formats, even after reinstallation", async () => {
  const profile = {
    ...blank("主档案"),
    game: { id: "cards", name: "牌局", style: "tactics" as const },
  };
  const vault: Vault = {
    profiles: [profile],
    current: profile.id,
    rev: 0,
    schemaVersion: 2,
  };
  const v3: GamePluginManifestV3 = {
    ...legacy,
    runtime: "sandbox",
    entry: "index.html",
    permissions: ["state:write"],
    compatibility: { minHost: "0.0.0", vaultVersions: [2], stateVersion: 2 },
  };
  const packed = await packPluginPackage(v3, {
    "index.html": new TextEncoder().encode("<p>Test</p>"),
  });
  const sandbox = toBundledSandboxPlugin(
    await unpackPluginPackage(packed.bytes),
  );
  assert.equal(sandbox.compatibility?.stateVersion, 2);
  selectPlugin(vault, profile, sandbox);
  saveState(vault, profile, sandbox, '{"stage":3}');
  const before = structuredClone(vault);
  assert.deepEqual(readState(vault, profile, sandbox), { stage: 3 });
  checkHostCompatibility(v3, vault);
  const old = { ...sandbox, compatibility: undefined };
  assert.equal(readState(vault, profile, old), null);
  saveState(vault, profile, old, "null");
  assert.throws(() => checkHostCompatibility(legacy, vault), /原数据已保留/);
  assert.deepEqual(vault, before);
  delete vault.plugins!.cards.saved[legacy.id].stateVersion;
  assert.throws(() => checkHostCompatibility(v3, vault), /已有设置为 v1/);
  assert.deepEqual(readState(vault, profile, old), { stage: 3 });
  saveState(vault, profile, old, '{"stage":4}');
  assert.equal(vault.plugins!.cards.saved[legacy.id].stateVersion, 1);
  const future = { ...vault, schemaVersion: 99 } as unknown as Vault;
  assert.throws(
    () =>
      checkHostCompatibility(
        {
          ...v3,
          compatibility: {
            minHost: "0.0.0",
            vaultVersions: [99],
          },
        },
        future,
      ),
    /升级档案/,
  );
});

test("check the shipped manifest, schema, v3 scaffold and every distribution target", async (t) => {
  assert.deepEqual(
    JSON.parse(readFileSync(moduleSchemaFile, "utf8")),
    schemaV3,
  );
  for (const { manifest } of distributionPlugins()) {
    assert.ok(manifest.compatibility);
    checkHostCompatibility(manifest);
  }
  const root = mkdtempSync(join(tmpdir(), "matchstamp-compat-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const v2 = readPlugin(createPlugin(root, "club", "周赛"));
  checkAuthoredPlugin(v2);
  assert.equal(v2.apiVersion, 2);
  assert.equal(v2.compatibility?.minHost, appVersion.split(/[+-]/)[0]);
  const filesV2 = Object.fromEntries(
    v2.tabs!.map(({ entry }) => [
      entry,
      readFileSync(join(root, v2.id, entry)),
    ]),
  );
  const packedV2 = await packPluginPackage(v2, filesV2);
  const previewV2 = await previewPackageBytes(packedV2.bytes, "upload");
  const adapted = await loadUnpackedPlugin(previewV2, { localServer: false });
  assert.deepEqual(adapted.module.manifest.compatibility, v2.compatibility);
  assert.deepEqual(adapted.sandbox!.compatibility, v2.compatibility);
  const unsupportedV2 = {
    ...v2,
    compatibility: { minHost: "0.0.0", vaultVersions: [99] },
  };
  const invalidV2 = await packPluginPackage(unsupportedV2, filesV2);
  assert.throws(() => checkAuthoredPlugin(unsupportedV2), /档案格式/);
  await assert.rejects(
    previewPackageBytes(invalidV2.bytes, "upload"),
    /档案格式/,
  );
  const path = createPlugin(root, "sandbox-kit", "新记事本", 3);
  const sample = parseManifestV3(JSON.parse(readFileSync(path, "utf8")));
  assert.equal(sample.$schema, "../../" + moduleSchemaFile);
  checkHostCompatibility(sample);
  assert.equal(sample.runtime, "sandbox");
  assert.equal(sample.compatibility?.stateVersion, 1);
  const files = Object.fromEntries(
    sample.tabs!.map(({ entry }) => [
      entry!,
      readFileSync(join(root, sample.id, entry!)),
    ]),
  );
  const packed = await packPluginPackage(sample, files);
  const preview = await previewPackageBytes(packed.bytes, "upload");
  assert.deepEqual(preview.manifest, sample);
  const dir = join(root, legacy.id);
  mkdirSync(dir);
  const setManifest = (compatibility?: PluginCompatibility) =>
    writeFileSync(
      join(dir, "plugin.json"),
      JSON.stringify({ ...legacy, builtin: true, compatibility }),
    );
  const release = () => distributionPlugins([legacy.id], root);
  setManifest();
  assert.throws(release, /必须声明兼容范围/);
  setManifest({ minHost: "0.0.0", vaultVersions: [90] });
  assert.throws(release, /档案格式/);
  setManifest({ minHost: "0.0.0", vaultVersions: [2] });
  assert.equal(release().length, 1);
});

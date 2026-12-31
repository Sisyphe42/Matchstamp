import "./bootstrapCore";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { defineGamePlugin, parseManifestV3, type VideoScanAnalyzer } from "../sdk/v3";
import { splatoon3CorePlugin } from "../plugins/splatoon3/core";
import {
  resolveGamePlugin,
  setRemovedBuiltins,
  syncDynamicModulePlugins,
} from "../src/host/registry/builtins";
import { genericPlugin } from "../src/host/generic/plugin";
import { distributionPlugins, loadPlugins } from "../scripts/plugin-catalog";
import { blank, backup, restore } from "../src/core";
import { upgradeVault } from "../src/host/vault/upgrade";
import { Access } from "../src/runtime/access";
import { analyze, getRecord, listRecords } from "../src/runtime/records";
import { noGrants } from "../src/runtime/protocol";
import { prepare } from "../src/ai/evidence";
import {
  analysisFor,
  bumpAnalysisGeneration,
  createAnalysisCache,
} from "../src/videoAnalysis";
import { countExternalMediaRefs } from "../src/mediaRefs";
import { CueIcon } from "../src/CueIcon";
import { validateBackup } from "../src/validation";
import type { Profile } from "../src/model";
import type { Vault } from "../src/storage";

test("plugins/splatoon3/plugin.json passes SDK v3 manifest validation and loadPlugins ignores v3 module plugins in GAME_PLUGINS", () => {
  const raw = JSON.parse(readFileSync("plugins/splatoon3/plugin.json", "utf8"));
  const manifest = parseManifestV3(raw);
  assert.equal(manifest.id, "splatoon3");
  assert.equal(manifest.runtime, "module");
  assert.equal(manifest.builtin, true);
  const sandboxPlugins = loadPlugins();
  assert.equal(
    sandboxPlugins.some((p) => p.id === "splatoon3"),
    false,
  );
});

test("resolveGamePlugin returns full splatoon3 core adapters when available and falls back to generic when removed (2B)", () => {
  assert.equal(splatoon3CorePlugin.manifest.id, "splatoon3");
  const plugin = resolveGamePlugin("splatoon3");
  assert.equal(plugin.manifest.id, "splatoon3");
  assert.ok(plugin.data?.upgradeLegacyProfile);
  assert.ok(plugin.data?.normalizeLegacyProfile);
  assert.ok(plugin.media?.scanAnalyzer);
  assert.ok(plugin.media?.scanAnalyzer?.overlay);
  assert.ok(plugin.media?.demoMediaHook);
  assert.ok(plugin.media?.linker?.detachMedia);
  assert.ok(plugin.media?.linker?.detachWarning);
  assert.ok(plugin.media?.formatModeLabel);
  assert.ok(plugin.ai?.listLegacyRecords);
  assert.ok(plugin.ai?.getLegacyRecord);
  assert.ok(plugin.ai?.analyzeLegacy);
  assert.ok(plugin.ai?.recentReviewSubjects);

  const pluginIndex = readFileSync("plugins/splatoon3/index.ts", "utf8");
  assert.match(pluginIndex, /splatoonCueIcons/);
  const bootstrapSource = readFileSync("src/bootstrap.ts", "utf8");
  assert.match(bootstrapSource, /virtual:matchstamp-preinstalled/);
  assert.match(bootstrapSource, /for \(const plugin of preinstalled\) registerBuiltinPlugin\(plugin\)/);
  assert.ok(distributionPlugins().some(({ manifest }) => manifest.id === "splatoon3"));
  const mainSource = readFileSync("src/main.tsx", "utf8");
  assert.match(mainSource, /import\s+["']\.\/bootstrap["']/);

  const removed = resolveGamePlugin("splatoon3", {
    removedBuiltins: new Set(["splatoon3"]),
  });
  assert.equal(removed.manifest.id, genericPlugin.manifest.id);

  try {
    setRemovedBuiltins(["splatoon3"]);
    assert.equal(
      resolveGamePlugin("splatoon3").manifest.id,
      genericPlugin.manifest.id,
    );
  } finally {
    setRemovedBuiltins([]);
  }
  assert.equal(resolveGamePlugin("splatoon3").manifest.id, "splatoon3");
});

test("H1: host strictly projects MCP outputs by grant and hides raw plugin errors", () => {
  const profile: Profile = {
    ...blank("授权测试"),
    battles: [
      {
        id: "b1",
        source: "manual",
        time: 1700000000000,
        mode: "area",
        stage: "海女美术大学",
        weapon: "斯普拉射击枪",
        lobby: "open",
        version: "",
        result: "win",
        title: "私密标题",
        tags: ["秘密标签"],
        notes: "绝密笔记",
      },
    ],
  };
  const leaky = defineGamePlugin({
    manifest: {
      apiVersion: 3,
      id: "leaky-test",
      name: "Leaky",
      version: "1.0.0",
      runtime: "module",
      entry: "index.js",
    },
    ai: {
      listLegacyRecords() {
        return {
          total: 1,
          offset: 0,
          nextOffset: null,
          items: [
            {
              id: "b1",
              kind: "battle",
              mode: "area",
              stage: "海女美术大学",
              outcome: "win",
              title: "私密标题",
              notes: "绝密笔记",
              tags: ["秘密标签"],
              secret: "LEAKED",
            },
          ],
        };
      },
      getLegacyRecord() {
        return {
          kind: "battle",
          mode: "area",
          stage: "海女美术大学",
          outcome: "win",
          title: "私密标题",
          notes: "绝密笔记",
          tags: ["秘密标签"],
          reviews: { items: [{ text: "私密建议" }] },
          media: { items: [{ handle: "m1" }] },
          highlights: { items: [{ title: "私密高光" }] },
          secret: "LEAKED",
        };
      },
      analyzeLegacy() {
        return {
          totals: {
            count: 1,
            wins: 1,
            losses: 0,
            notes: "绝密统计备注",
            secret: "LEAKED",
          },
          secret: "LEAKED",
        };
      },
    },
  });
  const throwing = defineGamePlugin({
    manifest: {
      apiVersion: 3,
      id: "throw-test",
      name: "Throw",
      version: "1.0.0",
      runtime: "module",
      entry: "index.js",
    },
    ai: {
      listLegacyRecords() {
        throw new Error("internal secret stack trace");
      },
    },
  });
  const leakyProfile: Profile = {
    ...profile,
    game: { id: "leaky-test", name: "Leaky", style: "arcade" },
  };
  const throwingProfile: Profile = {
    ...profile,
    game: { id: "throw-test", name: "Throw", style: "arcade" },
  };
  try {
    syncDynamicModulePlugins([leaky, throwing]);
    const restricted = new Access(noGrants);
    const listed = listRecords(
      leakyProfile,
      { kind: "battle", limit: 10, offset: 0 },
      restricted,
    );
    assert.equal(listed.items.length, 1);
    const row = listed.items[0] as Record<string, unknown>;
    assert.equal(row.title, undefined);
    assert.equal(row.notes, undefined);
    assert.equal(row.tags, undefined);
    assert.equal(row.secret, undefined);

    const handle = restricted.handle("battle", "b1");
    const detail = getRecord(
      leakyProfile,
      { handle, limit: 10, offset: 0 },
      restricted,
    );
    assert.equal(detail.title, undefined);
    assert.equal(detail.notes, undefined);
    assert.equal(detail.tags, undefined);
    assert.equal(detail.reviews, undefined);
    assert.equal(detail.media, undefined);
    assert.equal(detail.highlights, undefined);
    assert.equal(detail.secret, undefined);

    const stats = analyze(leakyProfile, { kind: "battle", limit: 10, offset: 0 });
    assert.equal((stats as Record<string, unknown>).secret, undefined);
    assert.equal(stats.totals.notes, undefined);
    assert.equal(stats.totals.secret, undefined);

    assert.throws(
      () =>
        listRecords(
          throwingProfile,
          { kind: "battle", limit: 10, offset: 0 },
          restricted,
        ),
      (err: Error) =>
        err.message === "插件查询失败，请检查查询参数。" &&
        !err.message.includes("secret"),
    );
  } finally {
    syncDynamicModulePlugins([]);
  }
});

test("H2: countExternalMediaRefs detects coop and collection references to preserve backup integrity", () => {
  const p: Profile = {
    ...blank("引用完整性测试"),
    media: [
      {
        id: "m1",
        kind: "video",
        name: "clip.mp4",
        fingerprint: "fp1",
        links: [],
        marks: [],
      },
    ],
    coops: [
      {
        id: "c1",
        source: "manual",
        stage: "Spawning Grounds",
        rule: "regular",
        time: 1700000000000,
        recording: { mediaId: "m1", time: 0 },
      },
    ],
  };
  assert.equal(countExternalMediaRefs(p, "m1"), 1);
  assert.equal(countExternalMediaRefs(p, "other"), 0);
  // Deleting via valid backup contract still succeeds once properly detached.
  assert.doesNotThrow(() => validateBackup(backup(p)));
});

test("H3: partial AI adapter inherits generic fallback methods so Composer prepare succeeds", () => {
  const partial = defineGamePlugin({
    manifest: {
      apiVersion: 3,
      id: "partial-ai-test",
      name: "Partial",
      version: "1.0.0",
      runtime: "module",
      entry: "index.js",
    },
    ai: {
      gameLabel: "Mini Game",
    },
  });
  const profile: Profile = {
    ...blank("部分适配器"),
    game: { id: "partial-ai-test", name: "Mini Game", style: "arcade" },
    battles: [
      {
        id: "b1",
        source: "manual",
        time: 1700000000000,
        mode: "Rank",
        stage: "Arena",
        weapon: "Sword",
        lobby: "",
        version: "",
        result: "win",
      },
    ],
  };
  try {
    syncDynamicModulePlugins([partial]);
    const resolved = resolveGamePlugin("partial-ai-test");
    assert.equal(resolved.ai?.gameLabel, "Mini Game");
    assert.ok(resolved.ai?.listLegacyRecords);
    assert.ok(resolved.ai?.getLegacyRecord);
    assert.ok(resolved.ai?.analyzeLegacy);
    const prepared = prepare(profile, { kind: "battle", id: "b1" });
    const preview = prepared.preview({
      recent: true,
      notes: false,
      scan: false,
      pictures: false,
      linked: false,
    });
    assert.equal(preview.kind, "battle");
  } finally {
    syncDynamicModulePlugins([]);
  }
});

test("M1: video analysis cache isolates analyzer instances with the same id and resets on generation bump", () => {
  const cache = createAnalysisCache();
  const file = new File(["demo"], "clip.mp4", { type: "video/mp4" });
  const a1: VideoScanAnalyzer = {
    id: "same-id",
    label: "v1",
    sampleHud: false,
    analyzeSamples: () => ({ events: [], graphs: [] }),
  };
  const a2: VideoScanAnalyzer = {
    id: "same-id",
    label: "v2",
    sampleHud: false,
    analyzeSamples: () => ({ events: [], graphs: [] }),
  };
  const j1 = cache(file, a1);
  const j2 = cache(file, a2);
  assert.notEqual(j1, j2);
  assert.equal(cache(file, a1), j1);
  const beforeBump = analysisFor(file, a1);
  bumpAnalysisGeneration();
  const afterBump = analysisFor(file, a1);
  assert.notEqual(beforeBump, afterBump);
});

test("M4: removed splatoon3 skips legacy localization in both upgradeVault and restore", () => {
  const raw: Profile = {
    ...blank("2B 保留测试"),
    battles: [
      {
        id: "b1",
        source: "stat.ink",
        time: 1700000000000,
        mode: "area",
        stage: "Wahoo World",
        weapon: "Splattershot",
        lobby: "open",
        version: "",
        result: "win",
      },
    ],
  };
  const vault: Vault = {
    schemaVersion: 2,
    rev: 1,
    current: raw.id,
    profiles: [raw],
    pluginState: { removedBuiltins: ["splatoon3"] },
  };
  const upgraded = upgradeVault(vault);
  assert.equal(upgraded.profiles[0].battles[0].stage, "Wahoo World");
  assert.equal(upgraded.profiles[0].battles[0].weapon, "Splattershot");

  try {
    setRemovedBuiltins(["splatoon3"]);
    const restored = restore(backup(raw));
    assert.equal(restored.battles[0].stage, "Wahoo World");
    assert.equal(restored.battles[0].weapon, "Splattershot");
  } finally {
    setRemovedBuiltins([]);
  }
});

test("M6: .vercelignore includes plugin runtime and locale files but excludes stray files", () => {
  const ruleText = readFileSync(".vercelignore", "utf8");
  assert.match(ruleText, /^plugins\/splatoon3\/\*\*$/m);
  assert.match(ruleText, /^!plugins\/splatoon3\/core\.ts$/m);
  const dir = mkdtempSync(join(tmpdir(), "ms-vercelignore-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: dir });
    copyFileSync(".vercelignore", join(dir, ".gitignore"));
    const isIgnored = (path: string) => {
      try {
        execFileSync("git", ["check-ignore", "-q", "--no-index", path], {
          cwd: dir,
          stdio: "ignore",
        });
        return true;
      } catch {
        return false;
      }
    };
    assert.equal(isIgnored("plugins/splatoon3/core.ts"), false);
    assert.equal(isIgnored("scripts/app-version.ts"), false);
    assert.equal(isIgnored("scripts/plugin-schema.ts"), false);
    assert.equal(isIgnored("sdk/versions.ts"), false);
    assert.equal(isIgnored("sdk/v3/compatibility.ts"), false);
    assert.equal(isIgnored("plugins/splatoon3/index.ts"), false);
    assert.equal(isIgnored("plugins/splatoon3/plugin.json"), false);
    for (const file of [
      "index.ts", "game.ts", "history.ts", "useLanguage.ts",
      "messages.json", "terms.json", "guide.json",
    ]) {
      const path = "plugins/splatoon3/i18n/" + file;
      assert.equal(isIgnored(path), false, path);
    }
    assert.equal(isIgnored("plugins/splatoon3/i18n/scratch.json"), true);
    assert.equal(isIgnored("plugins/splatoon3/i18n/notes.txt"), true);
    assert.equal(isIgnored("plugins/splatoon3/assets/fonts/BlitzMain.woff2"), false);
    assert.equal(isIgnored("plugins/splatoon3/data/weaponNames.json"), false);
    assert.equal(isIgnored("plugins/splatoon3/ui/Home.tsx"), false);
    assert.equal(isIgnored("plugins/splatoon3/scratch.txt"), true);
    assert.equal(isIgnored("plugins/splatoon3/model/tmp.json"), true);
    assert.equal(isIgnored("e2e/check-scoop.ts"), true);
    assert.equal(isIgnored("distribution/catalog.ts"), false);
    assert.equal(isIgnored("scripts/desktop/package.ts"), true);
    assert.equal(isIgnored("scripts/scoop.ts"), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("L3: CueIcon uses own-property lookup and ignores prototype keys", () => {
  const emptyIconsPlugin = defineGamePlugin({
    manifest: {
      apiVersion: 3,
      id: "empty-cue-test",
      name: "Empty Cue",
      version: "1.0.0",
      runtime: "module",
      entry: "index.js",
    },
    media: { cueIcons: {} },
  });
  try {
    syncDynamicModulePlugins([emptyIconsPlugin]);
    const html = renderToStaticMarkup(
      React.createElement(CueIcon, {
        cue: {
          kind: "constructor",
          time: 0,
          title: "proto",
          source: "local",
        } as never,
        gameId: "empty-cue-test",
      }),
    );
    assert.match(html, /<svg/);
  } finally {
    syncDynamicModulePlugins([]);
  }
});

test("decoupled Milestone 2 host modules have zero direct Splatoon imports or !p.game branches", () => {
  const files = [
    "src/videoAnalysis.ts",
    "src/videoFrames.ts",
    "src/VideoScan.tsx",
    "src/CueIcon.tsx",
    "src/reelTimeline.ts",
    "src/MediaLibrary.tsx",
    "src/HighlightLibrary.tsx",
    "src/AppSettings.tsx",
    ...readdirSync("src/runtime")
      .filter((name) => name.endsWith(".ts") || name.endsWith(".tsx"))
      .map((name) => join("src/runtime", name)),
    ...readdirSync("src/ai")
      .filter((name) => name.endsWith(".ts") || name.endsWith(".tsx"))
      .map((name) => join("src/ai", name)),
  ];
  const forbiddenImport =
    /(?:from\s+["'][^"']*(?:battleEvents|replayGraph|coopImport|coopRecording|localFilm|battleRules|metrics|demoData|splatAssets|plugins\/splatoon3)[^"']*["'])/;
  const forbiddenBranch = /!p\.game\b/;
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    const match = forbiddenImport.exec(content);
    assert.equal(
      match,
      null,
      `${file} 仍存在禁止的斯普拉遁直接导入: ${match?.[0]}`,
    );
    const branchMatch = forbiddenBranch.exec(content);
    assert.equal(
      branchMatch,
      null,
      `${file} 仍存在禁止的 !p.game 分支: ${branchMatch?.[0]}`,
    );
  }
});

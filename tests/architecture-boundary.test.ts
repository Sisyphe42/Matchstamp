import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { parseManifestV3 } from "../sdk/v3/manifest";
import { distributionPlugins } from "../scripts/plugin-catalog";

function walkCodeFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkCodeFiles(full));
      continue;
    }
    if (!/\.(?:ts|tsx|js|jsx|mjs|css)$/.test(entry.name)) continue;
    if (/\.test\.(?:ts|tsx|js|mjs)$/.test(entry.name)) continue;
    results.push(full.replaceAll("\\", "/"));
  }
  return results;
}

function countFiles(dir: string): number {
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) count += countFiles(full);
    else if (entry.isFile()) count++;
  }
  return count;
}

// Explicit minimal allowlist for legacy compatibility, remote proxy config, and shared CSS tokens.
const domainLiteralAllowlist = new Set([
  "src/bootstrapCore.ts",
  "src/communityHost.ts",
  "src/webCredentials.ts",
  "src/ReviewList.tsx",
  "src/ai/Composer.tsx",
  "src/app.css",
  "src/workspace.css",
  "src/games.ts",
  "src/host/generic/plugin.ts",
  "src/host/vault/migrate.ts",
  "src/host/registry/builtins.ts",
  "src/host/registry/PluginManager.tsx",
  "src/runtime/protocol.ts",
  "src/runtime/records.ts",
  "src/runtime/session.ts",
  "src/runtime/write.ts",
  "src/plugins/api.ts",
  "src/plugins/settings.ts",
]);

const coopsLegacyAllowlist = new Set([
  "src/host/vault/migrate.ts",
  "src/mediaRefs.ts",
  "src/model.ts",
  "src/games.ts",
  "src/reviews.ts",
  "src/ReviewList.tsx",
  "src/runtime/records.ts",
  "src/runtime/write.ts",
]);

const allHostFiles = [...walkCodeFiles("src"), ...walkCodeFiles("sdk")];

test("only the Node test bootstrap imports the game directly in the host", () => {
  const allowed = new Set(["src/bootstrapCore.ts"]);
  const importRe = /plugins\/splatoon3/;
  for (const file of [...allHostFiles, ...walkCodeFiles("server"), ...walkCodeFiles("mcp"), "vite.config.ts"]) {
    if (allowed.has(file)) continue;
    const text = readFileSync(file, "utf8");
    assert.equal(
      importRe.test(text),
      false,
      `${file} 不得直接引用 plugins/splatoon3`,
    );
  }
});

test("src and sdk outside explicit compatibility allowlist contain zero splatoon3 domain literals", () => {
  const forbidden = [
    "BlitzMain",
    "DFP_GBZY7",
    "stat.ink",
    "splashcat",
    "sendou.ink",
    "splatoon3.ink",
    "斯普拉遁",
  ];
  for (const file of allHostFiles) {
    if (domainLiteralAllowlist.has(file)) continue;
    const text = readFileSync(file, "utf8");
    for (const token of forbidden) {
      assert.equal(
        text.includes(token),
        false,
        `${file} 仍残留游戏专属字样: ${token}`,
      );
    }
  }
});

test("src and sdk outside explicit data compatibility allowlist do not access .coops directly", () => {
  const coopRe = /\.coops\b/;
  for (const file of allHostFiles) {
    if (coopsLegacyAllowlist.has(file)) continue;
    const text = readFileSync(file, "utf8");
    assert.equal(
      coopRe.test(text),
      false,
      `${file} 不得直接读取 .coops 字段`,
    );
  }
});

test("builtins registry has no static splatoon3 reference", () => {
  const text = readFileSync("src/host/registry/builtins.ts", "utf8");
  assert.equal(/splatoon3/i.test(text), false);
});

test("distribution plugins must be explicitly selected by a unique, safe id", () => {
  assert.deepEqual(distributionPlugins([]), []);
  assert.throws(() => distributionPlugins([".."]), /标识/);
  assert.throws(() => distributionPlugins(["example", "example"]), /重复/);
  const [{ manifest }] = distributionPlugins(["splatoon3"]);
  assert.equal(manifest.runtime, "module");
  assert.equal(manifest.builtin, true);
});

test("plugins/splatoon3/plugin.json assets match files on disk", () => {
  const pluginDir = "plugins/splatoon3";
  const manifest = parseManifestV3(
    JSON.parse(readFileSync(join(pluginDir, "plugin.json"), "utf8")),
  );
  for (const font of manifest.assets?.fonts ?? []) {
    const full = join(pluginDir, font.src);
    assert.equal(existsSync(full) && statSync(full).isFile(), true, `缺少字体: ${full}`);
  }
  for (const imageGroup of manifest.assets?.images ?? []) {
    const full = join(pluginDir, imageGroup.dir);
    assert.equal(existsSync(full) && statSync(full).isDirectory(), true, `缺少图库目录: ${full}`);
    assert.equal(
      countFiles(full),
      imageGroup.count,
      `${relative(process.cwd(), full)} 文件数量与清单不一致`,
    );
  }
  for (const license of manifest.assets?.licenses ?? []) {
    const full = join(pluginDir, license.file);
    assert.equal(existsSync(full) && statSync(full).isFile(), true, `缺少版权文件: ${full}`);
  }
});

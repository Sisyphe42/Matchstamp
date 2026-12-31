import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { deflate, gzip, inflate } from "pako";
import { parseGamePlugin } from "../src/plugins/api";
import {
  base64Decode,
  base64Encode,
  defineGamePlugin,
  formatSha256Sums,
  isSafeRelPath,
  PACKAGE_FORMAT_VERSION,
  PACKAGE_MAGIC,
  packPluginPackage,
  parseAnyPluginManifest,
  parseManifestV3,
  sha256Hex,
  unpackPluginPackage,
  type GamePluginManifestV3,
} from "../sdk/v3/index";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const httpsUrl = (rest: string) => ["https:", rest].join("//");
const httpUrl = (rest: string) => ["http:", rest].join("//");

function sampleV3ModuleManifest(
  overrides: Partial<GamePluginManifestV3> = {},
): GamePluginManifestV3 {
  return {
    apiVersion: 3,
    id: "splatoon3",
    name: "斯普拉遁 3",
    version: "1.2.3-beta.1+build.4",
    runtime: "module",
    builtin: true,
    entry: "dist/plugin.mjs",
    permissions: [
      "records:read",
      "records:write",
      "collections",
      "video:scan",
      "network",
      "credentials",
      "state:write",
    ],
    network: {
      direct: [httpsUrl("stat.ink/api/v3"), httpsUrl("api.example.com")],
      proxy: [
        {
          id: "uploads-list",
          method: "GET",
          path: "/api/stat-uploads",
          upstream: httpsUrl("stat.ink/api/v3/battle"),
          description: "只读核对上传编号",
        },
      ],
      credentials: [
        {
          id: "stat-ink",
          label: "stat.ink",
          origin: httpsUrl("stat.ink"),
          kind: "api-key",
        },
      ],
    },
    assets: {
      fonts: [
        {
          family: "DemoFont",
          src: "assets/demo.woff2",
          weight: "400",
          style: "normal",
        },
      ],
      licenses: [
        {
          name: "Demo License",
          file: "licenses/demo.txt",
          spdx: "MIT",
        },
      ],
    },
    tabs: [
      {
        id: "rotations",
        label: "日程",
        icon: "calendar",
        hint: "查看赛程",
        route: "rotations",
        showOnHome: true,
      },
    ],
    settings: [
      {
        scope: "game",
        field: "mode",
        label: "模式",
        hint: "默认模式",
        options: ["区域", "塔楼"],
      },
    ],
    preferences: [
      {
        key: "show-badges",
        scope: "profile",
        type: "toggle",
        label: "显示徽章",
        hint: "在卡片显示徽章",
        default: true,
      },
    ],
    guide: {
      title: "入门",
      summary: "快速上手",
      steps: [
        {
          id: "open-tab",
          chapter: "基础",
          title: "打开日程",
          text: "点击侧栏日程",
          target: "tab.rotations",
        },
        {
          id: "done",
          chapter: "基础",
          title: "完成",
          text: "结束引导",
          target: "finish",
        },
      ],
    },
    ...overrides,
  };
}

function buildRawPackage(payload: unknown): Uint8Array {
  const compressed = deflate(encoder.encode(JSON.stringify(payload)));
  const out = new Uint8Array(PACKAGE_MAGIC.byteLength + compressed.byteLength);
  out.set(PACKAGE_MAGIC, 0);
  out.set(compressed, PACKAGE_MAGIC.byteLength);
  return out;
}

function readExamplePlugin(): {
  manifest: ReturnType<typeof parseAnyPluginManifest>;
  files: Record<string, Uint8Array>;
} {
  const dir = resolve("examples/game-plugin");
  const raw = JSON.parse(readFileSync(join(dir, "plugin.json"), "utf8"));
  const manifest = parseAnyPluginManifest(raw);
  const files: Record<string, Uint8Array> = {};
  for (const tab of manifest.tabs ?? []) {
    if (tab.entry) {
      files[tab.entry] = new Uint8Array(readFileSync(join(dir, tab.entry)));
    }
  }
  return { manifest, files };
}

test("parseManifestV3 accepts valid splatoon3 module and sandbox manifests", () => {
  const moduleManifest = sampleV3ModuleManifest();
  const parsedModule = parseManifestV3(moduleManifest);
  assert.equal(parsedModule.id, "splatoon3");
  assert.equal(parsedModule.apiVersion, 3);
  assert.equal(parseAnyPluginManifest(moduleManifest).apiVersion, 3);

  const pluginDef = defineGamePlugin({ manifest: parsedModule });
  assert.equal(pluginDef.manifest.id, "splatoon3");

  const sandboxBare = parseManifestV3({
    apiVersion: 3,
    id: "mini-sandbox",
    name: "迷你沙箱",
    version: "0.1.0",
    runtime: "sandbox",
    entry: "pages/index.html",
  });
  assert.equal(sandboxBare.runtime, "sandbox");

  const sandboxWithTabs = parseManifestV3({
    apiVersion: 3,
    id: "tabbed-sandbox",
    name: "多页沙箱",
    version: "1.0.0",
    runtime: "sandbox",
    entry: "entry.js",
    tabs: [
      {
        id: "report",
        label: "战报",
        icon: "trophy",
        hint: "查看战报",
        entry: "pages/report.html",
      },
    ],
  });
  assert.equal(sandboxWithTabs.tabs?.length, 1);

  assert.throws(() => parseGamePlugin(moduleManifest));
  assert.throws(() =>
    parseGamePlugin({ apiVersion: 2, id: "splatoon3", name: "测试" }),
  );
});

test("parseManifestV3 rejects reserved ids, bad semver, unsafe paths, http urls, unknown and proto keys", () => {
  for (const badId of ["app", "generic", "prototype", "constructor", "__proto__"]) {
    assert.throws(
      () => parseManifestV3(sampleV3ModuleManifest({ id: badId })),
      badId,
    );
  }

  for (const badVer of ["1.0", "v1.0.0", "1.0.0 ", "01.a.0", ""]) {
    assert.throws(
      () => parseManifestV3(sampleV3ModuleManifest({ version: badVer })),
      badVer,
    );
  }

  for (const badPath of [
    "../secret.mjs",
    "a/../../b.mjs",
    "/abs/plugin.mjs",
    "dir\\plugin.mjs",
    "./plugin.mjs",
    "dir//plugin.mjs",
    "__proto__/plugin.mjs",
    "constructor/plugin.mjs",
    "C:/plugin.mjs",
    "bad\u0000.mjs",
    "plugin.html",
  ]) {
    assert.throws(
      () => parseManifestV3(sampleV3ModuleManifest({ entry: badPath })),
      badPath,
    );
  }

  assert.equal(isSafeRelPath("dist/plugin.mjs"), true);
  assert.equal(isSafeRelPath("assets/a-b/file.woff2"), true);
  assert.equal(isSafeRelPath(".."), false);
  assert.equal(isSafeRelPath("a/../b"), false);
  assert.equal(isSafeRelPath("a\\b"), false);
  assert.equal(isSafeRelPath("/abs"), false);
  assert.equal(isSafeRelPath("prototype/a.js"), false);

  assert.throws(() =>
    parseManifestV3({
      apiVersion: 3,
      id: "bad-sandbox",
      name: "坏沙箱",
      version: "1.0.0",
      runtime: "sandbox",
      entry: "entry.js",
    }),
  );

  for (const badDirect of [
    httpUrl("example.com"),
    httpsUrl("user:pass@example.com"),
    httpsUrl("*.example.com"),
    httpsUrl("example.com/api?x=1"),
    httpsUrl("example.com/api#frag"),
    "not-a-url",
  ]) {
    assert.throws(
      () =>
        parseManifestV3(
          sampleV3ModuleManifest({
            network: { direct: [badDirect] },
          }),
        ),
      badDirect,
    );
  }

  assert.throws(() =>
    parseManifestV3(
      sampleV3ModuleManifest({
        network: {
          proxy: [
            {
              id: "bad-proxy",
              method: "GET",
              path: "/api/../secret",
              upstream: httpsUrl("example.com"),
            },
          ],
        },
      }),
    ),
  );

  assert.throws(() =>
    parseManifestV3(
      sampleV3ModuleManifest({
        network: {
          credentials: [
            {
              id: "bad-cred",
              label: "Bad",
              origin: httpsUrl("example.com/path"),
            },
          ],
        },
      }),
    ),
  );

  assert.throws(() =>
    parseManifestV3(
      sampleV3ModuleManifest({
        permissions: ["records:read", "records:read"],
      }),
    ),
  );

  assert.throws(() =>
    parseManifestV3({
      ...sampleV3ModuleManifest(),
      unexpectedField: true,
    } as unknown),
  );

  const withProto = JSON.parse(
    JSON.stringify(sampleV3ModuleManifest()).replace(
      "{",
      '{"__proto__":{"polluted":true},',
    ),
  );
  assert.throws(() => parseManifestV3(withProto));
  assert.throws(() => parseAnyPluginManifest(withProto));
});

test("packPluginPackage and unpackPluginPackage roundtrip v2 example and v3 module", async () => {
  const { manifest: v2Manifest, files: v2Files } = readExamplePlugin();
  const packedV2 = await packPluginPackage(v2Manifest, v2Files);
  assert.deepEqual(
    packedV2.bytes.subarray(0, PACKAGE_MAGIC.byteLength),
    PACKAGE_MAGIC,
  );
  assert.equal(packedV2.fileCount, Object.keys(v2Files).length);

  const unpackedV2 = await unpackPluginPackage(packedV2.bytes);
  assert.equal(unpackedV2.sha256, packedV2.sha256);
  assert.deepEqual(unpackedV2.manifest, v2Manifest);
  assert.deepEqual(unpackedV2.integrity, packedV2.integrity);
  for (const [path, bytes] of Object.entries(v2Files)) {
    assert.deepEqual(unpackedV2.files[path], bytes);
  }

  const v3Manifest = sampleV3ModuleManifest();
  const fileA = encoder.encode("export const ok = true;\n");
  const fileB = new Uint8Array([0, 1, 2, 253, 254, 255]);
  const packedOrder1 = await packPluginPackage(v3Manifest, {
    "dist/plugin.mjs": fileA,
    "assets/demo.woff2": fileB,
  });
  const packedOrder2 = await packPluginPackage(v3Manifest, {
    "assets/demo.woff2": fileB,
    "dist/plugin.mjs": fileA,
  });
  assert.equal(packedOrder1.sha256, packedOrder2.sha256);
  assert.deepEqual(packedOrder1.bytes, packedOrder2.bytes);

  const unpackedV3 = await unpackPluginPackage(packedOrder1.bytes);
  assert.equal(unpackedV3.fileCount, 2);
  assert.equal(unpackedV3.totalBytes, fileA.byteLength + fileB.byteLength);
  assert.equal(
    decoder.decode(unpackedV3.files["dist/plugin.mjs"]),
    "export const ok = true;\n",
  );
  assert.deepEqual(unpackedV3.files["assets/demo.woff2"], fileB);

  const largeBytes = new Uint8Array(70_000);
  for (let i = 0; i < largeBytes.length; i++) largeBytes[i] = i & 0xff;
  assert.deepEqual(base64Decode(base64Encode(largeBytes)), largeBytes);

  const sums = formatSha256Sums([
    { name: "splatoon3-1.2.3.mspkg", sha256: packedOrder1.sha256 },
  ]);
  assert.equal(sums, `${packedOrder1.sha256}  splatoon3-1.2.3.mspkg\n`);
});

test("unpackPluginPackage rejects tampering, bad magic, missing entries, extra files, unsafe keys, and limits", async () => {
  const manifest = sampleV3ModuleManifest();
  const code = encoder.encode("export default {};");
  const packed = await packPluginPackage(manifest, {
    "dist/plugin.mjs": code,
  });

  const tampered = new Uint8Array(packed.bytes);
  tampered[tampered.length - 1] ^= 0x01;
  await assert.rejects(() => unpackPluginPackage(tampered));

  const badMagic = new Uint8Array(packed.bytes);
  badMagic[0] = 0x58;
  await assert.rejects(() => unpackPluginPackage(badMagic), /魔数/);

  const trailing = new Uint8Array(packed.bytes.byteLength + 2);
  trailing.set(packed.bytes, 0);
  trailing.set([0xde, 0xad], packed.bytes.byteLength);
  await assert.rejects(() => unpackPluginPackage(trailing), /多余数据/);

  await assert.rejects(() => unpackPluginPackage(new Uint8Array([1, 2, 3])));

  const decodedJson = JSON.parse(
    decoder.decode(inflate(packed.bytes.subarray(PACKAGE_MAGIC.byteLength))),
  );
  decodedJson.integrity["dist/plugin.mjs"] = "0".repeat(64);
  await assert.rejects(
    () => unpackPluginPackage(buildRawPackage(decodedJson)),
    /完整性/,
  );

  await assert.rejects(
    () =>
      packPluginPackage(manifest, {
        "dist/plugin.mjs": code,
        "plugin.json": encoder.encode("{}"),
      }),
    /plugin\.json/,
  );

  const missingEntryPacked = await packPluginPackage(manifest, {
    "other.mjs": code,
  });
  await assert.rejects(
    () => unpackPluginPackage(missingEntryPacked.bytes),
    /入口文件/,
  );

  const { manifest: v2Manifest } = readExamplePlugin();
  const missingV2Tab = await packPluginPackage(v2Manifest, {
    "report.html": encoder.encode("<p>ok</p>"),
  });
  await assert.rejects(
    () => unpackPluginPackage(missingV2Tab.bytes),
    /training\.html/,
  );

  const extraFilePayload = {
    formatVersion: PACKAGE_FORMAT_VERSION,
    manifest,
    integrity: {
      "dist/plugin.mjs": await sha256Hex(code),
    },
    files: {
      "dist/plugin.mjs": base64Encode(code),
      "extra.js": base64Encode(code),
    },
  };
  await assert.rejects(
    () => unpackPluginPackage(buildRawPackage(extraFilePayload)),
    /数量不一致/,
  );

  for (const badKey of ["../x", "a\\b", "/abs", "__proto__", "toString"]) {
    const hash = await sha256Hex(code);
    const json = `{"formatVersion":1,"manifest":${JSON.stringify(manifest)},"integrity":{${JSON.stringify(badKey)}:${JSON.stringify(hash)}},"files":{${JSON.stringify(badKey)}:${JSON.stringify(base64Encode(code))}}}`;
    const compressed = deflate(encoder.encode(json));
    const pkg = new Uint8Array(PACKAGE_MAGIC.byteLength + compressed.byteLength);
    pkg.set(PACKAGE_MAGIC, 0);
    pkg.set(compressed, PACKAGE_MAGIC.byteLength);
    await assert.rejects(() => unpackPluginPackage(pkg), badKey);
  }

  await assert.rejects(
    () =>
      unpackPluginPackage(packed.bytes, {
        maxCompressedBytes: packed.bytes.byteLength - 1,
      }),
    /超过上限/,
  );

  await assert.rejects(
    () => unpackPluginPackage(packed.bytes, { maxFiles: 0 }),
    /文件数量/,
  );

  const bombBytes = new Uint8Array(2 * 1024 * 1024);
  const bombPacked = await packPluginPackage(manifest, {
    "dist/plugin.mjs": code,
    "assets/zeros.bin": bombBytes,
  });
  assert.ok(bombPacked.bytes.byteLength < 64 * 1024);
  await assert.rejects(
    () =>
      unpackPluginPackage(bombPacked.bytes, {
        maxUncompressedBytes: 64 * 1024,
      }),
    /解压后超过上限/,
  );
});

test("scripts/plugin-pack.ts packs example v2 and synthetic v3 plugins with matching SHA256SUMS", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "matchstamp-pack-"));
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const tsxBin = resolve("node_modules/tsx/dist/cli.mjs");
  const packScript = resolve("scripts/plugin-pack.ts");
  const outDir = join(root, "out");

  execFileSync(
    process.execPath,
    [tsxBin, packScript, "examples/game-plugin", "--out", outDir],
    { stdio: "pipe" },
  );

  const v2PkgName = "league-kit-0.0.0-v2.mspkg";
  const v2Bytes = new Uint8Array(readFileSync(join(outDir, v2PkgName)));
  const example = await unpackPluginPackage(v2Bytes);
  assert.deepEqual(Object.keys(example.files).sort(), Object.keys(readExamplePlugin().files).sort());
  const v2Sums = readFileSync(
    join(outDir, "league-kit-0.0.0-v2.SHA256SUMS.txt"),
    "utf8",
  );
  const v2Hash = await sha256Hex(v2Bytes);
  assert.equal(v2Sums, `${v2Hash}  ${v2PkgName}\n`);
  const v2Unpacked = await unpackPluginPackage(v2Bytes);
  assert.equal(v2Unpacked.manifest.id, "league-kit");
  assert.ok(v2Unpacked.manifest.compatibility);
  assert.equal(v2Unpacked.fileCount, 2);

  const v3Dir = join(root, "demo-v3");
  mkdirSync(join(v3Dir, "dist"), { recursive: true });
  const v3Manifest = sampleV3ModuleManifest({
    id: "demo-v3",
    name: "示例插件",
    version: "2.0.1",
    compatibility: { minHost: "0.0.0", vaultVersions: [2] },
    tabs: undefined,
    guide: undefined,
    assets: undefined,
  });
  writeFileSync(join(v3Dir, "plugin.json"), JSON.stringify(v3Manifest, null, 2));
  writeFileSync(join(v3Dir, "dist/plugin.mjs"), "export const v = 3;\n");
  writeFileSync(join(v3Dir, ".ignored"), "secret");

  const save = (manifest: unknown) =>
    writeFileSync(join(v3Dir, "plugin.json"), JSON.stringify(manifest));
  const pack = () => execFileSync(
    process.execPath,
    [tsxBin, packScript, v3Dir, "--out=" + outDir],
    { stdio: "pipe" },
  );
  save({ ...v3Manifest, compatibility: undefined });
  assert.throws(pack, /必须声明兼容范围/);
  save({ ...v3Manifest, compatibility: { minHost:"0.0.0", vaultVersions:[99] } });
  assert.throws(pack, /不支持档案格式/);
  save(v3Manifest);
  pack();

  const v3PkgName = "demo-v3-2.0.1.mspkg";
  const v3Bytes = new Uint8Array(readFileSync(join(outDir, v3PkgName)));
  const v3Sums = readFileSync(
    join(outDir, "demo-v3-2.0.1.SHA256SUMS.txt"),
    "utf8",
  );
  const v3Hash = await sha256Hex(v3Bytes);
  assert.equal(v3Sums, `${v3Hash}  ${v3PkgName}\n`);
  const v3Unpacked = await unpackPluginPackage(v3Bytes);
  assert.equal(v3Unpacked.manifest.id, "demo-v3");
  assert.deepEqual(Object.keys(v3Unpacked.files), ["dist/plugin.mjs"]);

  const symDir = join(root, "sym-v3");
  mkdirSync(join(symDir, "dist"), { recursive: true });
  writeFileSync(join(symDir, "plugin.json"), JSON.stringify(v3Manifest, null, 2));
  let symlinkCreated = false;
  try {
    symlinkSync(join(v3Dir, "dist/plugin.mjs"), join(symDir, "dist/plugin.mjs"));
    symlinkCreated = true;
  } catch {
    symlinkCreated = false;
  }
  if (symlinkCreated) {
    assert.throws(() =>
      execFileSync(process.execPath, [tsxBin, packScript, symDir, "--out", outDir], {
        stdio: "pipe",
      }),
    );
  }
});

test("unpackPluginPackage rejects gzip-wrapped payload and embedded plugin.json", async () => {
  const manifest = sampleV3ModuleManifest({ tabs: undefined, guide: undefined, assets: undefined });
  const entryBytes = new TextEncoder().encode("export const x = 1;");
  const hash = await sha256Hex(entryBytes);
  const rawPayload = JSON.stringify({
    formatVersion: PACKAGE_FORMAT_VERSION,
    manifest,
    integrity: { "dist/plugin.mjs": hash },
    files: { "dist/plugin.mjs": base64Encode(entryBytes) },
  });
  const gzipped = gzip(new TextEncoder().encode(rawPayload));
  const badMagicGzip = new Uint8Array(PACKAGE_MAGIC.byteLength + gzipped.byteLength);
  badMagicGzip.set(PACKAGE_MAGIC, 0);
  badMagicGzip.set(gzipped, PACKAGE_MAGIC.byteLength);
  await assert.rejects(() => unpackPluginPackage(badMagicGzip), /zlib/);

  const withPluginJson = JSON.stringify({
    formatVersion: PACKAGE_FORMAT_VERSION,
    manifest,
    integrity: { "dist/plugin.mjs": hash, "plugin.json": hash },
    files: {
      "dist/plugin.mjs": base64Encode(entryBytes),
      "plugin.json": base64Encode(entryBytes),
    },
  });
  const deflated = deflate(new TextEncoder().encode(withPluginJson));
  const pkgBytes = new Uint8Array(PACKAGE_MAGIC.byteLength + deflated.byteLength);
  pkgBytes.set(PACKAGE_MAGIC, 0);
  pkgBytes.set(deflated, PACKAGE_MAGIC.byteLength);
  await assert.rejects(() => unpackPluginPackage(pkgBytes), /plugin\.json/);
});

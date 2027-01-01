import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { zipSync } from "fflate";
import { archiveName, buildArchive, readArchive } from "../distribution/archive";
import { checkExecutable, desktopTarget } from "../distribution/platform";
import packageInfo from "../package.json" with { type: "json" };
import { buildModulePluginBundle } from "../scripts/build-plugin-module";
import { packPluginPackage, type GamePluginManifestV3 } from "../sdk/v3";

test("a module from CRLF and LF checkouts yields identical packages", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "matchstamp-module-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const manifest: GamePluginManifestV3 = {
    apiVersion: 3,
    id: "local-test",
    name: "本机测试",
    version: "1.0.0",
    runtime: "module",
    entry: "index.js",
    assets: { licenses: [{ name: "Example", file: "license.txt" }] },
  };
  await writeFile(
    join(dir, "index.ts"),
    "export default {manifest:" + JSON.stringify(manifest) + "}",
  );
  const build = async (eol: string) => {
    await writeFile(
      join(dir, "license.txt"),
      ["第一行", "Second line", ""].join(eol),
    );
    const files = await buildModulePluginBundle(dir, manifest);
    assert.equal(
      new TextDecoder().decode(files["license.txt"]),
      "第一行\nSecond line\n",
    );
    return packPluginPackage(manifest, files);
  };
  assert.deepEqual((await build("\r\n")).bytes, (await build("\n")).bytes);
});

test("release names use the app version and distinguish architectures", () => {
  assert.equal(
    archiveName("macos-arm64"),
    "Matchstamp-" + packageInfo.version + "-macos-arm64.zip",
  );
  assert.equal(desktopTarget("windows", "x64"), "windows-x64");
  assert.throws(() => desktopTarget("macos", "x86"), /不支持/);
  assert.throws(() => desktopTarget("windows", "arm64"), /不支持/);
});

test("each desktop archive must match its declared platform and CPU", () => {
  const mac = Buffer.alloc(32);
  mac.writeUInt32LE(0xfeedfacf, 0);
  mac.writeUInt32LE(0x0100000c, 4);
  mac.writeUInt32LE(2, 12);
  checkExecutable(mac, "macos-arm64");
  assert.throws(() => checkExecutable(mac, "macos-x64"), /架构/);
  assert.throws(() => checkExecutable(mac, "windows-x64"), /架构/);
  mac.writeUInt32LE(0x01000007, 4);
  checkExecutable(mac, "macos-x64");
  const win = Buffer.alloc(128);
  win.write("MZ");
  win.writeUInt32LE(64, 60);
  win.writeUInt32LE(0x4550, 64);
  win.writeUInt16LE(0x8664, 68);
  checkExecutable(win, "windows-x64");
  win.writeUInt32LE(128, 60);
  assert.throws(() => checkExecutable(win, "windows-x64"), /架构/);
});

test("release archives reject extra paths, bad permissions and corrupted contents", () => {
  const data = Buffer.from("Matchstamp");
  const zip = (mode: number, extra = false) =>
    Buffer.from(
      zipSync({
        Matchstamp: [data, { os: 3, attrs: (mode << 16) >>> 0, level: 0 }],
        ...(extra ? { "another.txt": data } : {}),
      }),
    );
  assert.throws(() => readArchive("macos-arm64", zip(0o100644)), /权限/);
  assert.throws(
    () => readArchive("macos-arm64", zip(0o100755, true)),
    /只含一个/,
  );
  const bundle = buildArchive("macos-arm64", data);
  assert.ok(bundle.includes("Matchstamp.app/Contents/MacOS/Matchstamp"));
  assert.ok(bundle.includes("Matchstamp.app/Contents/Info.plist"));
  assert.deepEqual(readArchive("macos-arm64", bundle),data);
  bundle[bundle.indexOf("Info.plist")] ^= 1;
  assert.throws(()=>readArchive("macos-arm64", bundle));
  const good = zip(0o100755);
  assert.deepEqual(readArchive("macos-arm64", good), data);
  assert.throws(() => readArchive("web", good), /权限/);
  good[30 + "Matchstamp".length] ^= 1;
  assert.throws(() => readArchive("macos-arm64", good), /校验失败/);
});

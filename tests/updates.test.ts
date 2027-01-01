import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { zipSync } from "fflate";
import packageInfo from "../package.json" with { type: "json" };
import { archiveName, readArchive } from "../distribution/archive";
import { releaseMarker } from "../distribution/platform";
import { createRuntimeServer, host, originFor } from "../mcp/server";
import { desktopInstaller, removePrevious } from "../mcp/update-install";
import { desktopUpdates, updatePath } from "../mcp/update-server";
import { checkRelease, downloadRelease } from "../mcp/update-release";
import { hasNewerRelease, newerSitePlugins } from "../src/updateVersion";
import { scoopManifest } from "../scripts/scoop";
import { scoopManaged } from "../mcp/scoop";
import { windowsDirectory } from "../mcp/directories";

const signal = new AbortController().signal;
const target = "macos-arm64";
const version = "1000000.0.0";
const file = archiveName(target, version);
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

function fixture(marker = releaseMarker(target, version)) {
  const header = Buffer.alloc(32);
  header.writeUInt32LE(0xfeedfacf);
  header.writeUInt32LE(0x0100000c, 4);
  header.writeUInt32LE(2, 12);
  const exe = Buffer.concat([header, Buffer.from(marker)]);
  const zip = Buffer.from(
    zipSync({
      Matchstamp: [exe, { os: 3, attrs: (0o100755 << 16) >>> 0 }],
    }),
  );
  const sums = Buffer.from(sha(zip) + "  " + file + "\n");
  const asset = (name: string, content: Buffer) => ({
    name,
    size: content.length,
    state: "uploaded",
    digest: "sha256:" + sha(content),
    browser_download_url: "ignored",
  });
  const info = {
    draft: false,
    prerelease: false,
    tag_name: "v" + version,
    assets: [asset(file, zip), asset("SHA256SUMS.txt", sums)],
  };
  return { info, exe, zip, sums };
}

function check(body: unknown, status = 200) {
  return checkRelease(
    target,
    signal,
    async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.hostname, "api.github.com");
      assert.equal(
        url.pathname,
        "/repos/" + packageInfo.distribution.repository + "/releases/latest",
      );
      assert.equal(init?.redirect, "error");
      assert.equal(init?.credentials, "omit");
      return Response.json(body, { status });
    },
    "0.9.9",
  );
}

test("only newer stable releases qualify, including the final build after a preview", () => {
  assert.equal(hasNewerRelease("1.9.98", "1.10.0"), true);
  assert.equal(hasNewerRelease("1.0.0-rc.2", "1.0.0"), true);
  assert.equal(hasNewerRelease("1.0.0", "1.0.0+rebuild"), false);
  assert.equal(hasNewerRelease("2.0.0", "1.99.0"), false);
  for (const bad of [
    "1.2",
    "1.2.03",
    "3.0.0-rc",
    "2.0.0/a",
    "v3.0.0",
    "4.0.0\n",
  ])
    assert.throws(() => hasNewerRelease("1.0.0", bad));
});

test("site checks distinguish plugin upgrades, duplicates and mixed downgrades", () => {
  const current = "a@1.9.0,b@2.0.0";
  assert.deepEqual(newerSitePlugins(current, "b@2.0.0,a@1.10.0"), [
    "a v1.9.0 → v1.10.0",
  ]);
  assert.deepEqual(newerSitePlugins(current, current), []);
  assert.deepEqual(
    newerSitePlugins(current, "a@1.10.0,b@2.0.0", new Set(["a"])),
    [],
  );
  assert.deepEqual(newerSitePlugins(current, current + "+build,c@1.0.0"), [
    "c v1.0.0",
  ]);
  for (const invalid of [
    "a@1.0.0,b@3.0.0",
    "a@2.0.0",
    "a@2.0.0,b@2.0.0,a@3.0.0",
    "bad",
    "a@2.0.0-beta,b@2.0.0",
  ])
    assert.throws(() => newerSitePlugins(current, invalid));
});

test("the updater never offers a draft, downgrade, ambiguous or unverifiable asset", async () => {
  const { info } = fixture();
  const [app, sums] = info.assets;
  for (const patch of [
    { draft: true },
    { prerelease: true },
    { tag_name: "v1.0.0-rc" },
    { tag_name: "main" },
    { tag_name: "v0.10.0/other" },
    { assets: [app] },
    { assets: [sums] },
    { assets: [app, app, sums] },
    { assets: [{ ...app, size: 200_000_000 }, sums] },
    { assets: [{ ...app, state: "open" }, sums] },
    { assets: [app, { ...sums, digest: null }] },
  ])
    await assert.rejects(check({ ...info, ...patch }), /稳定版|安装包/);
  assert.equal(await check({ ...info, tag_name: "v0.9.9" }), undefined);
  assert.equal(await check({ ...info, tag_name: "v0.8.0" }), undefined);
  await assert.rejects(check({}, 404), /未找到/);
  await assert.rejects(check({}, 429), /限制/);
  await assert.rejects(check("a".repeat(1024 * 1024)), /过大/);
});

test("a desktop download stays on the pinned release and checks both digests and the executable", async () => {
  const { info, sums, zip, exe } = fixture();
  const release = await check(info);
  assert.ok(release);
  const seen: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, "github.com");
    assert.equal(init?.redirect, "manual");
    assert.equal(init?.credentials, "omit");
    const name = url.pathname.split("/").pop()!;
    assert.equal(
      url.pathname,
      "/" +
        packageInfo.distribution.repository +
        "/releases/download/v" +
        version +
        "/" +
        name,
    );
    seen.push(name);
    return new Response(Uint8Array.from(name === file ? zip : sums));
  };
  assert.deepEqual(await downloadRelease(release, signal, fetcher), exe);
  assert.deepEqual(seen, ["SHA256SUMS.txt", file]);
  await assert.rejects(
    downloadRelease(
      release,
      signal,
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: ["https:", "", "unexpected.invalid"].join("/") },
        }),
    ),
    /无法下载/,
  );
  zip[40] ^= 1;
  await assert.rejects(downloadRelease(release, signal, fetcher), /校验/);
  sums[0] ^= 1;
  await assert.rejects(downloadRelease(release, signal, fetcher), /校验/);
  release.sums.digest = sha(sums);
  seen.length = 0;
  await assert.rejects(downloadRelease(release, signal, fetcher), /校验/);
  assert.deepEqual(seen, ["SHA256SUMS.txt"]);
  for (const marker of [
    releaseMarker("macos-x64", version),
    releaseMarker(target, "0.9.0"),
  ]) {
    const other = fixture(marker);
    const wrong = await check(other.info);
    assert.ok(wrong);
    await assert.rejects(
      downloadRelease(
        wrong,
        signal,
        async (url) =>
          new Response(
            Uint8Array.from(
              String(url).endsWith(file) ? other.zip : other.sums,
            ),
          ),
      ),
      /校验/,
    );
  }
});

test("the single-file installer rejects local path confusion, trailing data and a false inflate size", () => {
  const { zip } = fixture();
  const local = Buffer.from(zip);
  local.write("../", 30);
  assert.throws(() => readArchive(target, local));
  assert.throws(() =>
    readArchive(target, Buffer.concat([zip, Buffer.alloc(1)])),
  );
  const dir = zip.readUInt32LE(zip.length - 6);
  zip.writeUInt32LE(2, dir + 24);
  zip.writeUInt32LE(2, 22);
  assert.throws(() => readArchive(target, zip));
});

test("Scoop reuses the versioned Windows ZIP and only offers a read-only update check", async (t) => {
  const { zip, info } = fixture();
  const manifest = scoopManifest(zip);
  const win = manifest.architecture["64bit"];
  const url = new URL(win.url);
  assert.equal(manifest.version, packageInfo.version);
  assert.equal(manifest.license, "MIT");
  assert.equal(url.protocol, "https:");
  assert.equal(url.host, "github.com");
  assert.equal(
    url.pathname,
    [
      "",
      packageInfo.distribution.repository,
      "releases",
      "download",
      "v" + packageInfo.version,
      archiveName("windows-x64"),
    ].join("/"),
  );
  assert.equal(win.hash, sha(zip));
  assert.deepEqual(Object.keys(manifest.architecture), ["64bit"]);
  assert.equal(manifest.bin, "Matchstamp.exe");
  assert.equal(manifest.persist, "data");
  const dir = await mkdtemp(join(tmpdir(), "matchstamp-managed-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const exe = join(dir, manifest.bin);
  assert.equal(scoopManaged(exe), false);
  const local = join(dir, "local");
  assert.equal(windowsDirectory(exe, local), join(local, "Matchstamp"));
  await writeFile(join(dir, "scoop-install.json"), "{}");
  assert.equal(scoopManaged(exe), true);
  assert.equal(windowsDirectory(exe, local), join(dir, manifest.persist));
  assert.equal(windowsDirectory(join(dir, "node.exe"), local), join(local, "Matchstamp"));
  const old = join(dir, "apps", "matchstamp", "0.9.0");
  await mkdir(old, { recursive: true });
  await writeFile(join(old, "install.json"), "{}");
  await writeFile(join(old, "manifest.json"), "{}");
  assert.equal(
    windowsDirectory(join(old, manifest.bin), local),
    join(dir, "persist", "matchstamp", "data"),
  );
  let requests = 0;
  const handler = desktopUpdates(target, undefined, async () => {
    requests++;
    return Response.json(info);
  });
  const { server, stop } = createRuntimeServer(
    Buffer.alloc(0),
    undefined,
    handler,
  );
  t.after(stop);
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = originFor(address.port);
  const post = (action: string) =>
    fetch(origin + updatePath + action, {
      method: "POST",
      headers: { Origin: origin, "X-Matchstamp-Update": "check" },
    });
  assert.deepEqual(await (await post("check")).json(), {
    version,
    manager: "scoop",
  });
  for (const action of ["install", "progress", "cancel"]) {
    assert.equal((await post(action)).status, 403);
  }
  assert.equal(requests, 1);
});

test("the local update endpoint rejects external inputs and consumes one confirmation per install", async (t) => {
  const { info, zip, exe, sums } = fixture();
  let requests = 0;
  let installed = 0;
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let started!: () => void;
  const installing = new Promise<void>((resolve) => {
    started = resolve;
  });
  const updates = desktopUpdates(
    target,
    async (bytes, next) => {
      assert.equal(next, version);
      assert.deepEqual(bytes, exe);
      installed++;
      started();
      await waiting;
    },
    async (input) => {
      requests++;
      if (String(input).endsWith("/latest")) return Response.json(info);
      return new Response(
        Uint8Array.from(String(input).endsWith(file) ? zip : sums),
      );
    },
  );
  const start = async (handler?: typeof updates) => {
    const { server, stop } = createRuntimeServer(
      Buffer.alloc(0),
      undefined,
      handler,
    );
    t.after(stop);
    server.listen(0, host);
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    return originFor(address.port);
  };
  const plain = await start();
  assert.equal((await fetch(plain + updatePath + "check")).status, 404);
  const origin = await start(updates);
  const post = (
    action: string,
    token = "check",
    from = origin,
    body?: string,
  ) =>
    fetch(origin + updatePath + action, {
      method: "POST",
      headers: { Origin: from, "X-Matchstamp-Update": token },
      body,
    });
  assert.equal((await fetch(origin + updatePath + "check")).status, 405);
  assert.equal(
    (await fetch(origin + updatePath + "check", { method: "POST" })).status,
    403,
  );
  assert.equal((await post("check", "check", "null")).status, 403);
  assert.equal((await post("check", "check", plain)).status, 403);
  assert.equal(
    (await post("check", "check", origin, '{"path":"elsewhere"}')).status,
    400,
  );
  assert.equal((await post("check?other=1")).status, 404);
  assert.equal((await post("quit")).status, 404);
  assert.equal((await post("install")).status, 409);
  assert.equal(requests, 0);
  const stale = await (await post("check")).json();
  const offer = await (await post("check")).json();
  assert.equal(offer.bytes, zip.byteLength);
  assert.equal(offer.version, version);
  assert.equal((await post("install", stale.token)).status, 409);
  assert.equal((await post("install", offer.token, plain)).status, 403);
  const first = post("install", offer.token);
  await Promise.race([
    installing,
    first.then(() => assert.fail("未进入安装阶段")),
  ]);
  assert.equal((await post("install", offer.token)).status, 409);
  assert.equal((await post("check")).status, 409);
  assert.equal((await post("progress", stale.token)).status, 403);
  assert.equal((await post("cancel", stale.token)).status, 403);
  assert.equal((await post("cancel", offer.token, plain)).status, 403);
  for (const action of ["progress", "cancel"]) {
    const progress = await (await post(action, offer.token)).json();
    assert.deepEqual(progress, {
      received: zip.byteLength,
      downloading: false,
    });
  }
  finish();
  assert.equal((await first).status, 200);
  assert.equal((await post("install", offer.token)).status, 409);
  assert.equal(requests, 4);
  assert.equal(installed, 1);
});

test("an interrupted restart restores the original and never removes another installation", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "matchstamp-update-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const executable = join(dir, "Matchstamp");
  const stage = join(dir, ".Matchstamp.update");
  const original = Buffer.from("previous");
  const next =
    process.platform === "darwin"
      ? await readFile(process.execPath)
      : Buffer.from("next");
  await writeFile(executable, original);
  const failed = desktopInstaller(executable, async () => {
    assert.deepEqual(await readFile(executable), next);
    throw new Error("start failed");
  });
  await assert.rejects(failed(next, version, signal), /已恢复旧版/);
  assert.deepEqual(await readFile(executable), original);
  assert.deepEqual(await readdir(dir), ["Matchstamp"]);
  await assert.rejects(failed(next, version, AbortSignal.abort()));
  assert.deepEqual(await readFile(executable), original);
  let previous = "";
  const install = desktopInstaller(executable, async (_, id) => {
    previous = id;
  });
  await install(next, version, signal);
  assert.deepEqual(await readFile(executable), next);
  await assert.rejects(install(next, version, signal), /文件已变动/);
  await removePrevious(executable, "wrong");
  assert.equal((await readdir(stage)).length, 1);
  await removePrevious(executable, previous);
  assert.deepEqual(await readdir(dir), ["Matchstamp"]);
  const fresh = desktopInstaller(executable, async () => {});
  await mkdir(stage);
  await writeFile(join(stage, "keep"), "owned by user");
  await assert.rejects(fresh(next, version, signal), /更新目录已存在/);
  assert.equal(await readFile(join(stage, "keep"), "utf8"), "owned by user");
});

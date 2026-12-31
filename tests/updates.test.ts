import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { zipSync } from "fflate";
import packageInfo from "../package.json" with { type: "json" };
import { archiveName, readArchive } from "../mcp/archive";
import { releaseMarker } from "../mcp/platform";
import { checkRelease, downloadRelease } from "../mcp/update-release";
import { hasNewerRelease } from "../src/updateVersion";

const signal = new AbortController().signal;
const target = "macos-arm64";
const version = "0.10.0";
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

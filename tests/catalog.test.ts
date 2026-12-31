import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import packageInfo from "../package.json" with { type: "json" };
import { packPluginPackage, type GamePluginManifestV3 } from "../sdk/v3";
import {
  downloadCatalogPackage,
  releaseAsset,
} from "../server/catalogDownload";
import { pluginServer } from "../server/pluginServer";
import { pluginTagPrefix, catalogUpdates } from "../server/catalogUpdates";
import { localServices } from "../server/localServices";
import { catalogPath, type CatalogEntry } from "../src/host/registry/catalog";
import { previewFromCatalog } from "../src/host/registry/installers";
import { originFor } from "../src/runtime/address";

const manifest: GamePluginManifestV3 = {
  apiVersion: 3,
  runtime: "module",
  builtin: true,
  id: "catalog-test",
  name: "赛事记录",
  version: "1.1.0",
  entry: "index.js",
  permissions: ["records:read"],
};
const { bytes, sha256 } = await packPluginPackage(manifest, {
  "index.js": new TextEncoder().encode("export default {}"),
});
const entry: CatalogEntry = {
  id: manifest.id,
  name: manifest.name,
  version: manifest.version,
  file: manifest.id + "-" + manifest.version + ".mspkg",
  bytes: bytes.length,
  sha256,
};
const raw = () => new Response(Buffer.from(bytes));

test("local service routes follow the active module and stay closed for other ids", async (t) => {
  const active = new Set<string>();
  const services = localServices(active);
  const server = createServer((req, res) =>
    services(req, res, () => res.writeHead(404).end()),
  );
  t.after(() => {
    server.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const check = async () => {
    const response = await fetch(originFor(addr.port) + "/__matchstamp/read");
    await response.body?.cancel();
    return response.status;
  };
  assert.equal(await check(), 404);
  active.add("another-game");
  assert.equal(await check(), 404);
  active.add("splatoon3");
  assert.equal(await check(), 403);
  active.delete("splatoon3");
  assert.equal(await check(), 404);
});

test("catalog downloads request the host release tag and follow only the asset redirect", async () => {
  const asset = [
    "https:",
    "",
    "release-assets.githubusercontent.com",
    "file?token=fixture",
  ].join("/");
  const requests: string[] = [];
  const result = await downloadCatalogPackage(entry, async (input, init) => {
    requests.push(String(input));
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "manual");
    assert.deepEqual(init?.headers, { Accept: "application/octet-stream" });
    return requests.length === 1 ? Response.redirect(asset, 302) : raw();
  });
  assert.deepEqual(result, bytes);
  assert.deepEqual(requests, [releaseAsset(entry).href, asset]);
  assert.equal(releaseAsset(entry).hostname, "github.com");
  assert.equal(
    releaseAsset(entry).pathname,
    "/" +
      packageInfo.distribution.repository +
      "/releases/download/v" +
      packageInfo.version +
      "/" +
      entry.file,
  );
  for (const destination of [
    ["https:", "", "other.invalid", "pkg"],
    ["http:", "", "release-assets.githubusercontent.com", "pkg"],
    ["https:", "", "user@release-assets.githubusercontent.com", "pkg"],
  ]) {
    let calls = 0;
    await assert.rejects(
      downloadCatalogPackage(entry, async () => {
        calls++;
        return Response.redirect(destination.join("/"));
      }),
    );
    assert.equal(calls, 1);
  }
  await assert.rejects(
    downloadCatalogPackage(entry, async () => Response.redirect(asset)),
  );
});

test("catalog rejects short, oversized, corrupt and unexpected responses", async () => {
  for (const response of [
    new Response("short"),
    new Response(new Uint8Array(entry.bytes + 1)),
    new Response(new Uint8Array(entry.bytes)),
    new Response(Buffer.from(bytes), {
      headers: { "Content-Type": "text/html" },
    }),
    new Response(Buffer.from(bytes), {
      headers: { "Content-Length": "999999" },
    }),
    new Response(null, { status: 404 }),
  ]) {
    await assert.rejects(downloadCatalogPackage(entry, async () => response));
  }
});

test("the local catalog accepts only a same-origin POST for a pinned ID", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "matchstamp-catalog-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, entry.file);
  await writeFile(file, bytes);
  let external = 0;
  const serve = pluginServer(
    async () => {
      external++;
      throw new Error("unexpected network access");
    },
    false,
    { entries: [entry], directory },
  );
  const server = createServer((req, res) =>
    serve(req, res, () => res.writeHead(404).end()),
  );
  t.after(() => {
    server.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const origin = originFor(addr.port);
  const post = (data: unknown, from = origin) =>
    fetch(origin + catalogPath, {
      method: "POST",
      body: JSON.stringify(data),
      headers: { Origin: from },
    });
  const data = { id: entry.id };
  assert.equal((await post(data, "null")).status, 403);
  assert.equal((await post({ ...data, url: "ignored" })).status, 400);
  assert.equal((await post({ id: "../relative" })).status, 404);
  assert.equal(
    (await fetch(origin + catalogPath, { headers: { Origin: origin } })).status,
    405,
  );
  const ok = await post(data);
  assert.equal(ok.status, 200);
  assert.deepEqual(new Uint8Array(await ok.arrayBuffer()), bytes);
  const mirror = await fetch(origin + catalogPath + "/check", {
    method: "POST",
    headers: { Origin: origin },
    body: JSON.stringify(data),
  });
  assert.deepEqual(await mirror.json(), { entry });
  assert.equal(
    (
      await fetch(origin + catalogPath + "/update", {
        method: "POST",
        headers: { Origin: origin },
        body: JSON.stringify(data),
      })
    ).status,
    404,
  );
  await writeFile(file, new Uint8Array(bytes.length));
  assert.equal((await post(data)).status, 422);
  await rm(file);
  assert.equal((await post(data)).status, 502);
  assert.equal(external, 0);
});

test("the browser checks catalog bytes and metadata before asking for trust", async (t) => {
  t.mock.method(globalThis, "fetch", async () => raw());
  const preview = await previewFromCatalog(entry);
  assert.equal(preview.source, "catalog");
  assert.equal(preview.highPrivilege, true);
  assert.deepEqual(preview.permissions, ["records:read"]);
  assert.equal(preview.sourceUrl, undefined);
  for (const changed of [
    { id: "another-game" },
    { name: "另一游戏" },
    { version: "0.0.1" },
    { sha256: "0".repeat(64) },
    { bytes: bytes.length - 1 },
  ]) {
    await assert.rejects(previewFromCatalog({ ...entry, ...changed }), /清单/);
  }
});

const prefix = pluginTagPrefix(entry.id);
const tag = prefix + "1.10.0";
const nextPackage = await packPluginPackage(
  { ...manifest, version: "1.10.0" },
  { "index.js": new TextEncoder().encode("export default {}") },
);
const nextFile = entry.id + "-1.10.0.mspkg";
const hashFile = Buffer.from(nextPackage.sha256 + "  " + nextFile + "\n");
const sumsName = "SHA256SUMS.txt";
function uploaded(name: string, data: Uint8Array) {
  return {
    name,
    state: "uploaded",
    size: data.byteLength,
    digest: "sha256:" + createHash("sha256").update(data).digest("hex"),
  };
}
const info = {
  tag_name: tag,
  draft: false,
  prerelease: false,
  assets: [uploaded(nextFile, nextPackage.bytes), uploaded(sumsName, hashFile)],
};
const signal = new AbortController().signal;

test("catalog checks skip unrelated and unpublished tags and pin downloads to a verified offer", async (t) => {
  const requests: string[] = [];
  const repo = packageInfo.distribution.repository;
  const refs = "/repos/" + repo + "/git/matching-refs/tags/" + prefix;
  const byTag = "/repos/" + repo + "/releases/tags/";
  const asset = "/" + repo + "/releases/download/" + tag + "/";
  const serve = pluginServer(
    async (input, init) => {
      const url = new URL(String(input));
      requests.push(url.pathname);
      assert.equal(init?.credentials, "omit");
      if (url.hostname === "api.github.com") {
        assert.equal(init?.redirect, "error");
        if (url.pathname === refs)
          return Response.json(
            [
              prefix + "1.9.0",
              tag,
              prefix + "2.0.0-rc",
              prefix + "2.1.0",
              prefix + "2.0.0",
              prefix + "2.2.0",
              prefix + "3.0.0/other",
              prefix + "999.0.00",
              "plugin-other-for-v0.5.0-v99.0.0",
            ].map((v) => ({ ref: "refs/tags/" + v })),
          );
        if (url.pathname === byTag + prefix + "2.2.0")
          return new Response(null, { status: 404 });
        if (url.pathname === byTag + prefix + "2.1.0")
          return Response.json({
            ...info,
            draft: true,
            tag_name: prefix + "2.1.0",
          });
        if (url.pathname === byTag + prefix + "2.0.0")
          return Response.json({
            ...info,
            prerelease: true,
            tag_name: prefix + "2.0.0",
          });
        assert.equal(url.pathname, byTag + tag);
        return Response.json(info);
      }
      assert.equal(url.hostname, "github.com");
      assert.equal(init?.redirect, "manual");
      if (url.pathname === asset + sumsName) return new Response(hashFile);
      assert.equal(url.pathname, asset + nextFile);
      return new Response(Buffer.from(nextPackage.bytes));
    },
    false,
    { entries: [entry] },
  );
  const server = createServer((req, res) =>
    serve(req, res, () => res.writeHead(404).end()),
  );
  t.after(() => {
    server.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const origin = originFor(addr.port);
  const post = (action: string, body: unknown, from = origin) =>
    fetch(origin + catalogPath + "/" + action, {
      method: "POST",
      headers: { Origin: from },
      body: JSON.stringify(body),
    });
  const data = { id: entry.id };
  const request = { ...data, sha256: nextPackage.sha256 };
  assert.equal((await post("check", data, "null")).status, 403);
  assert.equal((await post("check", { ...data, url: "ignored" })).status, 400);
  assert.equal((await post("check", { id: "unknown" })).status, 404);
  assert.equal((await post("check?tag=other", data)).status, 404);
  assert.equal((await post("update", request)).status, 422);
  assert.deepEqual(requests, []);
  assert.deepEqual(await (await post("check", data)).json(), {
    entry: {
      ...entry,
      file: nextFile,
      bytes: nextPackage.bytes.length,
      sha256: nextPackage.sha256,
      version: "1.10.0",
    },
  });
  assert.equal(
    (await post("update", { ...data, sha256: entry.sha256 })).status,
    422,
  );
  assert.equal((await post("update", { ...request, tag })).status, 400);
  assert.deepEqual(requests, [
    refs,
    ...["2.2.0", "2.1.0", "2.0.0", "1.10.0"].map((v) => byTag + prefix + v),
  ]);
  const response = await post("update", request);
  assert.equal(response.status, 200);
  assert.deepEqual(
    new Uint8Array(await response.arrayBuffer()),
    nextPackage.bytes,
  );
  assert.deepEqual(requests.slice(-2), [asset + sumsName, asset + nextFile]);
});

test("catalog rejects unverifiable releases and preserves the pinned version without newer tags", async () => {
  const noUpdates = catalogUpdates(async () =>
    Response.json([
      { ref: "refs/tags/" + prefix + entry.version },
      { ref: "refs/tags/" + prefix + "1.0.0" },
    ]),
  );
  assert.deepEqual(await noUpdates.check(entry, signal), entry);
  const releases = (
    metadata: unknown,
    sums = hashFile,
    data = nextPackage.bytes,
  ) =>
    catalogUpdates(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.includes("/matching-refs/"))
        return Response.json([{ ref: "refs/tags/" + tag }]);
      if (path.includes("/releases/tags/")) return Response.json(metadata);
      return new Response(path.endsWith(sumsName) ? sums : Buffer.from(data));
    });
  for (const invalid of [
    { ...info, tag_name: tag + ".extra" },
    { ...info, assets: [info.assets[0]] },
    { ...info, assets: [...info.assets, info.assets[0]] },
    {
      ...info,
      assets: [info.assets[1], { ...info.assets[0], size: 33 * 1024 * 1024 }],
    },
    { ...info, assets: [info.assets[1], { ...info.assets[0], digest: null }] },
  ])
    await assert.rejects(releases(invalid).check(entry, signal));
  const wrongHash = Buffer.from("a".repeat(64) + "  " + nextFile + "\n");
  for (const fixture of [
    releases(info, wrongHash),
    releases(
      { ...info, assets: [info.assets[0], uploaded(sumsName, wrongHash)] },
      wrongHash,
    ),
    releases(info, hashFile, new Uint8Array(nextPackage.bytes.length)),
  ]) {
    await fixture.check(entry, signal);
    await assert.rejects(
      fixture.download(entry.id, nextPackage.sha256, signal),
      /校验/,
    );
  }
});

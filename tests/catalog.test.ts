import assert from "node:assert/strict";
import { once } from "node:events";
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

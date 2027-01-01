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
import {
  catalogPath,
  checkCatalogUpdate,
  type CatalogEntry,
} from "../src/host/registry/catalog";
import {
  commitInstall,
  previewFromCatalog,
  requiresSourceTrust,
  previewPackageBytes,
  reviewPluginUpdate,
} from "../src/host/registry/installers";
import {
  requireRevision,
  type InstalledPluginRecord,
} from "../src/host/registry/store";
import { samePluginAccess } from "../src/host/registry/compatibility";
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

test("catalog downloads request the independent plugin tag and follow only the asset redirect", async () => {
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
      "/releases/download/" +
      pluginTagPrefix(entry.id) + entry.version +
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
  assert.deepEqual(await mirror.json(), { entry, published: false });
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

test("the browser checks catalog bytes and metadata before granting catalog status", async (t) => {
  t.mock.method(globalThis, "fetch", async () => raw());
  const preview = await previewFromCatalog(entry);
  assert.equal(preview.source, "catalog");
  assert.equal(preview.highPrivilege, true);
  assert.equal(preview.verification, "catalog");
  assert.equal(requiresSourceTrust(preview), false);
  const published = await previewFromCatalog(entry, true);
  assert.equal(published.verification, "release");
  assert.equal(requiresSourceTrust(published), false);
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

test("a self-declared builtin or a source tag cannot grant module trust", async () => {
  for (const source of ["upload", "url", "catalog", "dev-sync"] as const) {
    const preview = await previewPackageBytes(bytes, source);
    assert.equal(preview.verification, "integrity");
    assert.equal(requiresSourceTrust(preview), true);
    await assert.rejects(commitInstall(preview, () => assert.fail(), {
      localServer: false,
      preservePermissions: false,
      sourceTrusted: false,
      getVault: () => assert.fail(),
      onInstalled: () => assert.fail(),
    }), /信任此插件来源/);
  }
});

test("a changed permissions or network record is rejected on reload", () => {
  assert.equal(samePluginAccess(manifest, structuredClone(manifest)), true);
  assert.equal(samePluginAccess(manifest, { ...manifest, permissions: [] }), false);
  assert.equal(samePluginAccess(manifest, {
    ...manifest, network: { direct: [originFor(7654)] },
  }), false);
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
const metadataFor = (version: string, minHost = "0.0.0") => Response.json({
  encoding: "base64",
  content: Buffer.from(JSON.stringify({...manifest,version,compatibility:{minHost,vaultVersions:[2]}})).toString("base64"),
});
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
        if (url.pathname.includes("/contents/")) return metadataFor("1.10.0");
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
    published: true,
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
    "/repos/" + repo + "/contents/plugins/" + entry.id + "/plugin.json",
  ]);
  const response = await post("update", request);
  assert.equal(response.status, 200);
  assert.deepEqual(
    new Uint8Array(await response.arrayBuffer()),
    nextPackage.bytes,
  );
  assert.deepEqual(requests.slice(-2), [asset + sumsName, asset + nextFile]);
});

test("catalog skips incompatible newer tags without downloading package bytes", async () => {
  const newer = prefix + "2.0.0";
  const updates = catalogUpdates(async input => {
    const url = new URL(String(input));
    if (url.pathname.includes("/matching-refs/"))
      return Response.json([newer, tag].map(name=>({ref:"refs/tags/"+name})));
    if (url.pathname.includes("/releases/tags/"))
      return Response.json({...info, tag_name: url.pathname.split("/").pop()});
    assert.ok(url.pathname.includes("/contents/"));
    return url.searchParams.get("ref") === newer ? metadataFor("2.0.0","9999.0.0") : metadataFor("1.10.0");
  });
  assert.equal((await updates.check(entry, signal)).version, "1.10.0");
  for (const version of ["1.10.0", "5.0.0"]) {
    const snapshot = { ...entry, version, file: entry.id + "-" + version + ".mspkg" };
    const published = await updates.check(snapshot, signal);
    assert.equal(published.version, "1.10.0");
    assert.equal(published.sha256, nextPackage.sha256);
  }
});

const archived = { ...info, tag_name: "v1.0.1" };

test("first install resolves a verified archive when no independent plugin has shipped", async () => {
  const calls: string[] = [];
  const source = catalogUpdates(async (input, options) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    assert.equal(options?.credentials, "omit");
    if (url.pathname.endsWith("/matching-refs/tags/" + prefix))
      return Response.json([]);
    if (url.pathname.endsWith("/releases/tags/" + archived.tag_name))
      return Response.json({
        ...archived,
        assets: [
          uploaded("software.zip", bytes),
          uploaded(entry.id + "-extra-9.0.0.mspkg", bytes),
          ...archived.assets,
        ],
      });
    if (url.pathname.endsWith("/plugins/" + entry.id + "/plugin.json")) {
      assert.equal(url.searchParams.get("ref"), archived.tag_name);
      return metadataFor("1.10.0");
    }
    assert.equal(url.hostname, "github.com");
    assert.equal(options?.redirect, "manual");
    const path =
      "/" +
      packageInfo.distribution.repository +
      "/releases/download/" +
      archived.tag_name +
      "/";
    if (url.pathname === path + sumsName) return new Response(hashFile);
    assert.equal(url.pathname, path + nextFile);
    return new Response(Buffer.from(nextPackage.bytes));
  });
  const snapshot = {
    ...entry,
    version: "8.0.0",
    file: entry.id + "-8.0.0.mspkg",
  };
  const offer = await source.check(snapshot, signal);
  assert.equal(calls.length, 3);
  assert.equal(offer.version, "1.10.0");
  assert.equal(offer.file, nextFile);
  assert.equal(offer.sha256, nextPackage.sha256);
  await assert.rejects(
    source.download(entry.id, snapshot.sha256, signal),
    /过期/,
  );
  assert.deepEqual(
    new Uint8Array(await source.download(entry.id, offer.sha256, signal)),
    nextPackage.bytes,
  );
  assert.equal(calls.length, 5);
});

test("only known published archives with a matching compatible manifest may serve a package", async () => {
  const fallback = (release: unknown, version = "1.10.0", minHost = "0.0.0") =>
    catalogUpdates(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.includes("/matching-refs/"))
        return Response.json([{ ref: "refs/tags/" + prefix + "2.0.0" }]);
      if (url.pathname.endsWith("/releases/tags/" + prefix + "2.0.0"))
        return Response.json({ ...info, tag_name: prefix + "2.0.0" });
      if (url.pathname.endsWith("/releases/tags/v1.0.1"))
        return Response.json(release);
      if (url.pathname.endsWith("/releases/tags/v1.0.0"))
        return new Response(null, { status: 404 });
      if (url.pathname.includes("/contents/")) {
        if (url.searchParams.get("ref") === prefix + "2.0.0")
          return metadataFor("2.0.0", "9999.0.0");
        assert.equal(url.searchParams.get("ref"), archived.tag_name);
        return metadataFor(version, minHost);
      }
      if (url.pathname.endsWith("/" + sumsName)) return new Response(hashFile);
      assert.equal(url.pathname.endsWith("/" + nextFile), true);
      return new Response(Buffer.alloc(nextPackage.bytes.length));
    });
  const updates = fallback(archived);
  const available = await updates.check(entry, signal);
  assert.equal(available.version, "1.10.0");
  await assert.rejects(
    updates.download(entry.id, available.sha256, signal),
    /校验/,
  );
  for (const unavailable of [
    { ...archived, draft: true },
    { ...archived, prerelease: true },
    { ...archived, assets: [archived.assets[1]] },
  ])
    await assert.rejects(
      fallback(unavailable).check(entry, signal),
      /请先更新软件/,
    );
  await assert.rejects(
    fallback(archived, "1.10.0", "9999.0.0").check(entry, signal),
    /请先更新软件/,
  );
  await assert.rejects(
    fallback(archived, "1.0.1").check(entry, signal),
    /发行版本不符/,
  );
  for (const invalid of [
    { ...archived, tag_name: "v9.0.0" },
    { ...archived, assets: [...archived.assets, archived.assets[0]] },
    { ...archived, assets: [archived.assets[0]] },
    {
      ...archived,
      assets: [{ ...archived.assets[0], digest: null }, archived.assets[1]],
    },
  ])
    await assert.rejects(fallback(invalid).check(entry, signal));
});

test("catalog never substitutes an unpublished build for a verified release", async () => {
  const noUpdates = catalogUpdates(async (input) =>
    new URL(String(input)).pathname.includes("/matching-refs/")
      ? Response.json([])
      : new Response(null, { status: 404 }),
  );
  await assert.rejects(noUpdates.check(entry, signal), /正式插件包/);
  const releases = (
    metadata: unknown,
    sums = hashFile,
    data = nextPackage.bytes,
  ) =>
    catalogUpdates(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.includes("/matching-refs/"))
        return Response.json([{ ref: "refs/tags/" + tag }]);
      if (path.includes("/contents/")) return metadataFor("1.10.0");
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

test("browser checks untrusted offer fields and pins the download to its digest", async (t) => {
  const verified = {
    ...entry,
    version: "1.10.0",
    file: nextFile,
    bytes: nextPackage.bytes.length,
    sha256: nextPackage.sha256,
  };
  let result = verified;
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      assert.equal(init.mode, "same-origin");
      assert.equal(init.credentials, "omit");
      assert.equal(init.redirect, "error");
      if (input === catalogPath + "/check") {
        assert.deepEqual(JSON.parse(String(init.body)), { id: entry.id });
        return Response.json({ entry: result, published: true });
      }
      assert.equal(input, catalogPath + "/update");
      assert.deepEqual(JSON.parse(String(init.body)), {
        id: entry.id,
        sha256: verified.sha256,
      });
      return new Response(Buffer.from(nextPackage.bytes));
    },
  );
  const offer = await checkCatalogUpdate(entry, signal);
  assert.deepEqual(offer, { ...verified, published: true });
  const next = await previewFromCatalog(offer, true, signal);
  assert.equal(next.version, verified.version);
  assert.equal(next.source, "catalog");
  for (const patch of [
    { name: "另一个插件" },
    { id: "another" },
    { file: "elsewhere.mspkg" },
    { bytes: 0 },
    { sha256: "untrusted" },
    { version: "1.0.0-rc", file: entry.id + "-1.0.0-rc.mspkg" },
  ]) {
    result = { ...verified, ...patch };
    await assert.rejects(checkCatalogUpdate(entry, signal));
  }
});

test("an update binds the installed source, runtime and revision, and reports new access", async () => {
  const current: InstalledPluginRecord = {
    id: entry.id,
    manifest,
    source: "catalog",
    packageBytes: bytes,
    sha256,
    installedAt: 10,
    updatedAt: 12,
  };
  const target = { ...entry, source: "catalog", runtime: "module" } as const;
  const sourceUrl = ["https:", "", "plugins.invalid", "latest.mspkg"].join("/");
  const next = await packPluginPackage(
    {
      ...manifest,
      version: "1.10.0",
      permissions: ["records:read", "network"],
      network: { direct: [["https:", "", "stats.invalid", "v2/"].join("/")] },
    },
    { "index.js": new TextEncoder().encode("export default {}") },
  );
  const preview = await previewPackageBytes(next.bytes, "catalog");
  const review = reviewPluginUpdate(preview, target, current);
  assert.ok(review?.update && review.highPrivilege);
  assert.equal(review.update.version, entry.version);
  assert.deepEqual(review.update.addedPermissions, ["network"]);
  assert.deepEqual(review.update.addedDomains, ["stats.invalid"]);
  assert.equal(
    reviewPluginUpdate(
      await previewPackageBytes(bytes, "catalog"),
      target,
      current,
    ),
    undefined,
  );
  assert.ok(
    reviewPluginUpdate(
      { ...preview, source: "upload" },
      { ...target, source: "upload" },
      { ...current, source: "upload" },
    ),
  );
  assert.throws(
    () =>
      reviewPluginUpdate(
        { ...preview, source: "url", sourceUrl: sourceUrl + "/changed" },
        { ...target, source: "url", sourceUrl },
        { ...current, source: "url", sourceUrl },
      ),
    /来源/,
  );
  for (const patch of [
    { version: "0.9.0" },
    { version: "2.0.0-rc" },
    { version: target.version },
    { runtime: "sandbox" as const },
    { source: "url" as const },
    { manifest: { ...manifest, id: "other" } },
  ])
    assert.throws(() =>
      reviewPluginUpdate({ ...preview, ...patch }, target, current),
    );
  for (const modified of [
    undefined,
    { ...current, sha256: next.sha256 },
    { ...current, source: "upload" as const },
    { ...current, sourceUrl },
  ]) {
    assert.throws(() => reviewPluginUpdate(preview, target, modified), /变更/);
    assert.throws(
      () => requireRevision(modified, review.update!.previous),
      /变更/,
    );
  }
  assert.throws(
    () =>
      requireRevision({ ...current, updatedAt: 13 }, review.update!.previous),
    /变更/,
  );
});

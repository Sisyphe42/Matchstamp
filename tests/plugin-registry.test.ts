import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readBundle, examplePath } from "../scripts/plugin-catalog";
import {
  base64Decode,
  packPluginPackage,
  unpackPluginPackage,
  type GamePluginManifestV3,
} from "../sdk/v3";
import { adaptV2Plugin } from "../src/host/sandbox/adaptV2Plugin";
import { genericPlugin } from "../src/host/generic/plugin";
import {
  clearBuiltinRemoved,
  isBuiltinRemoved,
  markBuiltinRemoved,
} from "../src/host/registry/store";
import {
  approvalSignature,
  previewFromUrl,
  previewPackageBytes,
  revokePluginReadAccess,
  sanitizeSourceUrl,
} from "../src/host/registry/installers";
import { pluginServer } from "../server/pluginServer";
import type { Vault } from "../src/storage";

function emptyVault(): Vault {
  return { current: "p1", profiles: [], rev: 0 };
}

test("adaptV2Plugin wraps v2 sandbox plugins cleanly without mutating source", () => {
  const sample = readBundle(examplePath);
  const adapted = adaptV2Plugin(sample);
  assert.equal(adapted.manifest.apiVersion, 3);
  assert.equal(adapted.manifest.runtime, "sandbox");
  assert.equal(adapted.manifest.id, sample.id);
  assert.equal(adapted.manifest.tabs?.length, sample.tabs?.length);
  assert.ok(adapted.onboarding?.courses?.[0]?.lessons.length);
  assert.equal(genericPlugin.manifest.id, "generic");
  assert.equal(genericPlugin.manifest.runtime, "module");
});

test("removedBuiltins toggles deterministically for 2B uninstall and reinstall", () => {
  const db = emptyVault();
  assert.equal(isBuiltinRemoved(db, "splatoon3"), false);
  markBuiltinRemoved(db, "splatoon3");
  assert.equal(isBuiltinRemoved(db, "splatoon3"), true);
  markBuiltinRemoved(db, "splatoon3");
  assert.deepEqual(db.pluginState?.removedBuiltins, ["splatoon3"]);
  clearBuiltinRemoved(db, "splatoon3");
  assert.equal(isBuiltinRemoved(db, "splatoon3"), false);
  assert.equal(db.pluginState, undefined);
});

test("previewPackageBytes flags module plugins as high privilege and extracts network domains", async () => {
  const manifest: GamePluginManifestV3 = {
    apiVersion: 3,
    id: "arena-pack",
    name: "竞技包",
    version: "1.2.3",
    runtime: "module",
    entry: "index.mjs",
    permissions: ["records:read", "network"],
    network: {
      direct: [["https:", "api.example.invalid"].join("//") + "/v1/"],
    },
  };
  const packed = await packPluginPackage(manifest, {
    "index.mjs": new TextEncoder().encode("export default {};"),
  });
  const preview = await previewPackageBytes(packed.bytes, "upload");
  assert.equal(preview.highPrivilege, true);
  assert.equal(preview.version, "1.2.3");
  assert.deepEqual(preview.networkDomains, ["api.example.invalid"]);
});

test("previewFromUrl rejects offline mode, plain remote HTTP and credentials", async () => {
  const httpsSample = ["https:", "example.invalid", "pkg.mspkg"].join("//");
  await assert.rejects(
    () => previewFromUrl(httpsSample, { localServer: false, webMode: false }),
    /离线单文件版/,
  );
  await assert.rejects(
    () =>
      previewFromUrl(["http:", "example.invalid", "pkg.mspkg"].join("//"), {
        localServer: true,
        webMode: false,
      }),
    /HTTPS/,
  );
  await assert.rejects(
    () =>
      previewFromUrl(
        ["https:", "user:pass@example.invalid", "pkg.mspkg"].join("//"),
        { localServer: true, webMode: false },
      ),
    /账号或密码/,
  );
});

async function startServer(
  fetcher: typeof fetch = fetch,
): Promise<{ server: Server; origin: string }> {
  const mw = pluginServer(fetcher);
  const server = createServer((req, res) => {
    mw(req, res, () => {
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return { server, origin: ["http:", `127.0.0.1:${address.port}`].join("//") };
}

test("pluginServer enforces loopback same-origin, supports dev-sync, fetch and bundle staging", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ms-plugin-srv-"));
  const manifest: GamePluginManifestV3 = {
    apiVersion: 3,
    id: "dev-game",
    name: "开发测试",
    version: "0.1.0",
    runtime: "module",
    entry: "index.mjs",
  };
  writeFileSync(join(dir, "plugin.json"), JSON.stringify(manifest));
  writeFileSync(join(dir, "index.mjs"), "export const ready = true;");
  const packed = await packPluginPackage(manifest, {
    "index.mjs": new TextEncoder().encode("export const ready = true;"),
  });

  const mockFetch = async () =>
    new Response(Buffer.from(packed.bytes), {
      status: 200,
      headers: { "Content-Type": "application/octet-stream" },
    });

  const { server, origin } = await startServer(mockFetch as typeof fetch);
  t.after(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  // Foreign origin rejected.
  const denied = await fetch(origin + "/__matchstamp/plugins/dev-sync", {
    method: "POST",
    headers: {
      Origin: ["https:", "evil.invalid"].join("//"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ dir }),
  });
  assert.equal(denied.status, 403);

  // Valid dev-sync returns verified package.
  const synced = await fetch(origin + "/__matchstamp/plugins/dev-sync", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ dir }),
  });
  assert.equal(synced.status, 200);
  const syncData = (await synced.json()) as {
    ok: boolean;
    id: string;
    packageBase64: string;
    mtimeHash: string;
  };
  assert.equal(syncData.ok, true);
  assert.equal(syncData.id, "dev-game");
  assert.ok(syncData.mtimeHash.length === 64);
  const unpacked = await unpackPluginPackage(base64Decode(syncData.packageBase64));
  assert.equal(unpacked.manifest.id, "dev-game");

  // Valid fetch proxies HTTPS package.
  const fetched = await fetch(origin + "/__matchstamp/plugins/fetch", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      url: ["https:", "plugins.example.invalid", "dev-game.mspkg"].join("//"),
    }),
  });
  assert.equal(fetched.status, 200);
  const fetchData = (await fetched.json()) as { ok: boolean; sha256: string };
  assert.equal(fetchData.ok, true);
  assert.equal(fetchData.sha256, packed.sha256);

  // Staging rejects unsafe paths and serves valid entry JS.
  const badStage = await fetch(origin + "/__matchstamp/plugins/bundle/dev-game", {
    method: "PUT",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      sha256: packed.sha256,
      files: { "../escape.js": "YQ==" },
    }),
  });
  assert.equal(badStage.status, 400);

  const okStage = await fetch(origin + "/__matchstamp/plugins/bundle/dev-game", {
    method: "PUT",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      sha256: packed.sha256,
      files: { "index.mjs": Buffer.from("export const ok = 1;").toString("base64") },
    }),
  });
  assert.equal(okStage.status, 200);

  const script = await fetch(
    origin + `/__matchstamp/plugins/bundle/dev-game/${packed.sha256}/index.mjs`,
  );
  assert.equal(script.status, 200);
  assert.match(script.headers.get("content-type") ?? "", /text\/javascript/);
  assert.equal(await script.text(), "export const ok = 1;");

  // Wrong sha256 version returns 404.
  const staleScript = await fetch(
    origin +
      `/__matchstamp/plugins/bundle/dev-game/${"0".repeat(64)}/index.mjs`,
  );
  assert.equal(staleScript.status, 404);

  // Disallowed Sec-Fetch-Dest rejected.
  const badDest = await fetch(
    origin + `/__matchstamp/plugins/bundle/dev-game/${packed.sha256}/index.mjs`,
    { headers: { "Sec-Fetch-Dest": "document" } },
  );
  assert.equal(badDest.status, 403);

  // DELETE releases staged bundle.
  const deleted = await fetch(origin + "/__matchstamp/plugins/bundle/dev-game", {
    method: "DELETE",
    headers: { Origin: origin },
  });
  assert.equal(deleted.status, 200);
  const afterDelete = await fetch(
    origin + `/__matchstamp/plugins/bundle/dev-game/${packed.sha256}/index.mjs`,
  );
  assert.equal(afterDelete.status, 404);
});

test("sanitizeSourceUrl strips query/fragment and revokePluginReadAccess clears grants", () => {
  const raw = ["https:", "example.invalid", "plugins", "a.mspkg"].join("//") + "?token=secret#frag";
  assert.equal(
    sanitizeSourceUrl(raw),
    ["https:", "example.invalid", "plugins", "a.mspkg"].join("//"),
  );
  const db: Vault = {
    current: "p1",
    profiles: [],
    rev: 1,
    plugins: {
      "g1": {
        active: "club",
        saved: {
          club: {
            game: {},
            profiles: {},
            personal: { p1: { read: true, state: '{"ok":1}' } },
          },
        },
      },
    },
  };
  revokePluginReadAccess(db, "club");
  assert.equal(db.plugins?.g1.saved.club.personal?.p1.read, undefined);
  assert.equal(db.plugins?.g1.saved.club.personal?.p1.state, '{"ok":1}');
});

test("directory consent includes routes and credential use even on the same domain", () => {
  const origin = ["https:", "example.invalid"].join("//");
  const proxy = { id: "feed", method: "GET" as const, path: "/feed", upstream: origin + "/feed" };
  const site = { id: "account", label: "Account", origin, kind: "token" as const };
  const manifest: GamePluginManifestV3 = {
    apiVersion: 3,
    id: "sample",
    name: "Sample",
    runtime: "module",
    version: "1.0.0",
    entry: "index.js",
    permissions: ["network", "credentials"],
    network: { direct: [origin + "/v1/"], proxy: [proxy], credentials: [site] },
  };
  const dir = "path:D:/dev/a";
  const base = approvalSignature(manifest, dir);
  assert.notEqual(base, approvalSignature(manifest, "path:D:/dev/b"));
  assert.equal(base, approvalSignature({
    ...manifest, version: "1.0.1", permissions: ["credentials", "network"],
    network: { ...manifest.network, credentials: [{ ...site, label: "账号" }] },
  }, dir));
  for (const change of [
    { id: "another" },
    { runtime: "sandbox" },
    { permissions: ["network", "credentials", "state:write"] },
    { network: { ...manifest.network, direct: [origin + "/v2/"] } },
    { network: { ...manifest.network, proxy: [{ ...proxy, method: "POST" }] } },
    { network: { ...manifest.network, proxy: [{ ...proxy, upstream: origin + "/other" }] } },
    { network: { ...manifest.network, credentials: [{ ...site, kind: "api-key" }] } },
  ] satisfies Partial<GamePluginManifestV3>[])
    assert.notEqual(base, approvalSignature({ ...manifest, ...change }, dir));
});

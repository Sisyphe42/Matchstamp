import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { privateAddress, BrowserAccess } from "../mcp/browser-access";
import { createRuntimeServer, host, originFor } from "../mcp/server";
import { browserAccessPath, type BrowserStatus } from "../src/browserProtocol";
import { runtimePath } from "../src/runtime/address";

async function listen(server: Server) {
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return address.port;
}

async function freePort() {
  const server = createServer();
  const port = await listen(server);
  server.close();
  await once(server, "close");
  return port;
}

test("LAN only lists local IPv4 interfaces including shared addresses", () => {
  for (const value of [
    "10.0.0.5",
    "192.168.0.2",
    "172.16.0.1",
    "172.31.1.1",
    "100.64.0.1",
    "100.127.12.3",
    "169.254.0.1",
  ])
    assert.ok(privateAddress(value), value);
  for (const value of [
    "127.0.0.1",
    "0.0.0.0",
    "example.invalid",
    "8.8.8.8",
    "172.15.0.1",
    "172.32.0.1",
    "100.128.0.0",
    "10.0.0.256",
    "::1",
  ])
    assert.ok(!privateAddress(value), value);
});

test("browser access is closed by default and cannot reach desktop privileges", async (t) => {
  const port = await freePort();
  const root = await mkdtemp(join(tmpdir(), "browser-access-"));
  const alias = process.platform !== "darwin" ? ["127.0.0.2"] : [];
  const source = { entries: [] };
  const access = new BrowserAccess(
    port,
    root,
    Buffer.from("browser"),
    source,
    () => alias,
  );
  const runtime = createRuntimeServer(
    Buffer.from("desktop"),
    source,
    undefined,
    fetch,
    access,
  );
  t.after(async () => {
    runtime.stop();
    await rm(root, { recursive: true, force: true });
  });
  runtime.server.listen(port, host);
  await once(runtime.server, "listening");
  await access.restore();
  const origin = originFor(port);
  const rootURL = origin + "/";
  async function signIn(url: string) {
    const res = await fetch(url, { redirect: "manual" });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "/");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    assert.match(res.headers.get("set-cookie")!, /HttpOnly; SameSite=Strict/);
    return res.headers.get("set-cookie")!.split(";")[0];
  }
  const session = await signIn(access.windowURL());
  const manage = (body: unknown, cookie = session, from = origin) =>
    fetch(origin + browserAccessPath, {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: from, cookie },
      body: JSON.stringify(body),
    });
  const read = async (body: unknown = { action: "read" }) => {
    const response = await manage(body);
    assert.equal(response.status, 200);
    return (await response.json()) as BrowserStatus;
  };
  const apply = (mode: string, port: number) =>
    read({ action: "apply", mode, port });
  assert.equal((await fetch(rootURL)).status, 403);
  assert.equal((await fetch(origin + "/mcp")).status, 404);
  assert.equal(
    await (await fetch(rootURL, { headers: { cookie: session } })).text(),
    "desktop",
  );
  assert.equal((await manage({ action: "read" }, "")).status, 403);
  assert.equal((await manage({ action: "read" }, session, "null")).status, 403);
  assert.deepEqual((await read()).links, []);
  for (const body of [
    { action: "apply", port: 0, mode: "lan" },
    { action: "apply", port: 65536, mode: "local" },
    { action: "apply", port, mode: "all" },
    { action: "rotate", key: "fake" },
  ])
    assert.equal((await manage(body)).status, 400);
  const local = await apply("local", port);
  assert.equal(local.links.length, 1);
  const [link] = local.links;
  assert.ok(link.startsWith(rootURL + "?k="));
  assert.equal((await fetch(link + "&extra=1")).status, 403);
  assert.equal(
    (await fetch(link, { headers: { origin: "null" } })).status,
    403,
  );
  const cookie = await signIn(link);
  assert.equal(
    await (await fetch(rootURL, { headers: { cookie } })).text(),
    "browser",
  );
  for (const path of [
    browserAccessPath,
    "/__matchstamp/ai",
    "/__matchstamp/plugins/dev-sync",
    "/__matchstamp/updates/install",
    "/__matchstamp/plugins/bundle/test",
  ]) {
    assert.equal(
      (
        await fetch(origin + path, {
          method: "POST",
          headers: { origin, cookie },
        })
      ).status,
      404,
    );
  }
  const ws = new WebSocket(origin.replace("http:", "ws:") + runtimePath, {
    origin,
    headers: { cookie },
  });
  const [error] = await once(ws, "error");
  assert.ok(error);
  const rotated = await read({ action: "rotate" });
  assert.notEqual(rotated.links[0], link);
  assert.equal((await fetch(link)).status, 403);
  assert.equal((await fetch(rootURL, { headers: { cookie } })).status, 403);
  const blocker = createServer();
  const taken = await listen(blocker);
  try {
    assert.equal(
      (await manage({ action: "apply", mode: "local", port: taken })).status,
      503,
    );
    assert.deepEqual(await read(), rotated);
  } finally {
    blocker.close();
  }
  const custom = await freePort();
  const lan = await apply("lan", custom);
  assert.equal(lan.links.length, 1 + alias.length);
  for (const url of lan.links) {
    const token = await signIn(url);
    const address = new URL(url).origin;
    assert.equal(
      await (await fetch(address, { headers: { cookie: token } })).text(),
      "browser",
    );
    assert.equal(
      (await fetch(address + "/mcp", { headers: { cookie: token } })).status,
      404,
    );
    assert.equal(
      (await fetch(address + browserAccessPath, { headers: { cookie: token } }))
        .status,
      404,
    );
  }
  assert.equal((await fetch(rotated.links[0])).status, 403);
  const data = JSON.parse(
    await readFile(join(root, "browser-access.json"), "utf8"),
  );
  assert.deepEqual(data, { mode: "lan", port: custom });
  access.stop();
  await access.restore();
  const after = await read();
  assert.equal(after.mode, "lan");
  assert.equal(after.port, custom);
  assert.notEqual(lan.links[0], after.links[0]);
  assert.equal((await fetch(lan.links[0])).status, 403);
  await apply("off", custom);
  await assert.rejects(fetch(after.links[0]));
  assert.deepEqual((await read()).links, []);
  assert.equal(
    await (await fetch(origin, { headers: { cookie: session } })).text(),
    "desktop",
  );
});

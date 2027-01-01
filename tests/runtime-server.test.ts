import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { WebSocket } from "ws";
import type { IncomingMessage } from "node:http";
import packageInfo from "../package.json" with { type: "json" };
import { localRequest } from "../mcp/endpoint";
import { createRuntimeServer, host, originFor } from "../mcp/server";
import { actions } from "../src/runtime/protocol";
import { runtimePath } from "../src/runtime/address";

test("frontend MCP restricts upgrades to the current loopback host, port and origin", () => {
  function allowed(
    name: string,
    remoteAddress = "127.0.0.1",
    origin = name,
    localPort = 5173,
  ) {
    return localRequest(
      {
        socket: { localPort, remoteAddress },
        headers: { host: name, origin: ["http:", "", origin].join("/") },
      } as IncomingMessage,
      true,
      true,
    );
  }
  assert.ok(allowed("localhost:5173", "::1"));
  assert.ok(allowed("[::1]:5173", "::1"));
  assert.ok(allowed("127.0.0.1:5173", "::ffff:127.0.0.1"));
  assert.ok(!allowed("127.0.0.1:5173", "192.0.2.1"));
  assert.ok(!allowed("other.localhost:5173"));
  assert.ok(!allowed("localhost:5173", "::1", "127.0.0.1:5173"));
  assert.ok(!allowed("localhost:4173"));
});

test("lightweight mode releases staged modules until the window loads them again", async (t) => {
  const { server, stop, releaseBundles } = createRuntimeServer(Buffer.from("app"));
  t.after(stop);
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = originFor(address.port);
  const path = origin + "/__matchstamp/plugins/bundle/sample";
  const sha256 = "1".repeat(64);
  const script = path + "/" + sha256 + "/main.js";
  const stage = () => fetch(path, {
    method: "PUT",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ sha256, files: { "main.js": "YQ==" } }),
  });
  assert.equal((await stage()).status, 200);
  assert.equal(await (await fetch(script)).text(), "a");
  releaseBundles();
  assert.equal((await fetch(script)).status, 404);
  assert.equal((await fetch(origin)).status, 200);
  assert.equal((await stage()).status, 200);
  assert.equal(await (await fetch(script)).text(), "a");
});

test("one loopback port serves the UI and isolates MCP sessions by browser grant", async (t) => {
  const { server, stop } = createRuntimeServer(
    Buffer.from("<p>Matchstamp</p>"),
  );
  t.after(stop);
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = originFor(address.port);
  const url = new URL("/mcp", origin);
  const endpoint = new URL(runtimePath, origin);
  endpoint.protocol = "ws:";
  const home = await fetch(origin);
  assert.equal(await home.text(), "<p>Matchstamp</p>");
  assert.equal(home.headers.get("x-frame-options"), "DENY");
  for (const path of [
    "/.env",
    "/package.json",
    "/video-lab/",
    "/mcp?token=hidden",
  ])
    assert.equal((await fetch(origin + path)).status, 404);
  assert.equal((await fetch(url)).status, 404);
  assert.equal((await fetch(url, { headers: { origin: "null" } })).status, 403);
  for (const bad of [undefined, "null", originFor(address.port + 1)]) {
    const denied = new WebSocket(endpoint, { origin: bad });
    await assert.rejects(once(denied, "open"));
  }

  async function pair(label: string) {
    const ws = new WebSocket(endpoint, { origin });
    const [raw] = await once(ws, "message");
    const ready = JSON.parse(raw.toString());
    assert.equal(ready.kind, "ready");
    const headers = { authorization: "Bearer " + ready.token };
    const client = new Client({ name: "matchstamp-test", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(url, {
      requestInit: { headers },
    });
    let requests = 0;
    ws.on("message", (message) => {
      const { id, action, args } = JSON.parse(message.toString());
      requests++;
      ws.send(
        JSON.stringify(
          action === "open"
            ? { id, error: "缺少页面权限" }
            : { id, data: { label, action, args } },
        ),
      );
    });
    await client.connect(transport);
    t.after(() => client.close());
    assert.equal(client.getServerVersion()?.version, packageInfo.version);
    return { headers, client, ws, count: () => requests };
  }
  const a = await pair("one");
  assert.equal((await fetch(url)).status, 401);
  const b = await pair("two");
  const listing = await a.client.listTools();
  assert.deepEqual(
    listing.tools.map((x) => x.name).sort(),
    actions.map((x) => "matchstamp_" + x).sort(),
  );
  const request = { name: "matchstamp_list_records", arguments: {} };
  const sample = (label: string) => ({
    label,
    action: "list_records",
    args: { kind: "battle", limit: 20, offset: 0 },
  });
  const first = await a.client.callTool(request);
  assert.deepEqual(first.structuredContent, sample("one"));
  assert.deepEqual(
    (await b.client.callTool(request)).structuredContent,
    sample("two"),
  );
  assert.equal(
    (await a.client.callTool({ ...request, arguments: { limit: 0 } })).isError,
    true,
  );
  assert.equal(a.count(), 1);
  const marker = { handle: crypto.randomUUID(), version: crypto.randomUUID() };
  for (const [name, args] of [
    ["update_highlight", marker],
    ["update_bookmark", { ...marker, time: 8, end: 8 }],
    ["update_highlight", { ...marker, start: 4, end: 2 }],
    ["list_highlights", { from: 7, to: 5 }],
    [
      "get_video_analysis",
      { handle: marker.handle, section: "saved", eventKind: "kill" },
    ],
    ["get_video_analysis", { handle: marker.handle, from: 7, to: 3 }],
    [
      "set_highlight_reel",
      { version: marker.version, handles: [marker.handle, marker.handle] },
    ],
    [
      "suggest_highlight",
      {
        handle: marker.handle,
        key: crypto.randomUUID(),
        title: "片段",
        reason: "事件",
        start: 2,
        end: 4,
        time: 4,
      },
    ],
    [
      "suggest_highlight",
      {
        handle: crypto.randomUUID(),
        key: crypto.randomUUID(),
        title: "测试",
        reason: "测试",
        start: 1,
        end: 3,
        state: "accepted",
      },
    ],
    [
      "update_bookmark",
      { handle: crypto.randomUUID(), version: "stale", time: 1 },
    ],
    ["list_highlights", { profileId: crypto.randomUUID() }],
    ["get_video_analysis", { handle: crypto.randomUUID(), section: "private" }],
    [
      "set_highlight_reel",
      { version: crypto.randomUUID(), handles: ["invalid"] },
    ],
  ] as const)
    assert.equal(
      (await a.client.callTool({ name: "matchstamp_" + name, arguments: args }))
        .isError,
      true,
    );
  assert.equal(a.count(), 1);
  const error = await a.client.callTool({
    name: "matchstamp_open",
    arguments: { target: "home" },
  });
  assert.equal(error.isError, true);
  assert.equal(
    (
      await fetch(url, {
        headers: { ...a.headers, origin: originFor(address.port + 1) },
      })
    ).status,
    403,
  );
  const response = await fetch(url, {
    method: "POST",
    headers: {
      ...a.headers,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "legacy", version: "1.0" },
      },
    }),
  });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /matchstamp-mcp-server/);
  const legacyHeaders = {
    ...a.headers,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-11-25",
  };
  const legacy = async (method: string, params: object) => {
    const res = await fetch(url, {
      method: "POST",
      headers: legacyHeaders,
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method, params }),
    });
    assert.equal(res.status, 200);
    return res.text();
  };
  assert.match(await legacy("tools/list", {}), /matchstamp_list_records/);
  assert.match(await legacy("tools/call", request), /"label":"one"/);
  const oldRequest = { ...request, name: "matchreel_list_records" };
  assert.match(await legacy("tools/call", oldRequest), /"label":"one"/);
  assert.deepEqual(
    (await b.client.callTool(oldRequest)).structuredContent,
    sample("two"),
  );
  const before = a.count();
  assert.equal(
    (await a.client.callTool({ ...oldRequest, arguments: { limit: 0 } }))
      .isError,
    true,
  );
  assert.equal(a.count(), before);
  assert.equal(
    (
      await fetch(url, {
        method: "POST",
        headers: legacyHeaders,
        body: "x".repeat(400 * 1024),
      })
    ).status,
    413,
  );
  a.ws.close();
  await once(a.ws, "close");
  assert.equal((await fetch(url, { headers: a.headers })).status, 401);
  assert.deepEqual(
    (await b.client.callTool(request)).structuredContent,
    sample("two"),
  );
  b.ws.close();
  await once(b.ws, "close");
  assert.equal((await fetch(url, { headers: b.headers })).status, 404);
});

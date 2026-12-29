import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { provider } from "../mcp/model";
import { createRuntimeServer, host, originFor } from "../mcp/server";
import { aiPath, connection, draft, type Evidence } from "../src/ai/protocol";

async function listen(server: Server) {
  server.listen(0, host);
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  return originFor(addr.port);
}

test("AI provider configuration rejects insecure or ambiguous destinations", async () => {
  const signal = new AbortController().signal;
  const base = originFor(8123);
  const config = { MATCHSTAMP_AI_MODEL: "test", MATCHSTAMP_AI_API_KEY: "test" };
  for (const url of [
    undefined,
    base.replace(host, "example.invalid"),
    base.replace(host, "127.0.0.1.example.invalid"),
    base.replace(host, "user@" + host),
    base + "?access=bad",
    base + "#fragment",
    base.replace("http:", "ftp:"),
  ])
    await assert.rejects(
      provider({ ...config, MATCHSTAMP_AI_BASE_URL: url }, signal),
    );
  const ok = await provider(
    { ...config, MATCHSTAMP_AI_BASE_URL: base + "/v1/" },
    signal,
  );
  assert.equal(ok.endpoint.pathname, "/v1/chat/completions");
  assert.equal(ok.vision, false);
});

test("same-origin AI sessions constrain destination, input, output and cancellation", async (t) => {
  const secret = crypto.randomUUID();
  const calls: {
    model: string;
    messages: { role: string; content: unknown }[];
  }[] = [];
  let status = 200;
  let output = "下一局先观察队友的位置。";
  const events = new EventEmitter();
  const started = once(events, "start");
  const cancelled = once(events, "cancel");
  const model = createServer(async (req, res) => {
    assert.equal(req.url, "/v1/chat/completions");
    assert.equal(req.headers.authorization, "Bearer " + secret);
    const chunks = [];
    for await (const data of req) chunks.push(data);
    calls.push(JSON.parse(Buffer.concat(chunks).toString()));
    if (!status) {
      events.emit("start");
      res.on("close", () => events.emit("cancel"));
      return;
    }
    res.writeHead(status, { Location: "/never" });
    res.end(
      JSON.stringify({
        debug: secret,
        choices: [{ message: { content: output }, finish_reason: "stop" }],
      }),
    );
  });
  t.after(() => {
    model.closeAllConnections();
    model.close();
  });
  const base = await listen(model);
  const dir = await mkdtemp(join(tmpdir(), "matchstamp-settings-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = {
    MATCHSTAMP_AI_SETTINGS_DIR: dir,
    MATCHSTAMP_AI_MODE: "openai",
    MATCHSTAMP_AI_BASE_URL: base + "/v1",
    MATCHSTAMP_AI_MODEL: "fake-local",
    MATCHSTAMP_AI_API_KEY: secret,
    MATCHSTAMP_AI_VISION: "1",
  };
  const original = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const key of Object.keys(env)) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });
  const { server, stop } = createRuntimeServer(Buffer.from("app"));
  t.after(stop);
  const origin = await listen(server);
  const headers = {
    origin,
    "x-matchstamp-ai": "1",
    "content-type": "application/json",
  };
  const send = (body: unknown, fields: Record<string, string> = headers) =>
    fetch(origin + aiPath, {
      method: "POST",
      headers: fields,
      body: JSON.stringify(body),
    });
  const connect = { action: "connect" };
  const invalidHeaders: Record<string, string>[] = [
    { origin },
    { ...headers, origin: base },
    { ...headers, origin: "null" },
    { ...headers, authorization: "Bearer unrelated" },
    { "x-matchstamp-ai": "1" },
  ];
  for (const invalid of invalidHeaders)
    assert.equal((await send(connect, invalid)).status, 403);
  assert.equal(
    (await send(connect, { ...headers, "content-type": "text/plain" })).status,
    415,
  );
  assert.equal((await send({ ...connect, endpoint: base })).status, 400);
  const response = await send(connect);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const info = connection.parse(await response.json());
  assert.ok(info.local && info.vision);
  assert.equal(info.host, new URL(base).host);
  assert.equal(info.model, env.MATCHSTAMP_AI_MODEL);
  assert.equal((await fetch(origin + "/mcp")).status, 404);
  const evidence: Evidence = {
    game: "测试游戏",
    kind: "video",
    facts: ["录像位置 4 秒"],
    focus: "回顾这个片段",
    images: ["/9j/2Q=="],
  };
  const data = { action: "draft", session: info.session, evidence };
  for (const bad of [
    { ...data, model: "other" },
    { ...data, evidence: { ...evidence, profile: "private" } },
    { ...data, evidence: { ...evidence, images: ["file"] } },
    { ...data, evidence: { ...evidence, kind: "battle" } },
    {
      ...data,
      evidence: { ...evidence, images: Array(4).fill(evidence.images[0]) },
    },
  ])
    assert.equal((await send(bad)).status, 400);
  assert.equal(calls.length, 0);
  const ok = await send(data);
  assert.deepEqual(draft.parse(await ok.json()), { text: output });
  assert.equal(calls[0].model, info.model);
  assert.deepEqual(
    calls[0].messages.map((m) => m.role),
    ["system", "user"],
  );
  const sent = JSON.stringify(calls[0]);
  assert.ok(sent.includes("data:image/jpeg;base64,/9j/2Q=="));
  assert.ok(!sent.includes(info.session) && !sent.includes(secret));
  for (const code of [301, 401, 429, 500, 200]) {
    status = code;
    output = secret;
    const error = await send(data);
    assert.equal(error.status, code === 429 ? 429 : 502);
    assert.ok(!(await error.text()).includes(secret));
  }
  status = 0;
  const pending = send(data);
  await started;
  assert.equal((await send(data)).status, 429);
  assert.equal(
    (await send({ action: "disconnect", session: info.session })).status,
    200,
  );
  assert.equal((await pending).status, 409);
  await cancelled;
  assert.equal((await send(data)).status, 409);
  process.env.MATCHSTAMP_AI_VISION = "0";
  const textOnly = connection.parse(await (await send(connect)).json());
  assert.equal(
    (await send({ ...data, session: textOnly.session })).status,
    400,
  );
  assert.equal(calls.length, 7);
});

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRuntimeServer, host, originFor } from "../mcp/server";
import { canRemember, protectKey } from "../mcp/credentials";
import { aiPath, connection, request } from "../src/ai/protocol";
import { preferences } from "../src/ai/settings";
import { previewSettings, settingsFile } from "../src/ai/transfer";
import { openSettings, sealSettings } from "../mcp/settings-file";

async function listen(server: Server) {
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return originFor(address.port);
}

test(
  "a legacy compatible configuration keeps its DPAPI credential after a mode change",
  { skip: !canRemember },
  async (t) => {
    const { post, dir, base, keys, calls } = await fixture(t);
    const revision = crypto.randomUUID();
    const sealed = await protectKey("Protect", keys[1], base);
    await writeFile(
      join(dir, "ai.json"),
      JSON.stringify({
        revision,
        kind: "compatible",
        ollama: { base: originFor(11434), model: "" },
        compatible: {
          base,
          model: "legacy",
          vision: true,
          credential: { kind: "protected", sealed },
        },
      }),
    );
    const read = preferences.parse(await post({ action: "get_settings" }));
    assert.equal(read.compatible.key, "protected");
    assert.equal(read.responses.key, "none");
    assert.equal(read.anthropic.key, "none");
    const selected = preferences.parse(
      await post({
        action: "save_settings",
        revision,
        choice: {
          kind: "responses",
          base,
          model: "another",
          vision: false,
          key: { action: "clear" },
        },
      }),
    );
    await post({
      action: "list_models",
      revision: selected.revision,
      choice: { kind: "compatible", base, key: { action: "keep" } },
    });
    assert.equal(calls[0].key, "Bearer " + keys[1]);
    await post(
      {
        action: "list_models",
        revision: selected.revision,
        choice: { kind: "responses", base, key: { action: "keep" } },
      },
      400,
    );
    assert.equal(calls.length, 1);
    assert.equal(
      JSON.parse(await readFile(join(dir, "ai.json"), "utf8")).compatible
        .credential.sealed,
      sealed,
    );
  },
);

test("environment credentials follow only the explicitly selected API protocol", async (t) => {
  const { post, keys, base, calls } = await fixture(t);
  for (const kind of ["responses", "anthropic"] as const) {
    process.env.MATCHSTAMP_AI_MODE = kind;
    const view = preferences.parse(await post({ action: "get_settings" }));
    assert.equal(view.kind, kind);
    assert.equal(view[kind].key, "environment");
    assert.equal(view.compatible.key, "none");
    await post({
      action: "list_models",
      revision: null,
      choice: { kind, base, key: { action: "keep" } },
    });
    const call = calls.at(-1)!;
    assert.equal(
      call.key,
      kind === "responses" ? "Bearer " + keys[0] : undefined,
    );
    assert.equal(call.apiKey, kind === "anthropic" ? keys[0] : undefined);
  }
});

test("plain settings exports omit secrets and imports respect complete API roots", async (t) => {
  const { post, base, keys, dir, calls } = await fixture(t);
  const fileRequest = {
    action: "export_settings",
    revision: null,
    options: { includeKeys: false },
  };
  await post(fileRequest, 400);
  const save = async (revision: string | null, kind: string, key: object) =>
    preferences.parse(
      await post({
        action: "save_settings",
        revision,
        choice: { kind, base, key, model: "b", vision: false },
      }),
    );
  const env = await save(null, "compatible", { action: "keep" });
  const temp = await save(env.revision, "anthropic", {
    action: "replace",
    value: keys[1],
    remember: false,
  });
  const revision = temp.revision;
  const file = settingsFile.parse(await post({ ...fileRequest, revision }));
  assert.ok(!file.encrypted);
  assert.doesNotMatch(
    JSON.stringify(file),
    /credential|protected|temporary|environment|sealed|revision/,
  );
  assert.deepEqual(file.settings.compatible, {
    base,
    model: "b",
    vision: false,
  });
  assert.equal(file.settings.responses, undefined);
  await post(
    {
      ...fileRequest,
      revision,
      options: { includeKeys: true, password: crypto.randomUUID() },
    },
    400,
  );
  const data = { action: "import_settings", revision, file };
  await post(
    {
      ...data,
      file: {
        ...file,
        settings: {
          ...file.settings,
          compatible: {
            ...file.settings.compatible,
            credential: { kind: "environment" },
          },
        },
      },
    },
    400,
  );
  const incoming = {
    ...file,
    settings: {
      ...file.settings,
      compatible: { ...file.settings.compatible, base: base + "/new" },
    },
  };
  const preview = previewSettings.parse(
    await post({ ...data, action: "preview_settings", file: incoming }),
  );
  assert.deepEqual(preview.retained, ["anthropic"]);
  assert.deepEqual(preview.removed, ["compatible"]);
  assert.deepEqual(preview.included, []);
  assert.equal((await post({ action: "get_settings" })).revision, revision);
  const next = preferences.parse(await post({ ...data, file: incoming }));
  assert.equal(next.compatible.key, "none");
  assert.equal(next.anthropic.key, "temporary");
  await post(data, 409);
  const contents = await readFile(join(dir, "ai.json"), "utf8");
  for (const key of keys) assert.ok(!contents.includes(key));
  assert.equal(calls.length, 0);
});

test("portable model files authenticate the whole payload and randomize each export", async () => {
  const password = crypto.randomUUID();
  const secret = crypto.randomUUID();
  const data = {
    settings: {
      kind: "responses" as const,
      ollama: { base: originFor(11434), model: "" },
      responses: { base: originFor(1234), model: "test", vision: true },
    },
    keys: { responses: secret },
  };
  const file = await sealSettings(data, password);
  assert.ok(file.encrypted);
  assert.notDeepEqual(file, await sealSettings(data, password));
  assert.deepEqual(await openSettings(file, password), data);
  for (const field of ["salt", "iv", "tag", "ciphertext"] as const) {
    const bytes = Buffer.from(file[field], "base64");
    bytes[0] ^= 1;
    await assert.rejects(
      openSettings({ ...file, [field]: bytes.toString("base64") }, password),
      /口令/,
    );
  }
  const json = JSON.stringify(file);
  for (const value of [
    secret,
    password,
    originFor(1234),
    Buffer.from(secret).toString("base64"),
  ])
    assert.ok(!json.includes(value));
});

test(
  "password-protected keys restore into local software storage only after validation",
  { skip: !canRemember },
  async (t) => {
    const { post, base, keys, dir, calls, start } = await fixture(t);
    const password = crypto.randomUUID();
    keys.push(password);
    const choice = {
      kind: "responses",
      base,
      model: "from-file",
      vision: true,
      key: { action: "replace", value: keys[1], remember: true },
    };
    const saved = preferences.parse(
      await post({ action: "save_settings", revision: null, choice }),
    );
    const { revision } = saved;
    const readDisk = () => readFile(join(dir, "ai.json"), "utf8");
    const original = await readDisk();
    const action = "export_settings";
    await post({ action, revision, options: { includeKeys: true } }, 400);
    await post(
      { action, revision, options: { includeKeys: true, password: "short" } },
      400,
    );
    const file = settingsFile.parse(
      await post({
        action,
        revision,
        options: { includeKeys: true, password },
      }),
    );
    assert.ok(file.encrypted);
    await post({ action: "reset_settings", revision });
    const data = { action: "import_settings", file, revision: null, password };
    await post({ ...data, password: crypto.randomUUID() }, 400);
    await post({ ...data, password: undefined }, 400);
    assert.deepEqual(await readdir(dir), []);
    const review = previewSettings.parse(
      await post({ ...data, action: "preview_settings" }),
    );
    assert.deepEqual(review.included, ["responses"]);
    assert.equal(review.settings.responses?.base, base);
    assert.deepEqual(await readdir(dir), []);
    const restored = preferences.parse(await post(data));
    assert.equal(restored.responses.key, "protected");
    assert.equal(restored.kind, "responses");
    const current = await readDisk();
    assert.notEqual(
      JSON.parse(current).responses.credential.sealed,
      JSON.parse(original).responses.credential.sealed,
    );
    for (const key of keys) assert.ok(!current.includes(key));
    const restarted = await start();
    await restarted({
      action: "list_models",
      revision: restored.revision,
      choice: { kind: "responses", base, key: { action: "keep" } },
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].key, "Bearer " + keys[1]);
  },
);

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "matchstamp-models-"));
  const keys = [crypto.randomUUID(), crypto.randomUUID()];
  const calls: {
    path: string;
    key?: string;
    apiKey?: string | string[];
    version?: string | string[];
    body: string;
  }[] = [];
  const upstream = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    calls.push({
      path: req.url!,
      key: req.headers.authorization,
      apiKey: req.headers["x-api-key"],
      version: req.headers["anthropic-version"],
      body,
    });
    function json(value: unknown) {
      res.end(JSON.stringify(value));
    }
    switch (req.url) {
      case "/api/tags":
        return json({
          models: ["local", "text", "test:cloud", "remote", "embedding"].map(
            (name) => ({ name, size: 3000000 }),
          ),
        });
      case "/api/show": {
        const { model } = JSON.parse(body);
        return json({
          remote_model: model === "remote" ? "remote" : undefined,
          capabilities:
            model === "embedding"
              ? ["embedding"]
              : model === "text"
                ? ["completion"]
                : ["completion", "vision"],
        });
      }
      case "/v1/models":
        return json({
          data: [
            "a",
            "b",
            "a",
            req.headers.authorization?.slice(7) ?? "",
            "invalid model",
          ].map((id) => ({ id })),
        });
      case "/v1/chat/completions":
        return json({ choices: [{ message: { content: "OK" } }] });
      case "/v1/responses":
        return json({
          status: body.includes("truncated") ? "incomplete" : "completed",
          output: [
            {
              type: "reasoning",
              content: [{ type: "output_text", text: "hidden" }],
            },
            {
              type: "message",
              role: "assistant",
              status: "completed",
              content: [
                { type: "output_text", text: "one" },
                { type: "output_text", text: "two" },
              ],
            },
          ],
        });
      case "/v1/messages":
        return json({
          stop_reason: body.includes("truncated") ? "max_tokens" : "end_turn",
          content: [
            { type: "thinking", thinking: "hidden" },
            { type: "text", text: "one" },
            { type: "text", text: "two" },
          ],
        });
      default:
        res.writeHead(404);
        res.end();
    }
  });
  const origin = await listen(upstream);
  const base = origin + "/v1";
  const env = {
    MATCHSTAMP_AI_MODE: "openai",
    MATCHSTAMP_AI_SETTINGS_DIR: dir,
    MATCHSTAMP_AI_BASE_URL: base,
    MATCHSTAMP_AI_MODEL: "a",
    MATCHSTAMP_AI_API_KEY: keys[0],
    MATCHSTAMP_AI_VISION: "0",
  };
  const original = { ...process.env };
  Object.assign(process.env, env);
  t.after(async () => {
    upstream.closeAllConnections();
    upstream.close();
    for (const k of Object.keys(env)) {
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
    }
    await rm(dir, { recursive: true, force: true });
  });
  async function start() {
    const { server, stop } = createRuntimeServer(Buffer.from("app"));
    t.after(stop);
    const app = await listen(server);
    return async (body: object, status = 200) => {
      const response = await fetch(app + aiPath, {
        method: "POST",
        headers: {
          origin: app,
          "Content-Type": "application/json",
          "X-Matchstamp-AI": "1",
        },
        body: JSON.stringify(body),
      });
      const raw = await response.text();
      for (const key of keys)
        assert.ok(!raw.includes(key), "response contained a credential");
      assert.equal(response.status, status, raw);
      return JSON.parse(raw);
    };
  }
  return { dir, keys, calls, origin, base, start, post: await start() };
}

test("only explicit settings actions accept provider addresses and scoped keys", () => {
  const origin = originFor(8100);
  const choice = { kind: "compatible", base: origin, key: { action: "clear" } };
  const list = { action: "list_models", revision: null, choice };
  assert.ok(request.safeParse(list).success);
  for (const base of [
    origin.replace(host, "example.invalid"),
    origin + "/?token=a",
    origin + "#part",
    origin.replace(host, "bad@" + host),
  ]) {
    assert.ok(
      !request.safeParse({ ...list, choice: { ...choice, base } }).success,
    );
  }
  assert.ok(
    !request.safeParse({
      ...list,
      choice: { kind: "ollama", base: origin + "/v1" },
    }).success,
  );
  assert.ok(!request.safeParse({ action: "connect", choice }).success);
  assert.ok(
    !request.safeParse({ ...list, choice: { ...choice, headers: {} } }).success,
  );
});

test("server defaults, destination binding, revision checks and revocation", async (t) => {
  const { post, calls, base, keys, dir } = await fixture(t);
  const first = preferences.parse(await post({ action: "get_settings" }));
  assert.equal(first.compatible.key, "environment");
  assert.equal(first.revision, null);
  assert.equal(calls.length, 0);
  const { session } = connection.parse(await post({ action: "connect" }));
  const api = { kind: "compatible", base: base + "/", key: { action: "keep" } };
  const list = { action: "list_models", revision: null, choice: api };
  assert.deepEqual(await post(list), { models: ["a", "b"] });
  assert.equal(calls[0].key, "Bearer " + keys[0]);
  assert.equal(calls[0].body, "");
  await post({ ...list, choice: { ...api, base: base + "/other" } }, 400);
  assert.equal(calls.length, 1);
  const choice = { ...api, vision: true, model: "b" };
  const draft = { action: "save_settings", revision: null, choice };
  const saved = preferences.parse(await post(draft));
  await post(draft, 409);
  assert.equal(saved.compatible.key, "environment");
  assert.equal(saved.compatible.model, "b");
  assert.ok(saved.revision);
  await post(
    {
      action: "draft",
      session,
      evidence: {
        kind: "battle",
        game: "x",
        facts: ["x"],
        focus: "x",
        images: [],
      },
    },
    409,
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(
    await post({ ...draft, action: "test_model", revision: saved.revision }),
    { model: "b", vision: true },
  );
  assert.equal(calls.at(-1)?.key, "Bearer " + keys[0]);
  assert.deepEqual(JSON.parse(calls.at(-1)!.body).messages, [
    { role: "user", content: "请只回复 OK。" },
  ]);
  const clear = preferences.parse(
    await post({
      ...draft,
      revision: saved.revision,
      choice: { ...choice, key: { action: "clear" } },
    }),
  );
  assert.equal(clear.compatible.key, "none");
  await post({ ...list, revision: clear.revision }, 400);
  const reset = preferences.parse(
    await post({ action: "reset_settings", revision: clear.revision }),
  );
  assert.deepEqual(reset, first);
  assert.deepEqual(await readdir(dir), []);
});

for (const remember of canRemember ? [false, true] : [false]) {
  test(
    remember
      ? "Windows protects saved keys across restarts"
      : "session-only keys expire without falling back to environment keys",
    async (t) => {
      const { post, base, dir, keys, start, calls, origin } = await fixture(t);
      const choice = {
        kind: "compatible",
        base,
        model: "b",
        vision: false,
        key: { action: "replace", value: keys[1], remember },
      };
      const save = { action: "save_settings", choice, revision: null };
      const first = preferences.parse(await post(save));
      assert.equal(first.compatible.key, remember ? "protected" : "temporary");
      const file = await readFile(join(dir, "ai.json"), "utf8");
      for (const secret of keys) {
        assert.ok(!file.includes(secret));
        assert.ok(!file.includes(Buffer.from(secret).toString("base64")));
      }
      const local = preferences.parse(
        await post({
          ...save,
          revision: first.revision,
          choice: { kind: "ollama", base: origin, model: "text" },
        }),
      );
      assert.equal(local.compatible.model, "b");
      const keep = { ...choice, key: { action: "keep" } };
      const restored = preferences.parse(
        await post({ ...save, revision: local.revision, choice: keep }),
      );
      const list = {
        action: "list_models",
        revision: restored.revision,
        choice: { kind: "compatible", base, key: keep.key },
      };
      await post(list);
      assert.equal(calls.at(-1)?.key, "Bearer " + keys[1]);
      await post(
        { ...list, choice: { ...list.choice, base: base + "/other" } },
        400,
      );
      const restarted = await start();
      const read = preferences.parse(
        await restarted({ action: "get_settings" }),
      );
      assert.equal(read.compatible.key, remember ? "protected" : "missing");
      await restarted(list, remember ? 200 : 400);
      await restarted({ action: "connect" }, remember ? 200 : 400);
      assert.equal(calls.length, remember ? 2 : 1);
      const clean = preferences.parse(
        await restarted({
          ...save,
          revision: restored.revision,
          choice: { ...choice, key: { action: "clear" } },
        }),
      );
      await restarted({
        ...list,
        revision: clean.revision,
        choice: { ...list.choice, key: { action: "clear" } },
      });
      assert.equal(calls.at(-1)?.key, undefined);
      assert.ok(
        !(await readFile(join(dir, "ai.json"), "utf8")).includes("sealed"),
      );
    },
  );
}

test("Ollama lists local names, validates capabilities and never inherits the API key", async (t) => {
  const { post, origin, calls } = await fixture(t);
  const choice = { kind: "ollama", base: origin };
  const models = await post({ action: "list_models", choice, revision: null });
  assert.deepEqual(models.models, ["local", "text", "remote", "embedding"]);
  for (const model of ["remote", "embedding", "missing"]) {
    await post(
      { action: "test_model", revision: null, choice: { ...choice, model } },
      502,
    );
  }
  assert.ok(!calls.some((c) => c.path.endsWith("completions")));
  await post({
    action: "save_settings",
    revision: null,
    choice: { ...choice, model: "text" },
  });
  const result = connection.parse(await post({ action: "connect" }));
  assert.equal(result.model, "text");
  assert.equal(result.vision, false);
  assert.ok(calls.every((c) => c.key === undefined));
});

test("three protocols on one gateway isolate credentials, text and images", async (t) => {
  const { base, calls, keys, post } = await fixture(t);
  const activeKeys = {
    compatible: keys[0],
    responses: keys[1],
    anthropic: crypto.randomUUID(),
  };
  keys.push(activeKeys.anthropic);
  let revision: string | null = null;
  for (const kind of [
    "responses",
    "anthropic",
    "compatible",
    "responses",
    "anthropic",
  ] as const) {
    const useStored = calls.some((c) =>
      c.path.endsWith(kind === "responses" ? "/responses" : "/messages"),
    );
    const key =
      kind === "compatible" || useStored
        ? { action: "keep" }
        : { action: "replace", value: activeKeys[kind], remember: false };
    const target = { base, kind, key };
    const list = { action: "list_models", choice: target, revision };
    if (key.action === "replace")
      await post(
        { ...list, choice: { ...target, key: { action: "keep" } } },
        400,
      );
    await post(list);
    const choice = { ...target, model: kind, vision: true };
    await post({ action: "test_model", choice, revision });
    const test = JSON.parse(calls.at(-1)!.body);
    assert.ok(!test.system && !test.instructions);
    assert.ok(JSON.stringify(test).includes("请只回复 OK。"));
    const saved = preferences.parse(
      await post({ action: "save_settings", choice, revision }),
    );
    revision = saved.revision;
    const info = connection.parse(await post({ action: "connect" }));
    assert.equal(info.mode, kind);
    const evidence = {
      game: "demo",
      kind: "image",
      facts: ["fixture"],
      focus: "question",
      images: ["/9j/2Q=="],
    };
    const data = { action: "draft", session: info.session, evidence };
    const draft = await post(data);
    const call = calls.at(-1)!;
    const body = JSON.parse(call.body);
    const anthropic = kind === "anthropic";
    for (const c of calls.slice(-3)) {
      assert.equal(c.key, anthropic ? undefined : "Bearer " + activeKeys[kind]);
      assert.equal(c.apiKey, anthropic ? activeKeys[kind] : undefined);
      assert.equal(c.version, anthropic ? "2023-06-01" : undefined);
      assert.ok(!c.body.includes(activeKeys[kind]));
    }
    assert.equal(body.model, kind);
    if (kind === "compatible") {
      assert.equal(call.path, "/v1/chat/completions");
      assert.equal(draft.text, "OK");
      continue;
    }
    assert.equal(draft.text, "one\ntwo");
    if (anthropic) {
      assert.equal(call.path, "/v1/messages");
      assert.ok(body.system && body.max_tokens);
      const [image, text] = body.messages[0].content;
      assert.deepEqual(image, {
        type: "image",
        source: {
          type: "base64",
          media_type: "image/jpeg",
          data: evidence.images[0],
        },
      });
      assert.ok(text.text.includes("question"));
    } else {
      assert.equal(call.path, "/v1/responses");
      assert.ok(body.instructions && body.max_output_tokens);
      assert.equal(body.store, false);
      assert.equal(body.input[0].content[0].type, "input_text");
      assert.deepEqual(body.input[0].content[1], {
        type: "input_image",
        image_url: "data:image/jpeg;base64," + evidence.images[0],
      });
    }
    await post({ ...data, evidence: { ...evidence, focus: "truncated" } }, 502);
  }
});

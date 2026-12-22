import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { communityServer, destination, statSettings } from "../communityServer";
import { readStatInk, uploadCoverage } from "../src/communitySync";
import { planImport } from "../src/importer";

const path = "/@alice/spl3/index.json?page=1";
const checked = "/api/v3/s3s/uuid-list";
const auth = "Bearer example";
function row(i: number) {
  return {
    id: "record-" + i,
    uuid: "client-" + i,
    user: { id: 5, screen_name: "Alice" },
    lobby: { key: "regular" },
    rule: { key: "nawabari" },
    result: "win",
    kill: 1,
    our_team_members: [],
    their_team_members: [],
  };
}
const idle = () => {};
test("local uploads are counted once across sources, regardless of case", async () => {
  const { parsed } = await readStatInk(
    "alice",
    1,
    1,
    false,
    async () => [row(1)],
    idle,
  );
  const first = { ...parsed.rows[0], extra: { 上传编号: "ABC" } };
  assert.deepEqual(
    uploadCoverage(new Set(["abc", "def"]), [
      first,
      { ...first, source: "SplatNet 3" },
      parsed.rows[0],
    ]),
    { total: 2, known: 1, unmatched: 1 },
  );
});
test("automatic matching stops on full coverage and counts overlapping pages once", async () => {
  const first = Array.from({ length: 100 }, (_, i) => row(i));
  const second = Array.from({ length: 100 }, (_, i) => row(i + 99));
  const ids = Array.from({ length: 173 }, (_, i) => "CLIENT-" + i);
  const calls: string[] = [];
  const result = await readStatInk(
    "alice",
    1,
    "auto",
    true,
    async (p, authorized) => {
      calls.push(p);
      if (authorized) return ids;
      return p === path ? first : second;
    },
    idle,
  );
  assert.equal(calls.length, 3);
  assert.equal(result.parsed.rows.length, 173);
  assert.equal(result.status, "读取 199 条 · 近期上传匹配 173 / 173 个编号");
  assert.match(result.name, /第 1–2 页/);
  await assert.rejects(
    readStatInk("alice", 1, "auto", false, async () => assert.fail(), idle),
    /页/,
  );
  await assert.rejects(
    readStatInk("alice", 2, "auto", true, async () => assert.fail(), idle),
    /页/,
  );
});

test("partial UUID coverage is reported and automatic reads stop at five pages", async () => {
  let page = 0;
  const result = await readStatInk(
    "alice",
    1,
    "auto",
    true,
    async (_, authorized) => {
      if (authorized) return ["client-0", "missing"];
      const offset = page++ * 100;
      return Array.from({ length: 100 }, (_, i) => row(offset + i));
    },
    idle,
  );
  assert.equal(page, 5);
  assert.equal(result.parsed.rows.length, 1);
  assert.match(result.status, /1 \/ 2 个编号/);
});

test("local configuration stays on the server and only authorizes stat.ink UUIDs", async (t) => {
  const uuid = "00000000-0000-0000-0000-000000000001";
  let settings = statSettings(
    "stat-ink-api-key=example\nstat-ink-username=@alice",
  );
  assert.deepEqual(
    settings,
    statSettings("STAT_INK_API_KEY=example\nSTAT_INK_USERNAME=alice"),
  );
  assert.deepEqual(
    statSettings("stat-ink-api-key=Bearer bad\nSTAT_INK_USERNAME=../../"),
    { key: "", username: "" },
  );
  let calls = 0;
  const handler = communityServer(
    async (url, options) => {
      calls++;
      assert.equal(String(url), "https://stat.ink" + checked);
      assert.equal(new Headers(options?.headers).get("Authorization"), auth);
      assert.equal(options?.redirect, "error");
      return Response.json([uuid]);
    },
    () => settings,
  );
  const server = createServer((req, res) =>
    handler(req, res, () => assert.fail()),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port;
  const post = (endpoint: string, headers: Record<string, string> = {}) =>
    fetch(base + "/__matchreel/" + endpoint, {
      method: "POST",
      headers: { origin: base, ...headers },
    });
  assert.equal(
    (await post("stat-config", { origin: "https://other.invalid" })).status,
    403,
  );
  const config = await post("stat-config");
  assert.equal(config.headers.get("cache-control"), "no-store");
  assert.deepEqual(await config.json(), {
    configured: true,
    username: "alice",
  });
  const h = {
    "X-MatchReel-Site": "stat.ink",
    "X-MatchReel-Path": checked,
    "X-MatchReel-Local-Key": "stat.ink",
  };
  for (const invalid of [
    { ...h, authorization: auth },
    { ...h, "X-MatchReel-Path": path },
    {
      ...h,
      "X-MatchReel-Path": "/api/user/42",
      "X-MatchReel-Site": "sendou.ink",
    },
  ]) {
    assert.equal((await post("read", invalid)).status, 400);
  }
  assert.equal(calls, 0);
  assert.deepEqual(await (await post("read", h)).json(), [uuid]);
  assert.equal(calls, 1);
  settings = statSettings("");
  assert.equal((await post("read", h)).status, 409);
  assert.equal(calls, 1);
});
test("read-only allowlist binds requests to service, path, auth mode", () => {
  assert.equal(destination("stat.ink", path, ""), "https://stat.ink" + path);
  assert.equal(
    destination("stat.ink", checked, auth),
    "https://stat.ink" + checked,
  );
  assert.equal(destination("stat.ink", path, auth), undefined);
  assert.equal(destination("stat.ink", checked, ""), undefined);
  assert.equal(destination("sendou.ink", checked, auth), undefined);
  for (const route of [
    "/api/user/42",
    "/api/user/42/active-match",
    "/api/sendouq/match/2",
    "/api/tournament-match/7",
  ])
    assert.equal(
      destination("sendou.ink", route, auth),
      "https://sendou.ink" + route,
    );
  for (const bad of [
    "//elsewhere.invalid",
    path + "&q=1",
    "/api/v3/battle",
    "/api/user/42/../a",
    "/api/tournament/123/seeds",
  ])
    for (const site of ["stat.ink", "sendou.ink"])
      assert.equal(destination(site, bad, auth), undefined);
});
test("bridge rejects foreign origins, forwards just a GET and hides errors", async (t) => {
  let calls = 0;
  const handler = communityServer(async (url, options) => {
    calls++;
    assert.equal(String(url), "https://sendou.ink/api/user/12");
    assert.equal(options?.redirect, "error");
    assert.equal(options?.method ?? "GET", "GET");
    const h = new Headers(options?.headers);
    assert.equal(h.get("Authorization"), auth);
    assert.equal(h.get("cookie"), null);
    if (calls === 1) return Response.json({ id: 12 });
    return new Response("never echo upstream", { status: 401 });
  });
  const server = createServer((req, res) =>
    handler(req, res, () => assert.fail()),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port;
  const request = (origin: string) =>
    fetch(base + "/__matchreel/read", {
      method: "POST",
      headers: {
        origin,
        "X-MatchReel-Site": "sendou.ink",
        "X-MatchReel-Path": "/api/user/12",
        authorization: auth,
        cookie: "test=1",
      },
    });
  assert.equal((await request("https://other.invalid")).status, 403);
  assert.equal(calls, 0);
  const res = await request(base);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { id: 12 });
  const denied = await request(base);
  assert.equal(denied.status, 401);
  assert.equal(await denied.text(), "null");
});
test("stat.ink reads pages in order, reuses normal deduplication and account isolation", async () => {
  const batch = Array.from({ length: 100 }, (_, i) => row(i));
  const calls: string[] = [];
  const result = await readStatInk(
    "https://stat.ink/@alice/spl3",
    1,
    3,
    false,
    async (p, authorized) => {
      assert.equal(authorized, false);
      calls.push(p);
      return calls.length === 1 ? batch : [row(100)];
    },
    idle,
  );
  assert.deepEqual(calls, [path, path.slice(0, -1) + "2"]);
  const { rows } = result.parsed;
  assert.equal(rows.length, 101);
  assert.deepEqual(
    planImport(rows, [rows[1]]).map((p) => p.type),
    ["repeat"],
  );
  assert.throws(
    () => planImport(rows, [{ ...rows[0], account: "other" }]),
    /账号/,
  );
});
test("only recent client UUIDs match, the public listing never gets a token", async () => {
  const result = await readStatInk(
    "@alice",
    1,
    1,
    true,
    async (p, authorized) => {
      assert.equal(authorized, p === checked);
      return authorized ? ["client-1", "record-2"] : [row(1), row(2)];
    },
    idle,
  );
  assert.deepEqual(
    result.parsed.rows.map((r) => r.sourceId),
    ["record-1"],
  );
  await assert.rejects(
    readStatInk(
      "alice",
      1,
      1,
      true,
      async (p) => (p === checked ? ["other"] : [row(1)]),
      idle,
    ),
    /交集/,
  );
});
test("no partial preview on mismatched account, invalid input or failed next page", async () => {
  await assert.rejects(
    readStatInk("alice/..", 1, 1, false, async () => assert.fail(), idle),
    /用户名/,
  );
  await assert.rejects(
    readStatInk("bob", 1, 1, false, async () => [row(1)], idle),
    /账号/,
  );
  await assert.rejects(
    readStatInk(
      "alice",
      1,
      3,
      false,
      async (p) => {
        if (p === path) return Array.from({ length: 100 }, (_, i) => row(i));
        throw Error("network");
      },
      idle,
    ),
    /network/,
  );
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { communityServer, destination, statSettings } from "../plugins/splatoon3/server/proxy";
import {
  clearBackfill,
  fetchStatInkPage,
  isRetryableError,
  knownStatInkIds,
  loadBackfill,
  readStatInk,
  readStatInkBackfill,
  readStatInkIncremental,
  recentCoopUploads,
  saveBackfill,
  uploadCoverage,
} from "../plugins/splatoon3/import/communitySync";
import { planImport } from "../plugins/splatoon3/import/importer";
import type { Battle } from "../src/model";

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
    fetch(base + "/__matchstamp/" + endpoint, {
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
    "X-Matchstamp-Site": "stat.ink",
    "X-Matchstamp-Path": checked,
    "X-Matchstamp-Local-Key": "stat.ink",
  };
  for (const invalid of [
    { ...h, authorization: auth },
    { ...h, "X-Matchstamp-Path": path },
    {
      ...h,
      "X-Matchstamp-Path": "/api/user/42",
      "X-Matchstamp-Site": "sendou.ink",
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
    fetch(base + "/__matchstamp/read", {
      method: "POST",
      headers: {
        origin,
        "X-Matchstamp-Site": "sendou.ink",
        "X-Matchstamp-Path": "/api/user/12",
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

function battleWith(overrides: Partial<Battle>): Battle {
  return {
    id: "local-" + Math.random().toString(36).slice(2),
    mode: "nawabari",
    lobby: "regular",
    stage: "Test Stage",
    weapon: "Test Weapon",
    version: "9.0.0",
    result: "win",
    source: "stat.ink",
    ...overrides,
  };
}

test("knownStatInkIds collects direct stat.ink IDs and cross-source linked records safely", () => {
  const battles: Battle[] = [
    battleWith({ source: "stat.ink", sourceId: "rec-direct" }),
    battleWith({ source: "SplatNet 3", sourceId: "sn-only" }),
    // Nested array format [["stat.ink", account, sourceId], ...]
    battleWith({
      source: "SplatNet 3",
      sourceId: "sn-1",
      extra: {
        关联来源: JSON.stringify([
          ["stat.ink", "5", "rec-linked-array"],
          ["SplatNet 3", "9", "sn-other"],
        ]),
      },
    }),
    // importer.ts stringified tuple format [JSON.stringify(["stat.ink", account, sourceId])]
    battleWith({
      source: "手录",
      extra: {
        关联来源: JSON.stringify([
          JSON.stringify(["stat.ink", "5", "rec-linked-tuple"]),
          "{corrupt-tuple",
        ]),
      },
    }),
    // Malformed JSON should not throw
    battleWith({
      source: "SplatNet 3",
      extra: { 关联来源: "{broken json" },
    }),
  ];

  const ids = knownStatInkIds(battles);
  assert.deepEqual(
    Array.from(ids).sort(),
    ["rec-direct", "rec-linked-array", "rec-linked-tuple"],
  );
});

test("isRetryableError classifies retryable vs non-retryable errors accurately", () => {
  assert.equal(isRetryableError(Error("请求过于频繁，请稍后再试。")), true);
  assert.equal(isRetryableError(Error("连接超时，未写入任何记录。")), true);
  assert.equal(
    isRetryableError(Error("读取失败，请检查网络和本机服务，或改用本地文件。")),
    true,
  );
  assert.equal(isRetryableError(Error("502 Bad Gateway")), true);
  assert.equal(isRetryableError(Error("429 Too Many Requests")), true);
  assert.equal(isRetryableError(new TypeError("Failed to fetch")), true);

  assert.equal(
    isRetryableError(Error("请求被拒绝，请检查令牌、读取权限与本机服务地址。")),
    false,
  );
  assert.equal(
    isRetryableError(Error("找不到记录，请检查用户名、编号或页码。")),
    false,
  );
  assert.equal(
    isRetryableError(Error("列表账号与输入不一致，已停止读取。")),
    false,
  );
  assert.equal(isRetryableError(Error("HTTP 404 Not Found")), false);
  assert.equal(isRetryableError(Error("HTTP 401 Unauthorized")), false);
  assert.equal(isRetryableError(Error("HTTP 403 Forbidden")), false);
  assert.equal(isRetryableError(Error("HTTP 400 Bad Request")), false);
  assert.equal(
    isRetryableError(new DOMException("aborted", "AbortError")),
    false,
  );
});

test("fetchStatInkPage retries retryable errors, routes coop path, and aborts during backoff", async () => {
  // Retryable error succeeds on 3rd try (2 retries)
  let attempts = 0;
  const seenPaths: string[] = [];
  const data = await fetchStatInkPage(
    "alice",
    2,
    async (p, authorized) => {
      assert.equal(authorized, false);
      seenPaths.push(p);
      attempts++;
      if (attempts < 3) throw Error("请求过于频繁，请稍后再试。");
      return [row(1)];
    },
    { retries: 2, retryDelayMs: 1 },
  );
  assert.equal(attempts, 3);
  assert.equal(data.length, 1);
  assert.deepEqual(seenPaths, [
    "/@alice/spl3/index.json?page=2",
    "/@alice/spl3/index.json?page=2",
    "/@alice/spl3/index.json?page=2",
  ]);

  // Coop path routing
  let coopPath = "";
  await fetchStatInkPage(
    "alice",
    3,
    async (p, authorized) => {
      assert.equal(authorized, false);
      coopPath = p;
      return [];
    },
    { kind: "coop", retries: 0 },
  );
  assert.equal(coopPath, "/@alice/salmon3.json?page=3");

  // Non-retryable error does not retry
  let nonRetryCalls = 0;
  await assert.rejects(
    fetchStatInkPage(
      "alice",
      1,
      async () => {
        nonRetryCalls++;
        throw Error("找不到记录，请检查用户名、编号或页码。");
      },
      { retries: 3, retryDelayMs: 1 },
    ),
    /找不到记录/,
  );
  assert.equal(nonRetryCalls, 1);

  // Abort during retry backoff cancels promptly without waiting full delay
  const controller = new AbortController();
  let abortCalls = 0;
  const startMs = Date.now();
  await assert.rejects(
    fetchStatInkPage(
      "alice",
      1,
      async () => {
        abortCalls++;
        setTimeout(() => controller.abort(), 15);
        throw Error("连接超时，未写入任何记录。");
      },
      { retries: 2, retryDelayMs: 5000, signal: controller.signal },
    ),
    (err: unknown) =>
      err instanceof Error && err.name === "AbortError",
  );
  assert.equal(abortCalls, 1);
  assert.ok(Date.now() - startMs < 1000, "abort should cancel backoff quickly");
});

test("readStatInkIncremental short-circuits when matchedOnly uploads are all covered", async () => {
  const existing = [
    battleWith({ sourceId: "record-1", extra: { 上传编号: "client-1" } }),
    battleWith({ sourceId: "record-2", extra: { 上传编号: "client-2" } }),
  ];
  const calls: string[] = [];
  const res = await readStatInkIncremental(
    "alice",
    existing,
    async (p, authorized) => {
      calls.push(p);
      assert.equal(authorized, true);
      return ["CLIENT-1", "client-2"];
    },
    idle,
    { matchedOnly: true, retryDelayMs: 0 },
  );
  assert.deepEqual(calls, [checked]);
  assert.equal(res.stoppedReason, "up-to-date");
  assert.equal(res.pagesRead, 0);
  assert.equal(res.totalSeen, 0);
  assert.equal(res.matchedNew, 0);
  assert.deepEqual(res.parsed, { rows: [], errors: [] });
  assert.match(res.status, /近期上传的 2 局已全部在当前档案中/);
});

test("readStatInkIncremental stops early on known streak, all-matched, limit, and tolerates 2-page pagination drift", async () => {
  // 1) Early stop when streak reaches stopStreak (includes cross-source linked record in knownIds)
  const tailKnown = Array.from({ length: 95 }, (_, i) =>
    battleWith({
      source: i === 0 ? "SplatNet 3" : "stat.ink",
      sourceId: i === 0 ? "sn-0" : "record-" + (i + 5),
      ...(i === 0
        ? {
            extra: {
              关联来源: JSON.stringify([["stat.ink", "5", "record-5"]]),
            },
          }
        : {}),
    }),
  );
  let tailCalls = 0;
  const tailStop = await readStatInkIncremental(
    "alice",
    tailKnown,
    async () => {
      tailCalls++;
      return Array.from({ length: 100 }, (_, i) => row(i));
    },
    idle,
    { maxPages: 5, stopStreak: 20, retryDelayMs: 0 },
  );
  assert.equal(tailCalls, 1);
  assert.equal(tailStop.stoppedReason, "caught-up");
  assert.equal(tailStop.matchedNew, 5);
  assert.deepEqual(
    tailStop.parsed.rows.map((r) => r.sourceId),
    ["record-0", "record-1", "record-2", "record-3", "record-4"],
  );

  // 2) Whole page already known stops immediately with 0 new rows
  const allKnownPage = Array.from({ length: 100 }, (_, i) =>
    battleWith({ source: "stat.ink", sourceId: "record-" + i }),
  );
  let knownPageCalls = 0;
  const caughtUpEmpty = await readStatInkIncremental(
    "alice",
    allKnownPage,
    async () => {
      knownPageCalls++;
      return Array.from({ length: 100 }, (_, i) => row(i));
    },
    idle,
    { maxPages: 5, stopStreak: 200, retryDelayMs: 0 },
  );
  assert.equal(knownPageCalls, 1);
  assert.equal(caughtUpEmpty.stoppedReason, "caught-up");
  assert.equal(caughtUpEmpty.matchedNew, 0);
  assert.deepEqual(caughtUpEmpty.parsed, { rows: [], errors: [] });

  // 3) matchedOnly stops with all-matched once all uploaded UUIDs are found
  const matchedOnlyRes = await readStatInkIncremental(
    "alice",
    [battleWith({ source: "stat.ink", sourceId: "record-1", extra: { 上传编号: "client-1" } })],
    async (p, authorized) => {
      if (authorized) return ["client-0", "client-1"];
      return Array.from({ length: 100 }, (_, i) => row(i));
    },
    idle,
    { matchedOnly: true, maxPages: 5, stopStreak: 20, retryDelayMs: 0 },
  );
  assert.equal(matchedOnlyRes.stoppedReason, "all-matched");
  assert.equal(matchedOnlyRes.pagesRead, 1);
  assert.deepEqual(
    matchedOnlyRes.parsed.rows.map((r) => r.sourceId),
    ["record-0"],
  );

  const lateMatch = await readStatInkIncremental(
    "alice",
    allKnownPage,
    async (path, authorized) =>
      authorized
        ? ["client-100"]
        : path.endsWith("page=2")
          ? [row(100)]
          : Array.from({ length: 100 }, (_, i) => row(i)),
    idle,
    { matchedOnly: true, maxPages: 2, retryDelayMs: 0 },
  );
  assert.equal(lateMatch.pagesRead, 2);
  assert.equal(lateMatch.parsed.rows[0].sourceId, "record-100");

  // 4) Reaches maxPages limit when all pages have unknown items
  let limitCalls = 0;
  const limitRes = await readStatInkIncremental(
    "alice",
    [],
    async () => {
      const offset = limitCalls++ * 100;
      return Array.from({ length: 100 }, (_, i) => row(offset + i));
    },
    idle,
    { maxPages: 2, retryDelayMs: 0 },
  );
  assert.equal(limitCalls, 2);
  assert.equal(limitRes.stoppedReason, "limit");
  assert.equal(limitRes.matchedNew, 200);

  // 5) Pagination drift: pages 2 & 3 are 100% duplicates of page 1, page 4 has new records
  const page1 = Array.from({ length: 100 }, (_, i) => row(i));
  const page4 = Array.from({ length: 10 }, (_, i) => row(100 + i));
  const driftPages: string[] = [];
  const driftRes = await readStatInkIncremental(
    "alice",
    [],
    async (p) => {
      driftPages.push(p);
      if (p.endsWith("page=1") || p.endsWith("page=2") || p.endsWith("page=3"))
        return page1;
      return page4;
    },
    idle,
    { maxPages: 6, retryDelayMs: 0 },
  );
  assert.equal(driftPages.length, 4);
  assert.equal(driftRes.stoppedReason, "end");
  assert.equal(driftRes.totalSeen, 110);
  assert.equal(driftRes.matchedNew, 110);
});

test("readStatInkBackfill handles full batch, reaching end, and partial results on mid-batch failure", async () => {
  // 1) Normal multi-page public backfill (never sends auth)
  const batchRes = await readStatInkBackfill(
    "alice",
    2,
    3,
    async (p, authorized) => {
      assert.equal(authorized, false);
      const pageNum = Number(p.split("page=")[1]);
      return Array.from({ length: 100 }, (_, i) => row((pageNum - 1) * 100 + i));
    },
    idle,
    { retries: 0, retryDelayMs: 0 },
  );
  assert.equal(batchRes.startPage, 2);
  assert.equal(batchRes.lastPage, 4);
  assert.equal(batchRes.nextPage, 5);
  assert.equal(batchRes.pagesRead, 3);
  assert.equal(batchRes.totalSeen, 300);
  assert.equal(batchRes.reachedEnd, false);
  assert.equal(batchRes.failedPage, undefined);

  // 2) Reaching end of listing (< 100 items)
  const endRes = await readStatInkBackfill(
    "alice",
    1,
    5,
    async (p) => {
      if (p.endsWith("page=1"))
        return Array.from({ length: 100 }, (_, i) => row(i));
      return Array.from({ length: 25 }, (_, i) => row(100 + i));
    },
    idle,
    { retries: 0, retryDelayMs: 0 },
  );
  assert.equal(endRes.lastPage, 2);
  assert.equal(endRes.nextPage, 2);
  assert.equal(endRes.reachedEnd, true);
  assert.equal(endRes.totalSeen, 125);

  // 3) Mid-batch single-page failure preserves prior pages as partial result
  const partialRes = await readStatInkBackfill(
    "alice",
    1,
    5,
    async (p) => {
      if (p.endsWith("page=1"))
        return Array.from({ length: 100 }, (_, i) => row(i));
      if (p.endsWith("page=2"))
        return Array.from({ length: 100 }, (_, i) => row(100 + i));
      throw Error("请求过于频繁，请稍后再试。");
    },
    idle,
    { retries: 1, retryDelayMs: 0 },
  );
  assert.equal(partialRes.startPage, 1);
  assert.equal(partialRes.lastPage, 2);
  assert.equal(partialRes.nextPage, 3);
  assert.equal(partialRes.pagesRead, 2);
  assert.equal(partialRes.totalSeen, 200);
  assert.equal(partialRes.parsed.rows.length, 200);
  assert.equal(partialRes.reachedEnd, false);
  assert.equal(partialRes.failedPage, 3);
  assert.match(partialRes.partialError ?? "", /请求过于频繁/);

  // 4) Failure on starting page throws directly
  await assert.rejects(
    readStatInkBackfill(
      "alice",
      1,
      3,
      async () => {
        throw Error("读取失败，请检查网络和本机服务，或改用本地文件。");
      },
      idle,
      { retries: 0, retryDelayMs: 0 },
    ),
    /读取失败/,
  );
});

test("backfill cursor storage persists only public metadata and handles errors", () => {
  const map = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    key: (i) => Array.from(map.keys())[i] ?? null,
    removeItem: (k) => {
      map.delete(k);
    },
    setItem: (k, v) => {
      map.set(k, String(v));
    },
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: mockStorage,
  });
  try {
    assert.equal(loadBackfill("p1"), null);
    saveBackfill("p1", {
      username: "alice",
      nextPage: 6,
      pagesDone: 5,
      totalRead: 500,
      reachedEnd: false,
      updatedAt: 1700000000000,
      lastError: "rate limited",
      ...({ apiKey: "secret-should-not-save" } as Record<string, unknown>),
    });
    const raw = map.get("matchreel-backfill:p1") ?? "";
    assert.ok(!raw.includes("secret-should-not-save"));
    assert.deepEqual(loadBackfill("p1"), {
      username: "alice",
      nextPage: 6,
      pagesDone: 5,
      totalRead: 500,
      reachedEnd: false,
      updatedAt: 1700000000000,
      lastError: "rate limited",
    });
    clearBackfill("p1");
    assert.equal(loadBackfill("p1"), null);

    // Corrupt JSON does not crash
    map.set("matchreel-backfill:p1", "{bad");
    assert.equal(loadBackfill("p1"), null);
  } finally {
    if (original) {
      Object.defineProperty(globalThis, "localStorage", original);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  }
});

test("recentCoopUploads and destination allowlist support Salmon Run endpoints", async () => {
  let calledPath = "";
  let calledAuth = false;
  const ids = await recentCoopUploads(async (p, authorized) => {
    calledPath = p;
    calledAuth = authorized;
    return ["COOP-UUID-1", "coop-uuid-2"];
  });
  assert.equal(calledPath, "/api/v3/salmon/uuid-list");
  assert.equal(calledAuth, true);
  assert.deepEqual(Array.from(ids), ["coop-uuid-1", "coop-uuid-2"]);

  await assert.rejects(
    recentCoopUploads(async () => ({ bad: true })),
    /打工上传记录/,
  );

  const coopPage = "/@alice/salmon3.json?page=1";
  const coopUuid = "/api/v3/salmon/uuid-list";
  assert.equal(
    destination("stat.ink", coopPage, ""),
    "https://stat.ink" + coopPage,
  );
  assert.equal(destination("stat.ink", coopPage, auth), undefined);
  assert.equal(
    destination("stat.ink", coopUuid, auth),
    "https://stat.ink" + coopUuid,
  );
  assert.equal(destination("stat.ink", coopUuid, ""), undefined);
  assert.equal(destination("sendou.ink", coopUuid, auth), undefined);
});

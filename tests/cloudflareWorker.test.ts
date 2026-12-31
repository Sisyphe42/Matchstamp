import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { type WorkerEnv } from "../worker/index";

const origin = ["https:", "", "matchstamp.test"].join("/");
const token = "temporary-community-example";
const auth = "Bearer " + token;
const id = "11111111-1111-4111-8111-111111111111";

function createAssets(status = 200) {
  const seen: string[] = [];
  const env: WorkerEnv = {
    ASSETS: {
      async fetch(input) {
        const req = input instanceof Request ? input : new Request(input);
        const url = new URL(req.url);
        seen.push(req.method + " " + url.pathname + url.search);
        return new Response(status === 304 ? null : "<html>Matchstamp</html>", {
          status,
          headers: { "Content-Type": "text/html; charset=utf-8", ETag: '"v1"' },
        });
      },
    },
  };
  return { env, seen };
}

function relayRequest(
  headers: Record<string, string> = {},
  method = "POST",
  base = origin,
  path = "/api/stat-uploads",
) {
  return new Request(base + path, {
    method,
    headers: {
      origin: base,
      "sec-fetch-site": "same-origin",
      authorization: auth,
      "x-matchstamp-kind": "vs",
      ...headers,
    },
  });
}

function expectedVercelHeaders(): Record<string, string> {
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as {
    headers: Array<{
      source: string;
      headers: Array<{ key: string; value: string }>;
    }>;
  };
  const globalHeaders = vercel.headers.find(
    (entry) => entry.source === "/(.*)",
  )?.headers;
  assert(globalHeaders);
  return Object.fromEntries(
    globalHeaders.map(({ key, value }) => [key, value]),
  );
}

test("worker serves index.html with security headers matching vercel.json", async () => {
  const expectedHeaders = expectedVercelHeaders();
  // Workers adds no-transform so Cloudflare's edge does not inject scripts
  // into the single-file HTML (JavaScript Detections/Precursor).
  expectedHeaders["Cache-Control"] += ", no-transform";
  const { env, seen } = createAssets();
  for (const [method, path] of [
    ["GET", "/"],
    ["HEAD", "/"],
    ["GET", "/index.html"],
    ["GET", "/?x=1"],
  ] as const) {
    const res = await worker.fetch(new Request(origin + path, { method }), env);
    assert.equal(res.status, 200);
    for (const [key, value] of Object.entries(expectedHeaders))
      assert.equal(res.headers.get(key), value);
    if (method === "HEAD") {
      assert.equal(res.body, null);
    } else {
      assert.equal(await res.text(), "<html>Matchstamp</html>");
    }
  }
  assert.deepEqual(seen, [
    "GET /index.html",
    "HEAD /index.html",
    "GET /index.html",
    "GET /index.html",
  ]);

  const notModified = createAssets(304);
  const res304 = await worker.fetch(new Request(origin + "/"), notModified.env);
  assert.equal(res304.status, 304);
  assert.equal(res304.body, null);
  for (const [key, value] of Object.entries(expectedHeaders))
    assert.equal(res304.headers.get(key), value);

  for (const path of ["/", "/index.html"]) {
    const rejected = await worker.fetch(
      new Request(origin + path, { method: "POST" }),
      env,
    );
    assert.equal(rejected.status, 405);
    assert.equal(rejected.headers.get("allow"), "GET, HEAD");
    assert.match(rejected.headers.get("cache-control") ?? "", /no-store/);
  }
});

test("worker forwards /api/stat-uploads without RequestInit.credentials", async (t) => {
  const { env } = createAssets();
  const targets: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const target = new URL(url);
    assert.equal(target.protocol, "https:");
    assert.equal(target.host, "stat.ink");
    targets.push(target.pathname + target.search);
    assert.equal("credentials" in init, false);
    assert.equal(init.method, "GET");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.deepEqual(init.headers, {
      Accept: "application/json",
      Authorization: auth,
    });
    return Response.json([id]);
  });

  const getRes = await worker.fetch(relayRequest({}, "GET"), env);
  assert.equal(getRes.status, 405);
  assert.match(getRes.headers.get("cache-control") ?? "", /no-store/);

  const httpOrigin = ["http:", "", "matchstamp.test"].join("/");
  const httpRes = await worker.fetch(
    relayRequest({}, "POST", httpOrigin),
    env,
  );
  assert.equal(httpRes.status, 403);

  const crossOrigin = await worker.fetch(
    relayRequest({ origin: origin + ".invalid" }),
    env,
  );
  assert.equal(crossOrigin.status, 403);

  const noKey = await worker.fetch(relayRequest({ authorization: "" }), env);
  assert.equal(noKey.status, 401);

  for (const kind of ["vs", "coop"]) {
    const ok = await worker.fetch(
      relayRequest({ "x-matchstamp-kind": kind }),
      env,
    );
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), [id]);
    assert.equal(ok.headers.get("cache-control"), "private, no-store");
  }
  assert.deepEqual(targets, [
    "/api/v3/s3s/uuid-list",
    "/api/v3/salmon/uuid-list",
  ]);
});

test("worker forwards /api/schedules without credentials or referrerPolicy and sets CDN cache header", async (t) => {
  const { env } = createAssets();
  const now = Date.now();
  const time = {
    startTime: new Date(now - 3600_000).toISOString(),
    endTime: new Date(now + 4 * 3600_000).toISOString(),
  };
  const stages = [{ name: "キンメダイ美術館", image: "discard" }];
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const target = new URL(url);
    assert.equal(target.protocol, "https:");
    assert.equal(target.host, "splatoon3.ink");
    assert.equal(target.pathname, "/data/schedules.json");
    assert.equal("credentials" in init, false);
    assert.equal("referrerPolicy" in init, false);
    assert.equal(init.redirect, "error");
    return Response.json({
      data: {
        currentPlayer: { name: "discard" },
        eventSchedules: { nodes: [] },
        regularSchedules: {
          nodes: [
            {
              ...time,
              regularMatchSetting: {
                vsRule: { rule: "TURF_WAR" },
                vsStages: stages,
              },
            },
          ],
        },
        coopGroupingSchedule: {
          regularSchedules: {
            nodes: [
              {
                ...time,
                setting: {
                  coopStage: { name: "シェケナダム" },
                  weapons: Array(4).fill({ name: "Random" }),
                  boss: { name: "ジョー" },
                },
              },
            ],
          },
        },
      },
    });
  });

  const postRes = await worker.fetch(
    new Request(origin + "/api/schedules", { method: "POST" }),
    env,
  );
  assert.equal(postRes.status, 405);
  assert.match(postRes.headers.get("cache-control") ?? "", /no-store/);

  const httpOrigin = ["http:", "", "matchstamp.test"].join("/");
  for (const bad of [
    new Request(httpOrigin + "/api/schedules"),
    new Request(origin + "/api/schedules?x=1"),
    new Request(origin + "/api/schedules", {
      headers: { Authorization: "Bearer x" },
    }),
    new Request(origin + "/api/schedules", {
      headers: { Cookie: "a=b" },
    }),
  ]) {
    const res = await worker.fetch(bad, env);
    assert.equal(res.status, 400);
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
  }

  const ok = await worker.fetch(new Request(origin + "/api/schedules"), env);
  assert.equal(ok.status, 200);
  assert.equal(
    ok.headers.get("cache-control"),
    "public, max-age=0, must-revalidate",
  );
  assert.equal(ok.headers.get("cdn-cache-control"), "public, s-maxage=3600");
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  const data = (await ok.json()) as { slots: { kind: string }[] };
  assert(data.slots.some((slot) => slot.kind === "battle"));
  assert(data.slots.some((slot) => slot.kind === "coop"));
  assert.doesNotMatch(JSON.stringify(data), /currentPlayer|discard|image/);
});

test("worker returns 404 for local, source and unknown paths", async () => {
  const { env, seen } = createAssets();
  for (const path of [
    "/mcp",
    "/__matchstamp/runtime",
    "/__matchstamp/ai",
    "/__matchstamp/stat-config",
    "/__matchstamp/read",
    "/__matchstamp/splat-assets/index.json",
    "/.env",
    "/src/main.tsx",
    "/api/schedules.ts",
    "/api/stat-uploads.ts",
    "/wrangler.json",
    "/worker/index.ts",
    "/package.json",
    "/api/schedules/other",
    "/api/stat-uploads/other",
  ]) {
    const res = await worker.fetch(new Request(origin + path), env);
    assert.equal(res.status, 404, path);
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  }
  assert.deepEqual(seen, []);
});

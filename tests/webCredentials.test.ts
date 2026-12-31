import { test } from "node:test";
import assert from "node:assert/strict";
import { openCredential, sealCredential } from "../src/webCredentials";
import { isSendouPath } from "../plugins/splatoon3/network";
import { uploadKind } from "../plugins/splatoon3/import/statPath";
import uploads from "../api/stat-uploads";

const scope = { profileId: "one", site: "sendou.ink" } as const;
const token = "temporary-community-example";
const password = "isolated example passphrase";

test("browser credentials bind ciphertext to profile, site, password and format", async () => {
  const first = await sealCredential(scope, token, password);
  const second = await sealCredential(scope, token, password);
  assert.notDeepEqual(first.salt, second.salt);
  assert.notDeepEqual(first.iv, second.iv);
  assert.notDeepEqual(first.ciphertext, second.ciphertext);
  assert.deepEqual(Object.keys(first).sort(), [
    "ciphertext",
    "iv",
    "salt",
    "version",
  ]);
  assert.equal(
    await openCredential(scope, structuredClone(first), password),
    token,
  );
  await assert.rejects(
    openCredential({ ...scope, profileId: "two" }, first, password),
  );
  await assert.rejects(
    openCredential({ ...scope, site: "stat.ink" }, first, password),
  );
  await assert.rejects(openCredential(scope, first, "wrong passphrase"));
  await assert.rejects(
    openCredential(scope, { ...first, iv: first.salt }, password),
  );
  new Uint8Array(first.ciphertext)[0] ^= 1;
  await assert.rejects(openCredential(scope, first, password));
  await assert.rejects(sealCredential(scope, token, token));
  await assert.rejects(sealCredential(scope, token, "short"));
  await assert.rejects(sealCredential(scope, "Bearer " + token, password));
});

test("authorized routes accept only Sendou IDs and the two stat.ink lists", () => {
  for (const path of [
    "/api/user/12",
    "/api/user/12/active-match",
    "/api/sendouq/match/123",
    "/api/tournament-match/45",
  ])
    assert.equal(isSendouPath(path), true);
  for (const path of [
    "/api/user/0",
    "/api/user/12?path=other",
    "/api/user/12/../13",
    "/api/user/12#x",
    "//example.test",
    "/api/user/1/ids",
    "/api/tournament/1",
  ])
    assert.equal(isSendouPath(path), false);
  assert.equal(uploadKind("/api/v3/s3s/uuid-list"), "vs");
  assert.equal(uploadKind("/api/v3/salmon/uuid-list"), "coop");
  assert.equal(uploadKind("/api/v3/salmon/uuid-list?all"), undefined);
  assert.equal(uploadKind("/api/v3/battle"), undefined);
});

const origin = ["https:", "", "matchstamp.test"].join("/");
const auth = "Bearer " + token;
const id = "11111111-1111-4111-8111-111111111111";
function request(
  headers: Record<string, string> = {},
  method = "POST",
  tail = "",
) {
  return new Request(origin + "/api/stat-uploads" + tail, {
    method,
    headers: {
      origin,
      "sec-fetch-site": "same-origin",
      authorization: auth,
      "x-matchstamp-kind": "vs",
      ...headers,
    },
  });
}

test("stat.ink relay rejects unknown inputs without contacting upstream", async (t) => {
  const fetcher = t.mock.method(globalThis, "fetch", async () =>
    Response.json([id]),
  );
  for (const [req, code] of [
    [request({}, "GET"), 405],
    [request({}, "OPTIONS"), 405],
    [request({}, "POST", "?target=other"), 400],
    [request({}, "POST", "/other"), 404],
    [request({}, "GET", ".ts"), 404],
    [request({}, "POST", ".ts"), 404],
    [request({ origin: "null" }), 403],
    [request({ origin: origin + ".test" }), 403],
    [request({ "sec-fetch-site": "cross-site" }), 403],
    [request({ "content-length": "40" }), 400],
    [request({ authorization: "" }), 401],
    [request({ authorization: auth + " " + auth }), 401],
    [request({ "x-matchstamp-kind": "other" }), 400],
  ] as const) {
    const response = await uploads.fetch(req);
    assert.equal(response.status, code);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(await response.json(), null);
  }
  assert.equal(fetcher.mock.callCount(), 0);
});

test("relay sends only the supplied bearer header to a fixed GET route and never caches", async (t) => {
  let result = () => Response.json([id]);
  const targets: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const target = new URL(url);
    assert.equal(target.protocol, "https:");
    assert.equal(target.host, "stat.ink");
    targets.push(target.pathname + target.search);
    assert.equal(init.method, "GET");
    assert.equal(init.body, undefined);
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.cache, "no-store");
    assert.deepEqual(init.headers, {
      Accept: "application/json",
      Authorization: auth,
    });
    return result();
  });
  for (const kind of ["vs", "coop"]) {
    const response = await uploads.fetch(
      request({
        "x-matchstamp-kind": kind,
        cookie: "example",
        "x-matchstamp-site": "example.test",
      }),
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [id]);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  }
  assert.deepEqual(targets, [
    "/api/v3/s3s/uuid-list",
    "/api/v3/salmon/uuid-list",
  ]);
  for (const [make, status] of [
    [() => Response.json([token]), 502],
    [() => Response.json({ id }), 502],
    [() => Response.json([id, "unexpected"]), 502],
    [() => Response.json([id].concat(Array(4000).fill(id))), 502],
    [() => new Response("invalid json"), 502],
    [() => Response.json({ token }, { status: 401 }), 401],
    [() => Response.json({ token }, { status: 429 }), 429],
    [() => Response.json({ token }, { status: 500 }), 502],
    [
      () => {
        throw Error(token);
      },
      502,
    ],
  ] as const) {
    result = make;
    const response = await uploads.fetch(request());
    assert.equal(response.status, status);
    assert.equal(await response.json(), null);
  }
});

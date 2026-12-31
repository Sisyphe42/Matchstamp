import assert from "node:assert/strict";
import test from "node:test";
import {
  buildRevision,
  checkSite,
  checkSiteServices,
  siteAddress,
  siteRevision,
  siteTarget,
} from "../scripts/site";
import { readWebServices } from "../scripts/plugin-web";

const commit = "a".repeat(40);
const expected = ["example@1.0.0"];
const page =
  '<meta name="matchstamp-release" content="web@1.0.0">' +
  siteRevision(commit) +
  '<meta name="matchstamp-plugins" content="example@1.0.0">';
const headers = { "Content-Type": "text/html; charset=utf-8" };

test("an empty CLI revision may use the manual build commit", () => {
  assert.equal(buildRevision({ VERCEL_GIT_COMMIT_SHA: "" }), "");
  assert.equal(
    buildRevision({
      VERCEL_GIT_COMMIT_SHA: "",
      MATCHSTAMP_SITE_REVISION: commit,
    }),
    siteRevision(commit),
  );
  assert.equal(
    buildRevision({
      VERCEL_GIT_COMMIT_SHA: commit,
      MATCHSTAMP_SITE_REVISION: "stale",
    }),
    siteRevision(commit),
  );
  assert.throws(() => buildRevision({ VERCEL_GIT_COMMIT_SHA: "invalid" }));
});

test("main and matching software tags map to independent sites", () => {
  assert.equal(siteTarget("refs/heads/main", "1.0.0"), "development");
  assert.equal(siteTarget("refs/tags/v1.0.0", "1.0.0"), "production");
  assert.notEqual(siteAddress("production"), siteAddress("development"));
  for (const ref of [
    "refs/heads/dev",
    "refs/tags/v0.5.0",
    "refs/tags/plugin-example-for-v1.0.0-v1.0.1",
  ])
    assert.throws(() => siteTarget(ref, "1.0.0"));
  assert.equal(siteRevision(undefined), "");
  for (const revision of [
    "",
    "junk",
    "A".repeat(40),
    commit + '"',
    "f".repeat(41),
  ])
    assert.throws(() => siteRevision(revision));
});

test("verification rejects stale builds, other editions, missing plugins and HTTP errors", async () => {
  const verify = (r: Response) => checkSite(r, "1.0.0", commit, expected);
  for (const doc of [
    page.replace(commit, "b".repeat(40)),
    page.replace("web@", "web-base@"),
    page.replace("web@1.0.0", "web@0.5.0"),
    page.replace("example@", "other@"),
    page.replace("example@1.0.0", ""),
    page.replace(siteRevision(commit), ""),
  ])
    await assert.rejects(verify(new Response(doc, { headers })));
  await assert.rejects(verify(new Response(page, { headers, status: 503 })));
  await assert.rejects(verify(new Response(page)));
  await verify(new Response(page, { headers }));
});

test("verification accepts split headers and stops reading after the metadata", async () => {
  let cancelled = false;
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(page.slice(0, 25)));
      controller.enqueue(encoder.encode(page.slice(25) + " ".repeat(4096)));
    },
    cancel() {
      cancelled = true;
    },
  });
  await checkSite(new Response(body, { headers }), "1.0.0", commit, expected);
  assert.equal(cancelled, true);
});

test("service checks use only anonymous same-site GET requests to declared paths", async () => {
  const origin = siteAddress("development");
  const paths = new Map([
    ["/api/public", 200],
    ["/api/private", 405],
  ]);
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    assert.equal(new URL(request.url).origin, new URL(origin).origin);
    assert.equal(request.method, "GET");
    assert.equal(request.credentials, "omit");
    assert.equal(request.redirect, "error");
    assert.equal(request.body, null);
    assert.equal(request.headers.has("authorization"), false);
    const path = new URL(request.url).pathname;
    calls.push(path);
    return Response.json(null, { status: paths.get(path) });
  };
  await checkSiteServices(origin, paths, fetcher);
  for (const path of [
    "//other/api/public",
    "/api/../other",
    "/api/public?who=x",
  ]) {
    await assert.rejects(
      checkSiteServices(origin, new Map([[path, 200]]), fetcher),
    );
  }
  assert.deepEqual(calls, [...paths.keys()]);
  assert.equal(readWebServices([]).checks.size, 0);
  assert.throws(() => readWebServices(["../other"]));
});

test("service checks reject a fallback page, upstream errors and an open private endpoint", async () => {
  const verify = (response: Response, expected = 200) =>
    checkSiteServices(
      siteAddress("production"),
      new Map([["/api/check", expected]]),
      async () => response,
    );
  await assert.rejects(verify(new Response("fallback", { headers })));
  await assert.rejects(verify(Response.json(null), 405));
  const retry = Date.now() + 60_000;
  await assert.rejects(
    verify(
      Response.json(null, { status: 502, headers: { "Retry-After": "60" } }),
    ),
    (error: Error & { retryAt?: number }) => (error.retryAt ?? 0) >= retry,
  );
});

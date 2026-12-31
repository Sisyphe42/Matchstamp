import { test } from "node:test";
import assert from "node:assert/strict";
import { blank } from "../src/core";
import { example } from "../plugins/splatoon3/model/workspaceCore";
import type { Profile } from "../src/model";
import type { Vault } from "../src/storage";
import {
  defaultRouteFor,
  formatHash,
  parseHash,
  resolveRoute,
} from "../src/host/router";

test("formatHash and parseHash roundtrip ASCII, Chinese, spaces, special chars, subpaths and sorted query params", () => {
  const hash = formatHash({
    gameId: "splatoon3",
    profileId: "档案 1/test".replace("/", "-"),
    page: "battles",
    subpath: ["回放 01", "a&b=c?d#e+f", "中文片段"],
    query: {
      z: "最后",
      a: "1 2&3",
      empty: "",
      missing: undefined,
      m: "mid+val",
    },
  });
  assert.equal(
    hash,
    "#/g/splatoon3/p/%E6%A1%A3%E6%A1%88%201-test/battles/%E5%9B%9E%E6%94%BE%2001/a%26b%3Dc%3Fd%23e%2Bf/%E4%B8%AD%E6%96%87%E7%89%87%E6%AE%B5?a=1%202%263&m=mid%2Bval&z=%E6%9C%80%E5%90%8E",
  );
  const parsed = parseHash(hash);
  assert.deepEqual(parsed, {
    kind: "canonical",
    gameId: "splatoon3",
    profileId: "档案 1-test",
    page: "battles",
    subpath: ["回放 01", "a&b=c?d#e+f", "中文片段"],
    query: {
      a: "1 2&3",
      m: "mid+val",
      z: "最后",
    },
  });
  assert.equal(
    formatHash({
      gameId: "my-game_1",
      profileId: "p1",
      page: "home",
      subpath: [],
      query: { b: "2", a: "1" },
    }),
    "#/g/my-game_1/p/p1/home?a=1&b=2",
  );
  assert.deepEqual(parseHash("#/g/my-game_1/p/p1/home/"), {
    kind: "canonical",
    gameId: "my-game_1",
    profileId: "p1",
    page: "home",
    subpath: [],
    query: {},
  });
});

test("parseHash handles legacy shortcuts and empty hashes", () => {
  assert.deepEqual(parseHash(""), { kind: "empty" });
  assert.deepEqual(parseHash("#"), { kind: "empty" });
  for (const name of ["mcp", "ai", "watch", "demo-media"] as const) {
    assert.deepEqual(parseHash("#" + name), { kind: "legacy", name });
    assert.deepEqual(parseHash(name), { kind: "legacy", name });
  }
  assert.equal(parseHash("#mcp/extra").kind, "invalid");
  assert.equal(parseHash("#ai?tab=1").kind, "invalid");
});

test("parseHash rejects malformed encoding, path traversal and prototype keys in paths and query", () => {
  const invalidHashes = [
    "#/unknown",
    "#/g/splatoon3/p/p1",
    "#/g/splatoon3/p/p1/",
    "#/g/splatoon3/p/p1/page//sub",
    "#/g/splatoon3/p/p1/page/%E0%A4%A",
    "#/g/splatoon3/p/p1/page?bad=%E0%A4%A",
    "#/g/splatoon3/p/p1/..",
    "#/g/splatoon3/p/p1/page/%2e%2e",
    "#/g/splatoon3/p/p1/page/.",
    "#/g/splatoon3/p/p1/page/a%2Fb",
    "#/g/splatoon3/p/p1/page/line%0Abreak",
    "#/g/__proto__/p/p1/home",
    "#/g/splatoon3/p/constructor/home",
    "#/g/splatoon3/p/p1/prototype",
    "#/g/splatoon3/p/p1/home/toString",
    "#/g/splatoon3/p/p1/home?__proto__=evil&keep=ok",
    "#/g/splatoon3/p/p1/home?constructor=x&keep=ok",
    "#/g/splatoon3/p/p1/home?prototype=y&keep=ok",
    "#/g/splatoon3/p/p1/home?toString=z&keep=ok",
  ];
  for (const raw of invalidHashes) {
    assert.deepEqual(parseHash(raw), { kind: "invalid", raw });
  }

  assert.throws(() =>
    formatHash({ gameId: "__proto__", profileId: "p1", page: "home" }),
  );
  assert.throws(() =>
    formatHash({ gameId: "splatoon3", profileId: "p1", page: "a/b" }),
  );
  assert.throws(() =>
    formatHash({
      gameId: "splatoon3",
      profileId: "p1",
      page: "home",
      subpath: [".."],
    }),
  );
});

test("resolveRoute returns ok, missing-plugin with preserved profiles, and missing-profile with fallback", () => {
  const s3 = example();
  const custom: Profile = {
    ...blank("自定义档案"),
    game: { id: "arena-x", name: "Arena X", style: "arena" },
  };
  const vault: Vault = {
    profiles: [s3, custom],
    current: custom.id,
    rev: 3,
  };

  const okRoute = defaultRouteFor(custom, "battles", ["m1"], { tab: "all" });
  const ok = resolveRoute(okRoute, vault, {
    availableGameIds: new Set(["splatoon3", "arena-x"]),
  });
  assert.equal(ok.status, "ok");
  assert.equal(ok.profile.id, custom.id);

  const missingPlugin = resolveRoute(defaultRouteFor(s3, "home"), vault, {
    availableGameIds: new Set(["arena-x"]),
    removedBuiltins: new Set(["splatoon3"]),
  });
  assert.equal(missingPlugin.status, "missing-plugin");
  assert.equal(missingPlugin.gameId, "splatoon3");
  assert.deepEqual(
    missingPlugin.profiles.map((p) => p.id),
    [s3.id],
  );

  const missingPluginEmpty = resolveRoute(
    {
      kind: "canonical",
      gameId: "splatoon3",
      profileId: "absent",
      page: "home",
      subpath: [],
      query: {},
    },
    { profiles: [custom], current: custom.id, rev: 1 },
    {
      availableGameIds: new Set(["arena-x"]),
      removedBuiltins: new Set(["splatoon3"]),
    },
  );
  assert.equal(missingPluginEmpty.status, "missing-plugin");
  assert.deepEqual(missingPluginEmpty.profiles, []);

  const missingProfile = resolveRoute(
    {
      kind: "canonical",
      gameId: "arena-x",
      profileId: "does-not-exist",
      page: "home",
      subpath: [],
      query: {},
    },
    vault,
    { availableGameIds: new Set(["splatoon3", "arena-x"]) },
  );
  assert.equal(missingProfile.status, "missing-profile");
  assert.equal(missingProfile.fallbackProfile?.id, custom.id);

  const unavailableGame = resolveRoute(defaultRouteFor(s3), vault, {
    availableGameIds: new Set(["arena-x"]),
  });
  assert.equal(unavailableGame.status, "missing-profile");
  assert.equal(unavailableGame.fallbackProfile?.id, custom.id);
});

import assert from "node:assert/strict";
import test from "node:test";
import { destination } from "../plugins/splatoon3/server/proxy";
import { readStatInkIncremental } from "../plugins/splatoon3/import/communitySync";
import { backup, blank, restore } from "../src/core";
import { searchText } from "../plugins/splatoon3/model/workspaceCore";
import { settlementCounts } from "../plugins/splatoon3/model/metrics";
import { coopSummary } from "../plugins/splatoon3/import/coopImport";
import {
  parseStatInk,
  commitImport,
  planImport,
  undoBatch,
} from "../plugins/splatoon3/import/importer";
import { parseStatInkCoop } from "../plugins/splatoon3/import/coopImport";
import { statDetailTarget } from "../plugins/splatoon3/import/statPath";
import { readStatDetail, auditHistory } from "../plugins/splatoon3/import/statReview";

const id = "01234567-1234-4234-8234-123456789abc";
const user = { id: 1, screen_name: "abc" };
const battle = {
  user,
  id,
  lobby: { key: "event" },
  rule: { key: "area" },
  result: "win",
  our_team_members: [],
  their_team_members: [],
};
const shift = { user, id, clear_waves: 3 };
const link = ["https:", "", "stat.ink", "@abc", "spl3", id].join("/");
const quiet = () => {};
test("detail fetch strips query and fragment, and cannot forward credentials", async () => {
  const target = statDetailTarget(link + "?a=1#b", "vs", "");
  assert.equal(target.user, "abc");
  assert.equal(target.path, "/api/v3/battle/" + id);
  assert.ok(destination("stat.ink", target.path, ""));
  assert.equal(destination("stat.ink", target.path, "Bearer test"), undefined);
  for (const suffix of ["/", "?a=1", "/x", "%2e"])
    assert.equal(destination("stat.ink", target.path + suffix, ""), undefined);
  for (const bad of [
    link.replace("stat.ink", "stat.ink.invalid"),
    link.replace("spl3", "salmon3"),
    link + "/x",
    id,
  ])
    assert.throws(() => statDetailTarget(bad, "vs", ""));
  assert.throws(() => statDetailTarget(link, "vs", "wrong"));
  const result = await readStatDetail(link, "vs", "", async (path, auth) => {
    assert.equal(auth, false);
    assert.equal(path, target.path);
    return battle;
  });
  assert.equal(result.parsed.rows[0].sourceId, id);
  const coop = await readStatDetail(id, "coop", "abc", async (path, auth) => {
    assert.equal(auth, false);
    assert.equal(path, "/api/v3/salmon/" + id);
    return shift;
  });
  assert.equal(coop.parsed.rows[0].sourceId, id);
  await assert.rejects(
    readStatDetail(id, "coop", "abc", async () => battle),
    /类型/,
  );
  await assert.rejects(
    readStatDetail(id, "coop", "wrong", async () => shift),
    /账号/,
  );
  await assert.rejects(
    readStatDetail(id, "coop", "abc", async () => ({ ...shift, id: "other" })),
    /编号/,
  );
});
test("history compares both directions, while incremental surfaces only changes", async () => {
  const local = {
    battles: parseStatInk([
      battle,
      { ...battle, id: "old" },
      { ...battle, id: "repeat" },
    ]).rows,
    coops: [],
  };
  const before = structuredClone(local);
  const rows = [
    { ...battle, event: { name: { en_US: "Test" } } },
    { ...battle, id: "fresh" },
    { ...battle, id: "repeat" },
  ];
  const audit = await auditHistory("abc", "vs", local, async () => rows, quiet);
  assert.match(
    audit.status,
    /本地缺少 1 · 可补全 1 · 无需补全 1 · 公开列表未见 1/,
  );
  const inc = await readStatInkIncremental(
    "abc",
    local.battles,
    async () => rows,
    quiet,
    { enrichKnown: true },
  );
  assert.equal(inc.matchedNew, 1);
  assert.equal(inc.parsed.rows.length, 2);
  assert.equal(inc.parsed.rows[0].eventName, "Test");
  assert.deepEqual(local, before);
});
test("matching all recent upload IDs still allows an explicit enrichment read", async () => {
  const record = { ...battle, uuid: "12345678-1234-4234-8234-123456789abc" };
  const local = parseStatInk([record]).rows;
  assert.equal(local[0].extra?.["上传编号"], record.uuid);
  const result = await readStatInkIncremental(
    "abc",
    local,
    async (_path, auth) =>
      auth ? [record.uuid] : [{ ...record, cash_after: 0 }],
    quiet,
    { matchedOnly: true, enrichKnown: true },
  );
  assert.equal(result.matchedNew, 0);
  assert.equal(result.parsed.rows[0].cashAfter, 0);
});

test("partial history never infers absence from an incomplete list", async () => {
  const local = { battles: [], coops: parseStatInkCoop([shift]).rows };
  const page = Array.from({ length: 100 }, (_, i) => ({
    ...shift,
    id: "new" + i,
  }));
  const scan = await auditHistory(
    "abc",
    "coop",
    local,
    async (path) => {
      if (path.endsWith("=1")) return page;
      throw Object.assign(Error("拒绝"), { status: 403 });
    },
    quiet,
  );
  assert.equal(scan.failedPage, 2);
  assert.match(scan.status, /仅核对已读部分/);
  assert.doesNotMatch(scan.status, /公开列表未见/);
  await assert.rejects(
    auditHistory("abc", "coop", local, async () => page, quiet),
    /重复/,
  );
  const bad = await auditHistory(
    "abc",
    "coop",
    local,
    async () => [
      { ...shift, id: "a", clear_waves: 1 },
      { id: "b", user, our_team_members: [] },
    ],
    quiet,
  );
  assert.equal(bad.parsed.errors.length, 1);
  assert.doesNotMatch(bad.status, /公开列表未见/);
});

test("cloud enrichment survives backup and undo retains later notes", () => {
  const profile = blank("cloud");
  profile.battles = parseStatInk([battle]).rows;
  const incoming = parseStatInk([
    {
      ...battle,
      event: { name: { en_US: "Curling Hurl" } },
      note: "公开笔记",
      cash_before: 0,
      user_agent: { name: "TestCollector" },
    },
  ]).rows;
  const batch = commitImport(
    profile,
    planImport(profile.battles, incoming),
    "cloud",
    {},
    "",
  );
  const restored = restore(backup(profile));
  const b = restored.battles[0];
  assert.equal(b.cashBefore, 0);
  assert.match(searchText(b), /curling hurl/);
  assert.match(searchText(b), /testcollector/);
  assert.match(searchText(b), /公开笔记/);
  b.notes = "本地笔记";
  undoBatch(restored, batch);
  assert.equal(restored.battles[0].notes, "本地笔记");
  assert.equal(restored.battles[0].cashBefore, undefined);
  assert.equal(restored.battles[0].eventName, undefined);
  assert.doesNotMatch(searchText(restored.battles[0]), /公开笔记/);
});
test("statistics exclude private battles and separate rewards from forecasts", () => {
  const b = {
    ...parseStatInk([battle]).rows[0],
    issue: undefined,
    festDragon: "10x",
  };
  assert.deepEqual(
    settlementCounts([
      b,
      { ...b, lobby: "private" },
      { ...b, issue: "unknown" },
      { ...b, mode: "tricolor" },
    ]),
    { events: 1, multipliers: 1, conchClashes: 0 },
  );
  const rows = parseStatInkCoop([
    { ...shift, job_point: 0, guessed_king_salmonid: { key: "dragon" } },
    { ...shift, id: "private", private: true, job_point: 100 },
  ]).rows;
  assert.deepEqual(coopSummary(rows).rewards, { points: 0, samples: 1 });
  assert.equal(coopSummary(rows).kingSeen, 0);
  assert.deepEqual(coopSummary(rows, true).rewards, {
    points: 100,
    samples: 1,
  });
});

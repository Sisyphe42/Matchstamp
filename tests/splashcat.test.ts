import "../src/bootstrapCore";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import assert from "node:assert/strict";
import "../src/host/registry/builtins";
import { communityServer } from "../plugins/splatoon3/server/proxy";
import { splashRequest } from "../plugins/splatoon3/import/splashcatRequest";
import { splashPath } from "../plugins/splatoon3/import/splashcatPath";
import { readSplashcat, type SplashOptions } from "../plugins/splatoon3/import/splashcat";
import {
  planImport,
  commitImport,
  linked,
  undoBatch,
  updateBattle,
  parseStatInk,
  planWrites,
} from "../plugins/splatoon3/import/importer";
import { parseSplatNet } from "../plugins/splatoon3/import/splatnetExport";
import { backup, restore, blank } from "../src/core";
import { searchText } from "../plugins/splatoon3/model/workspaceCore";

const match = "20260102T120000_11111111-1111-1111-1111-111111111111";
const username = "tester";
const label = (stringZhCn: string) => ({ name: { stringZhCn } });
function team(ours: boolean) {
  return {
    isMyTeam: ours,
    score: ours ? 99 : 89,
    players: Array.from({ length: 4 }, (_, i) => ({
      name: "Player " + i,
      isSelf: ours && i === 1,
      disconnect: false,
      weapon: { ...label("武器 " + i), sub: label("副武器") },
      kills: 7 + i,
      assists: 3,
      deaths: 2,
      specials: 4,
      paint: 891,
      nameplateBadge1: { splatnetId: 7 },
      headGear: {
        primaryAbility: label("主技能"),
        secondaryAbilities: [label("副技能"), null],
      },
    })),
  };
}
const node = {
  id: "match_node",
  splatnetId: match,
  dataType: "splashcat",
  vsMode: "BANKARA",
  anarchyMode: "OPEN",
  anarchyPointChange: 0,
  vsRule: "LOFT",
  vsStage: label("场地"),
  judgement: "WIN",
  knockout: "NEITHER",
  duration: 315,
  playedTime: "2026-01-02T12:00:00Z",
  teams: [team(false), team(true)],
};
function page(nodes: object[], startCursor: string | null = null, id = "u") {
  return {
    data: {
      userByUsername: {
        username,
        id,
        battles: {
          edges: nodes.map((node) => ({ node })),
          pageInfo: { startCursor, hasPreviousPage: !!startCursor },
          totalCount: 100,
        },
      },
    },
  };
}
const read = (
  get: SplashOptions["get"],
  options: Partial<SplashOptions> = {},
) =>
  readSplashcat({ get, username, range: "history", battles: [], ...options });

test("Splashcat translates English assets in new and restored matches and keeps supplied Chinese", async () => {
  const english = (stringEnUs: string) => ({ name: { stringEnUs } });
  const ours = team(true);
  Object.assign(ours.players[1], {
    name: "Rush",
    weapon: {
      ...english("Splat Roller"),
      sub: english("Curling Bomb"),
      special: english("Big Bubbler"),
    },
    clothingGear: {
      gear: { ...english("White Tee"), brand: english("SquidForce") },
      primaryAbility: english("Comeback"),
      secondaryAbilities: [english("Ink Saver (Sub)")],
    },
  });
  const { parsed } = await read(async () =>
    page([
      { ...node, vsStage: english("Wahoo World"), teams: [ours, team(false)] },
    ]),
  );
  assert.deepEqual(parsed.errors, []);
  const [b] = parsed.rows;
  assert.equal(b.stage, "醋饭海洋世界");
  assert.equal(b.weapon, "斯普拉滚筒");
  const me = b.players![0][1];
  assert.equal(me.name, "Rush");
  assert.equal(me.special, "巨大防护罩");
  assert.equal(me.sub, "冰壶炸弹");
  assert.equal(me.gear![0].main, "主技能");
  assert.deepEqual(me.gear![1], {
    slot: "clothing",
    name: "鱿鱼T恤 白色",
    brand: "战斗鱿鱼",
    main: "回归",
    subs: ["副武器效率提升"],
  });
  const old = structuredClone(b);
  old.weapon = "Splat Roller";
  old.players![0][1].special = "Big Bubbler";
  const restored = restore(backup({ ...blank("旧记录"), battles: [old] }));
  assert.equal(planImport(restored.battles, [b])[0].type, "repeat");
});

test("fixed public request rejects extra inputs, credentials and arbitrary targets", async (t) => {
  const path = splashPath(username, null);
  for (const p of [
    path + "&query=bad",
    path + "&username=someone",
    "/graphql",
    path + "&before=%2E%2E",
  ])
    assert.equal(splashRequest(p), undefined);
  let calls = 0;
  const handler = communityServer(async (url, init) => {
    calls++;
    const target = new URL(String(url));
    assert.equal(target.hostname, "splashcat.ink");
    assert.equal(target.pathname, "/graphql");
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "error");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("authorization"), null);
    assert.equal(headers.get("cookie"), null);
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.variables, { username, before: null, gear: true });
    assert.match(body.query, /^query MatchstampHistory/);
    assert.doesNotMatch(body.query, /mutation|nplnId|uploaderAgentExtra/i);
    return Response.json(page([node]));
  });
  const server = createServer((req, res) =>
    handler(req, res, () => assert.fail()),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const origin = ["http:", "", "127.0.0.1:" + addr.port].join("/");
  const req = (headers: Record<string, string>) =>
    fetch(origin + "/__matchstamp/read", {
      method: "POST",
      headers: {
        origin,
        "X-Matchstamp-Site": "splashcat.ink",
        "X-Matchstamp-Path": path,
        cookie: "ignore",
        ...headers,
      },
    });
  assert.equal((await req({ authorization: "Bearer test" })).status, 400);
  assert.equal(
    (await req({ "X-Matchstamp-Local-Key": "stat.ink" })).status,
    400,
  );
  assert.equal(
    (await req({ "X-Matchstamp-Path": path + "&query=extra" })).status,
    400,
  );
  assert.equal((await req({})).status, 200);
  assert.equal(calls, 1);
});
test("native settlement keeps zero, gear and assists, rejects ambiguous players", async () => {
  const bad = team(true);
  bad.players[2].isSelf = true;
  const { parsed } = await read(async () =>
    page([node, { ...node, id: "bad", teams: [bad, team(false)] }]),
  );
  assert.equal(parsed.errors.length, 1);
  assert.equal(parsed.rows.length, 1);
  const p = blank("test");
  p.battles = parsed.rows;
  const [b] = restore(backup(p)).battles;
  assert.deepEqual(
    [
      b.source,
      b.account,
      b.sourceId,
      b.stage,
      b.mode,
      b.lobby,
      b.weapon,
      b.ours,
      b.theirs,
      b.rankExpChange,
      b.ko,
    ],
    [
      "Splashcat",
      "u",
      node.id,
      "场地",
      "yagura",
      "bankara_open",
      "武器 1",
      99,
      89,
      0,
      false,
    ],
  );
  assert.equal(b.issue, undefined);
  assert.deepEqual([b.kills, b.assists, b.totalKills], [5, 3, 8]);
  assert.deepEqual(b.players?.[0][1].gear?.[0].subs, ["副技能"]);
  assert.equal(b.players?.[0][1].nameplate?.badges?.[0], "7");
});
test("tricolor and missing disconnected stats stay archived", async () => {
  const enemy = team(false);
  Object.assign(enemy.players[0], {
    disconnect: true,
    kills: null,
    assists: null,
  });
  const fest = {
    ...node,
    vsMode: "FEST",
    splatfestMode: "PRO",
    vsRule: "TURF_WAR",
    splatfestCloutMultiplier: "DECUPLE",
    teams: [{ ...team(true), paintRatio: 0.53 }, enemy],
  };
  const {
    parsed: {
      rows: [tri, b],
    },
  } = await read(async () =>
    page([
      fest,
      {
        ...fest,
        id: "tri",
        teams: [...fest.teams, { ...team(false), paintRatio: 0.1 }],
      },
    ]),
  );
  assert.equal(b.issue, "存在掉线");
  assert.equal(b.players?.[1][0].kills, undefined);
  assert.deepEqual(
    [b.festDragon, b.ours, b.ko, b.lobby],
    ["10x", 53, undefined, "splatfest_challenge"],
  );
  assert.deepEqual(
    [tri.mode, tri.third, tri.issue],
    ["tricolor", 10, "三队比赛"],
  );
});
test("cursor checks, partial recovery, cancellation, duplicate pages and account switches", async () => {
  const first = page([node], "next");
  await assert.rejects(
    read(async () => first),
    /分页/,
  );
  await assert.rejects(
    read(async (p) =>
      p.includes("before") ? page([node], null, "other") : first,
    ),
    /账号/,
  );
  await assert.rejects(
    read(async () => ({ ...first, errors: [{}] })),
    /完整结算/,
  );
  const c = new AbortController();
  await assert.rejects(
    read(
      async () => {
        c.abort();
        return first;
      },
      { signal: c.signal },
    ),
    { name: "AbortError" },
  );
  const res = await read(async (p) =>
    p.includes("before") ? { errors: [{}] } : first,
  );
  assert.deepEqual(res.resume, { username, account: "u", before: "next" });
  assert.equal(res.parsed.rows.length, 1);
  assert.match(res.status, /中断/);
  const resumed = await read(
    async (p) => {
      assert.equal(p, splashPath(username, "next"));
      return page([{ ...node, id: "next" }]);
    },
    { cursor: res.resume },
  );
  assert.equal(resumed.resume, undefined);
  const caught = await read(async () => first, {
    range: "incremental",
    battles: res.parsed.rows,
  });
  assert.match(caught.status, /整页已入库/);
  const degraded = await read(async (p) =>
    p.includes("gear=0")
      ? page([node])
      : { errors: [{ path: ["players", 0, "nameplateBadge1"] }] },
  );
  assert.match(degraded.status, /未能读取装备/);
});

test("cross-site matches require approval in both directions and survive restoration", async () => {
  const [splash] = (await read(async () => page([node]))).parsed.rows;
  const uuid = "d0c722b6-726b-5838-91b1-c2126c67544f";
  assert.equal(splash.extra?.["上传编号"], uuid);
  const stat = parseStatInk([
    {
      uuid,
      id: "stat-id",
      user: { id: 7 },
      result: "win",
      lobby: { key: "bankara_open" },
      rule: { key: "yagura" },
      stage: { key: "other-language" },
      our_team_members: [],
      their_team_members: [],
      note: "public",
    },
  ]).rows[0];
  for (const [first, second] of [
    [splash, stat],
    [stat, splash],
  ]) {
    const profile = blank("test");
    profile.battles = [first];
    const plan = planImport(profile.battles, [second]);
    assert.equal(plan[0].type, "candidate");
    assert.equal(plan[0].target?.id, first.id);
    assert.equal(planWrites(plan, {}).size, 0);
    const batch = commitImport(profile, plan, "cloud", { 1: "merge" }, "");
    const p = restore(backup(profile));
    assert.equal(p.battles.length, 1);
    assert.equal(p.battles[0].sourceNote, "public");
    assert.match(searchText(p.battles[0]), /splashcat/);
    assert.equal(planImport(p.battles, [second])[0].type, "repeat");
    assert.throws(
      () => planImport(p.battles, [{ ...splash, account: "different" }]),
      /账号/,
    );
    updateBattle(p, {
      ...p.battles[0],
      notes: "保留我的笔记",
      extra: { ...p.battles[0].extra, 手改字段: "notes" },
    });
    undoBatch(p, batch);
    assert.equal(p.battles[0].notes, "保留我的笔记");
    assert.equal(p.battles[0].extra?.["手改字段"], "notes");
    assert.equal(planImport(p.battles, [second])[0].type, "candidate");
  }
});
test("undoing a merge out of order keeps only later source links", async () => {
  const [splash] = (await read(async () => page([node]))).parsed.rows;
  const p = blank("test");
  p.battles = [{ ...splash, source: "SplatNet 3", sourceId: "local" }];
  const stat = { ...splash, source: "stat.ink" as const, sourceId: "stat" };
  const merge = (row: typeof splash) =>
    commitImport(p, planImport(p.battles, [row]), "cloud", { 1: "merge" }, "");
  const first = merge(splash);
  const second = merge(stat);
  assert.equal(linked(p.battles[0]).length, 2);
  undoBatch(p, first);
  assert.equal(planImport(p.battles, [splash])[0].type, "candidate");
  assert.equal(planImport(p.battles, [stat])[0].type, "repeat");
  undoBatch(p, second);
  assert.deepEqual(linked(p.battles[0]), []);
});
test("SplatNet detail and native rows share a match key and support explicit separation", async () => {
  const [b] = (await read(async () => page([node]))).parsed.rows;
  const localTeam = (ours: boolean) => ({
    players: team(ours).players.map((p) => ({
      name: p.name,
      isMyself: p.isSelf,
      weapon: { name: "weapon" },
      result: {
        kill: p.kills,
        assist: p.assists,
        death: p.deaths,
        special: p.specials,
      },
    })),
  });
  const localParsed = await parseSplatNet({
    type: "VS",
    data: {
      type: "VsInfo",
      detail: {
        id: btoa("VsHistoryDetail-u-local:RECENT:" + match),
        vsStage: { name: "stage" },
        vsMode: { mode: "BANKARA" },
        bankaraMatch: { mode: "OPEN" },
        vsRule: { rule: "LOFT" },
        playedTime: node.playedTime,
        duration: 315,
        judgement: "WIN",
        myTeam: localTeam(true),
        otherTeams: [localTeam(false)],
      },
    },
  });
  assert.deepEqual(localParsed.errors, []);
  const [local] = localParsed.rows;
  assert.equal(local.extra?.["上传编号"], b.extra?.["上传编号"]);
  const p = blank("test");
  p.battles = [local];
  const plan = planImport(p.battles, [b]);
  assert.equal(plan[0].type, "candidate");
  commitImport(p, plan, "cloud", { 1: "separate" }, "");
  assert.equal(p.battles.length, 2);
  assert.equal(planImport(p.battles, [b])[0].type, "repeat");
  const other = { ...b, id: "new", sourceId: "other" };
  assert.equal(planImport(p.battles, [other])[0].type, "conflict");
  assert.deepEqual(
    planImport([], [b, other]).map((i) => i.type),
    ["new", "conflict"],
  );
  assert.throws(
    () => planImport([], [b, { ...other, account: "other" }]),
    /账号/,
  );
});

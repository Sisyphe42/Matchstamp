import assert from "node:assert/strict";
import test from "node:test";
import { readSendou } from "../plugins/splatoon3/import/sendou";

const map = { mode: "SZ", stage: { id: 22, name: "Marlin Airport" } };
const queue = {
  teamAlpha: { id: 17, score: 1, players: [{ userId: 12 }] },
  teamBravo: { id: 42, score: 0, players: [] },
  mapList: [
    { map, winnerTeamId: 17, ko: null },
    { map: { ...map, mode: "TC" }, winnerTeamId: null, ko: null },
  ],
};

test("Sendou 选手摘要只显示指定资料，区分社区段位与游戏段位", async () => {
  const result = await readSendou("user", " 12 ", async (path) => {
    assert.equal(path, "/api/user/12");
    return {
      id: 12,
      name: "Ink",
      discordId: "123456789012345678",
      inGameName: "Ink#1111",
      currentRank: { season: 7, tier: { name: "GOLD", isPlus: true } },
      weaponPool: [
        { name: "Splattershot" },
        { name: "Splattershot Jr." },
        { name: "New Weapon" },
      ],
      teams: [{ id: 21 }, { id: 22 }],
    };
  });
  assert.deepEqual(result, {
    title: "Ink · #12",
    lines: [
      "游戏名 · Ink#1111",
      "Sendou 第 7 赛季 · GOLD+",
      "武器池 · 斯普拉射击枪、新叶射击枪、New Weapon",
      "主队 · #21",
    ],
  });
});

test("SendouQ 对局分开显示有胜方的局和待赛地图", async () => {
  const result = await readSendou("sendouq", "34", async (path) => {
    assert.equal(path, "/api/sendouq/match/34");
    return queue;
  });
  assert.equal(result.title, "SendouQ #34");
  assert.match(result.lines[0], /#17.*1 ∶ 0.*#42/);
  assert.match(result.lines[1], /真格区域 · Marlin Airport · 队伍 #17 胜$/);
  assert.match(result.lines[2], /真格塔楼 · Marlin Airport · 待赛$/);
});

test("进行中比赛只补读对应比赛，并传递场地翻译函数", async () => {
  for (const lobby of ["sendouq", "tournament"]) {
    const paths: string[] = [];
    const result = await readSendou(
      "active",
      "12",
      async (path) => {
        paths.push(path);
        if (paths.length === 1) return { lobby, matchId: 34, tournamentId: 3 };
        if (lobby === "sendouq") return queue;
        return {
          teamOne: { id: 17, score: 1 },
          teamTwo: { id: 42, score: 0 },
          bracketName: "Top 8",
          roundName: "Finals",
          mapList: [{ map, winnerTeamId: 17, ko: true }],
        };
      },
      (stage) => (stage === "Marlin Airport" ? "机场" : stage),
    );
    assert.deepEqual(paths, [
      "/api/user/12/active-match",
      lobby === "sendouq"
        ? "/api/sendouq/match/34"
        : "/api/tournament-match/34",
    ]);
    assert.match(result.title, /选手 #12.*#34/);
    assert.match(result.lines.join(" "), /机场/);
    if (lobby === "tournament") {
      assert.equal(result.lines[0], "Top 8 · Finals");
      assert.match(result.lines.at(-1)!, /机场 · 队伍 #17 胜 · KO/);
    }
  }
});

test("没有比赛与对阵待定是正常空结果", async () => {
  const idle = await readSendou("active", "5", async () => ({
    matchId: null,
    lobby: null,
  }));
  assert.deepEqual(idle.lines, ["当前没有进行中的比赛。"]);
  const scheduled = await readSendou("tournament", "23", async () => ({
    teamOne: null,
    teamTwo: null,
    mapList: null,
  }));
  assert.deepEqual(scheduled.lines, ["对阵待定"]);
});

test("拒绝异常 ID、错配选手和异常上游字段，不跟随未知路径", async () => {
  for (const id of ["", "0", "-1", "1/ids", "1?x", "9007199254740992"]) {
    await assert.rejects(
      readSendou("user", id, async () => assert.fail()),
      /正整数/,
    );
  }
  await assert.rejects(
    readSendou("user", "4", async () => ({ id: 5, name: "a" })),
    /格式/,
  );
  await assert.rejects(
    readSendou("sendouq", "4", async () => ({ ...queue, mapList: [{}] })),
    /格式/,
  );
  for (const bad of [
    { lobby: "active", matchId: 7 },
    { lobby: "sendouq", matchId: "../" },
  ]) {
    let calls = 0;
    await assert.rejects(
      readSendou("active", "4", async () => {
        calls++;
        return bad;
      }),
      /格式/,
    );
    assert.equal(calls, 1);
  }
});

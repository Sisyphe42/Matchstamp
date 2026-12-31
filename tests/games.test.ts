import "../src/bootstrapCore";
import test from "node:test";
import assert from "node:assert/strict";
import { produce } from "immer";
import type { Game, Profile } from "../src/model";
import type { Vault } from "../src/storage";
import { backup, blank, restore } from "../src/core";
import { example } from "../plugins/splatoon3/model/workspaceCore";
import {
  activate,
  gameId,
  gamesIn,
  newGame,
  pickProfile,
  profilesFor,
  recordCount,
  renameGame,
} from "../src/games";

function legacy(): Vault {
  const demo = example();
  demo.media.push({
    id: "video",
    kind: "video",
    name: "本地录像",
    marks: [{ id: "mark", time: 7, title: "旧书签" }],
    links: [{ battleId: demo.battles[0].id, start: 0 }],
  });
  return { profiles: [blank("我的档案"), demo], current: demo.id, rev: 5 };
}
function another(game: Game, name = "我的档案"): Profile {
  return { ...blank(name), game };
}

test("switching from a pre-game vault preserves profiles, media IDs and last selection", () => {
  const initial = legacy(),
    demo = initial.profiles[1];
  const before = JSON.stringify(initial);
  assert.deepEqual(gamesIn(initial), []);
  const g = newGame("  球 场  ", "arena", initial);
  const other = another(g);
  const foreign = produce(initial, (d) => activate(d, other, true));
  assert.equal(JSON.stringify(initial), before);
  assert.equal(gameId(demo), "splatoon3");
  assert.equal(g.id, gameId(foreign.profiles[2]));
  assert.equal(g.name, "球 场");
  assert.deepEqual(foreign.profiles.slice(0, 2), initial.profiles);
  assert.equal(foreign.current, other.id);
  assert.equal(pickProfile(foreign, "splatoon3")?.id, demo.id);
  assert.deepEqual(
    profilesFor(foreign, g.id).map((p) => p.id),
    [other.id],
  );
  const back = produce(foreign, (d) =>
    activate(d, pickProfile(d, "splatoon3")!),
  );
  assert.equal(back.current, demo.id);
  assert.equal(
    back.profiles[1].media.find((m) => m.id === "video")?.links[0].battleId,
    demo.battles[0].id,
  );
  assert.deepEqual(
    JSON.parse(backup(demo)).profile,
    JSON.parse(before).profiles[1],
  );
  assert.equal(gameId(restore(backup(demo))), "splatoon3");
});

test("game-scoped last profiles survive renames, profile removal and stale pointers", () => {
  const db = legacy();
  const g = newGame("高速比赛", "racing", db);
  const a = another(g),
    b = another(g, "档案 2");
  activate(db, a, true);
  activate(db, b, true);
  const unrelated = another(newGame("对战", "tactics", db));
  activate(db, unrelated, true);
  assert.equal(pickProfile(db, g.id)?.id, b.id);
  assert.deepEqual(gamesIn(db), [g, unrelated.game]);
  const renamed = produce(db, (d) => renameGame(d, g.id, "新游戏", "arcade"));
  assert.deepEqual(
    profilesFor(renamed, g.id).map((p) => p.game),
    [a, b].map(() => ({ ...g, name: "新游戏", style: "arcade" })),
  );
  assert.deepEqual(pickProfile(renamed, unrelated.game!.id), unrelated);
  assert.equal(pickProfile(renamed, g.id)?.id, b.id);
  const removed = produce(renamed, (d) => {
    d.profiles = d.profiles.filter((p) => p.id !== b.id);
  });
  assert.equal(pickProfile(removed, g.id)?.id, a.id);
  assert.equal(
    pickProfile({ ...removed, lastProfiles: { [g.id]: unrelated.id } }, g.id)
      ?.id,
    a.id,
  );
  assert.equal(pickProfile(removed, "absent"), undefined);
});

test("backup restoration follows game ID and never merges games by name", () => {
  const db = legacy();
  const g = newGame("第一场", "arena", db);
  const a = another(g);
  activate(db, a, true);
  const snapshot = backup(a);
  renameGame(db, g.id, "第二场", "tactics");
  const fromOldBackup = restore(snapshot);
  activate(db, fromOldBackup, true);
  assert.deepEqual(gamesIn(db), [{ ...g, name: "第二场", style: "tactics" }]);
  assert.equal(pickProfile(db, g.id)?.id, fromOldBackup.id);
  assert.equal(pickProfile(db, g.id)?.game?.name, "第二场");
  const collision = restore(
    backup(another({ ...g, id: "different", name: "第二场" })),
  );
  activate(db, collision, true);
  assert.equal(gameId(pickProfile(db, "different")!), "different");
  assert.equal(pickProfile(db, "different")?.game?.name, "第二场（恢复 2）");
  assert.equal(profilesFor(db, g.id).length, 2);
  assert.equal(profilesFor(db, "splatoon3").length, 2);
});

test("blank or reserved names and invalid metadata cannot take over the built-in game", () => {
  const db = legacy();
  const a = another(newGame("Cyber Race", "racing", db));
  activate(db, a, true);
  for (const name of [
    "",
    "  ",
    "\u200b",
    "Splatoon 3",
    " 斯普拉遁３",
    "ＳＰＬＡＴＯＯＮ 3",
    "Cyber　Race",
    "cyberRace",
  ]) {
    assert.throws(() => newGame(name, "arcade", db));
  }
  assert.throws(() => renameGame(db, "splatoon3", "覆盖", "arena"));
  assert.throws(() => renameGame(db, "unknown", "覆盖", "arena"));
  const b = another(newGame("另一个", "arcade", db));
  activate(db, b, true);
  const unchanged = JSON.stringify(db);
  assert.throws(() => renameGame(db, b.game!.id, "CyberRace", "arena"));
  assert.throws(() => activate(db, a, true));
  assert.throws(() => activate(db, { ...a, game: b.game }));
  assert.throws(() => activate(db, blank("不存在")));
  for (const patch of [
    { id: "splatoon3" },
    { id: "__proto__" },
    { id: "constructor" },
    { id: "" },
    { style: "invalid" },
    { name: 1 },
    { unexpected: true },
  ]) {
    const raw = JSON.parse(backup(a));
    Object.assign(raw.profile.game, patch);
    assert.throws(() => restore(JSON.stringify(raw)), /备份结构/);
  }
  // M10: existing custom game backups stay structurally valid even if display name matches a reserved alias.
  const aliasRaw = JSON.parse(backup(a));
  aliasRaw.profile.game.name = "Splatoon 3";
  assert.equal(restore(JSON.stringify(aliasRaw)).game?.id, a.game!.id);
  assert.throws(() => newGame("Splatoon 3", "arena", db));
  assert.throws(() => renameGame(db, b.game!.id, "Splatoon 3", "arena"));
  assert.equal(JSON.stringify(db), unchanged);
});

test("recordCount sums battles, standalone coops and extra collections without double counting", () => {
  const p = blank("混合计数");
  p.battles = [example().battles[0]];
  p.coops = [example().coops![0]];
  p.collections = { custom: [{ id: "c1" }] };
  assert.equal(recordCount(p), 3);
  p.collections.coop = [{ id: "dup1" }, { id: "dup2" }];
  assert.equal(recordCount(p), 4);
});

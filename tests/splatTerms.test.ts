import "../src/bootstrapCore";
import assert from "node:assert/strict";
import "../src/host/registry/builtins";
import test from "node:test";
import { backup, blank, restore } from "../src/core";
import { searchText } from "../plugins/splatoon3/model/workspaceCore";
import { parseStatInk, planImport } from "../plugins/splatoon3/import/importer";
import {
  coopTideName,
  parseStatInkCoop,
  planCoopImport,
} from "../plugins/splatoon3/import/coopImport";
import { recordedHealth } from "../plugins/splatoon3/model/coopRecording";
import { localizeImportedProfile } from "../plugins/splatoon3/model/splatTerms";

const en = (key: string, en_US: string) => ({ key, name: { en_US } });
const weapon = {
  ...en("sshooter", "Splattershot"),
  sub: en("kyubanbomb", "Suction Bomb"),
  special: en("ultrashot", "Trizooka"),
};
const player = {
  name: "Inkjet",
  weapon,
  me: true,
  disconnected: false,
  gears: {
    headgear: {
      gear: en("cap", "Urchins Cap"),
      brand: "SquidForce",
      primary_ability: en("ink_saver_main", "Ink Saver (Main)"),
      secondary_abilities: ["Swim Speed Up", { key: "quick_respawn" }],
    },
  },
};
const battle = {
  id: 1,
  user: { id: 9 },
  result: "win",
  lobby: { key: "regular" },
  rule: { key: "nawabari" },
  stage: en("sumeshi", "Wahoo World"),
  weapon,
  medals: ["#1 Turf Inker", "First Splat!"],
  our_team_members: [player],
  their_team_members: [{ name: "Fog", weapon: { key: "wakaba" } }],
};
const shift = {
  id: 2,
  user: { id: 9 },
  clear_waves: 3,
  clear_extra: false,
  stage: en("shakespiral", "Sockeye Station"),
  title_before: en("eggsecutive_vp", "Eggsecutive VP"),
  title_after: { name: { zh_CN: "传说" } },
  title_exp_before: 0,
  title_exp_after: 20,
  king_salmonid: en("tatsu", "Horrorboros"),
  guessed_king_salmonid: "Cohozuna",
  players: [
    {
      me: true,
      name: "Rush",
      special: "Killer Wail 5.1",
      uniform: "Berry Gloopsuit",
      weapons: [weapon, null, { key: "kuma_wiper" }],
    },
  ],
  bosses: [
    { boss: en("nabebuta", "Slammin' Lid"), appearances: 3, defeated: 2 },
  ],
  waves: [
    {
      tide: "High Tide",
      event: en("griller", "The Griller"),
      special_uses: { nicedama: { special: "Booyah Bomb", count: 2 } },
    },
  ],
};

test("stat.ink localizes both rosters, gear and medals while preserving aliases and names", () => {
  const [b] = parseStatInk([battle]).rows;
  assert.equal(b.stage, "醋饭海洋世界");
  assert.equal(b.weapon, "斯普拉射击枪");
  assert.equal(b.weaponKey, "sshooter");
  assert.match(searchText(b), /splattershot/);
  assert.deepEqual(b.medals, ["涂墨点数 No.1", "先泼制人"]);
  const p = b.players![0][0];
  assert.equal(p.name, "Inkjet");
  assert.equal(p.weapon, b.weapon);
  assert.equal(p.sub, "吸盘炸弹");
  assert.equal(p.special, "终极发射");
  assert.deepEqual(p.gear, [
    {
      slot: "head",
      name: "海胆BB帽",
      brand: "战斗鱿鱼",
      main: "主武器效率提升",
      subs: ["游泳速度提升", "复活时间缩短"],
    },
  ]);
  assert.equal(b.players![1][0].weapon, "新叶射击枪");
  const [other] = parseStatInk([
    {
      ...battle,
      weapon: "Future Weapon",
      stage: { name: { zh_CN: "新场地", en_US: "Wahoo World" } },
    },
  ]).rows;
  assert.equal(other.weapon, "Future Weapon");
  assert.equal(other.stage, "新场地");
});

test("stat.ink localizes shift details without compacting weapons or losing repeated specials", () => {
  const [c, failed] = parseStatInkCoop([
    shift,
    { ...shift, id: 3, clear_waves: 1, fail_reason: "Time is up" },
  ]).rows;
  assert.equal(c.stage, "新卷堡");
  assert.equal(c.gradeBefore, "传说");
  assert.equal(c.gradePointDelta, 20);
  assert.equal(c.king, "辰龙");
  assert.equal(c.predictedKing, "横纲");
  assert.equal(c.bosses![0].name, "锅盖鱼");
  assert.equal(c.bosses![0].bossKey, "nabebuta");
  assert.equal(coopTideName(c.waves![0].tide), "满潮");
  assert.equal(c.waves![0].event, "烤架鱼进发");
  assert.deepEqual(c.waves![0].specialUses, ["赞气弹", "赞气弹"]);
  const p = c.players![0];
  assert.equal(p.name, "Rush");
  assert.equal(p.special, "扩音器镭射5.1ch");
  assert.equal(p.uniform, "打工防水衣 莓果红");
  assert.deepEqual(p.weapons, ["斯普拉射击枪", "", "熊先生印章刮水刀"]);
  assert.deepEqual(p.weaponKeys, ["sshooter", "", "kuma_wiper"]);
  assert.equal(failed.extra?.["失败原因"], "时间到");
});

test("existing stat.ink data, undo snapshots, filters and recorded health upgrade together", () => {
  const p = blank("历史");
  const [b] = parseStatInk([battle]).rows;
  const [c] = parseStatInkCoop([shift]).rows;
  b.stage = "Wahoo World";
  b.weapon = "Splattershot";
  b.players![0][0].gear![0].main = "Ink Saver (Main)";
  b.notes = "Splattershot";
  p.battles = [b];
  p.history = [{ id: "h", label: "导入", time: 1, after: structuredClone(b) }];
  p.prefs.scope = { fields: { weapon: [b.weapon], stage: [b.stage] } };
  c.stage = "Sockeye Station";
  c.king = "Horrorboros";
  c.recording = { mediaId: "vid", kingHp: { Horrorboros: 0 } };
  p.media = [{ id: "vid", name: "video", kind: "video", marks: [], links: [] }];
  p.coops = [c];
  p.batches = [
    {
      id: "old",
      kind: "coop",
      time: 1,
      name: "打工",
      count: 1,
      coopChanges: [{ before: c, after: c }],
    },
  ];
  const restored = restore(backup(p));
  assert.deepEqual(restored.battles[0], restored.history[0].after);
  assert.equal(restored.battles[0].notes, "Splattershot");
  assert.deepEqual(restored.prefs.scope, {
    fields: { weapon: ["斯普拉射击枪"], stage: ["醋饭海洋世界"] },
  });
  assert.deepEqual(
    restored.coops![0],
    restored.batches[0].coopChanges![0].after,
  );
  assert.deepEqual(recordedHealth(restored.coops![0]), [
    { name: "辰龙", percent: 0 },
  ]);
  assert.equal(
    planImport(restored.battles, parseStatInk([battle]).rows)[0].type,
    "repeat",
  );
  assert.equal(
    planCoopImport(restored.coops!, parseStatInkCoop([shift]).rows)[0].type,
    "repeat",
  );
  assert.deepEqual(restore(backup(restored)).coops, restored.coops);
  b.extra = { 手改字段: "weapon" };
  localizeImportedProfile(p);
  assert.equal(b.weapon, "Splattershot");
  p.game = { id: "custom", name: "自建", style: "arena" };
  b.stage = "Wahoo World";
  localizeImportedProfile(p);
  assert.equal(b.stage, "Wahoo World");
});

test("名牌称号按前后两部分翻译，未知组合与玩家名字原样保留", () => {
  const [c] = parseStatInkCoop([{
    ...shift,
    players: [
      { name: "Legendary Youth", me: true, splashtag_title: "Legendary Salmon Runner" },
      { name: "B", splashtag_title: "Splatlandian Youth" },
      { name: "C", splashtag_title: "Legendary Future Title" },
    ],
  }]).rows;
  assert.equal(c.players![0].name, "Legendary Youth");
  assert.deepEqual(c.players!.map(p => p.title), ["传说的鲑鱼跑爱好者", "蛮颓的年轻人", "Legendary Future Title"]);
  const p = blank("test");
  p.coops = [{ ...c, source: "SplatNet 3", players: [{ name: "D", title: "Splatsville’s Youth" }] }];
  localizeImportedProfile(p);
  assert.equal(p.coops[0].players![0].title, "蛮颓镇的年轻人");
});

import assert from "node:assert/strict";
import test from "node:test";
import { blank, backup, restore } from "../src/core";
import { reviewImport } from "../plugins/splatoon3/import/importIdentity";
import {
  commitImport,
  parseStatInk,
  planImport,
  undoBatch,
} from "../plugins/splatoon3/import/importer";
import {
  commitCoopImport,
  parseStatInkCoop,
  planCoopImport,
  undoCoopBatch,
} from "../plugins/splatoon3/import/coopImport";

const me = { name: "阿墨", number: "0123", me: true };
const mate = { name: "队友", number: "4567" };
function battle(account = 1) {
  return parseStatInk([
    {
      id: account,
      user: { id: account },
      lobby: { key: "regular" },
      rule: { key: "nawabari" },
      result: "win",
      our_team_members: [mate, me],
      their_team_members: [],
    },
  ]).rows[0];
}
function shift(account = 1) {
  return parseStatInkCoop([
    {
      id: account,
      user: { id: account },
      players: [mate, me],
      clear_waves: 3,
    },
  ]).rows[0];
}

test("首次导入只建议本人最新 ID，只有用户选择才改名", () => {
  const p = blank("我的档案");
  const old = battle();
  old.time = 100;
  old.players![0][1].name = "旧名";
  const row = battle();
  row.time = 200;
  const { suggestedName } = reviewImport(p, [old, row]);
  assert.equal(suggestedName, "阿墨#0123");
  assert.equal(reviewImport(p, [shift()]).suggestedName, suggestedName);
  assert.equal(reviewImport(blank("常用"), [row]).suggestedName, undefined);
  const plan = planImport([], [row]);
  assert.throws(
    () => commitImport(p, plan, "a", {}, "", { renameTo: "随意名称" }),
    /名称有变化/,
  );
  assert.equal(p.battles.length, 0);
  commitImport(p, plan, "a", {}, "");
  assert.equal(p.name, "我的档案");
  assert.equal(reviewImport(p, [row]).suggestedName, undefined);
  const other = blank("我的档案");
  commitCoopImport(other, planCoopImport([], [shift()]), "c", {
    renameTo: suggestedName,
  });
  assert.equal(other.name, suggestedName);
  assert.equal(restore(backup(other)).coops?.length, 1);
});

test("对战与打工互查账号，强行导入仅对当前档案与本次预览有效", () => {
  const p = blank("旧档案");
  p.coops = [shift()];
  const b = battle(2);
  const plan = planImport([], [b], "preview");
  const warning = reviewImport(p, [b]).warning!;
  assert.equal(warning.kind, "account");
  assert.match(warning.previous, /阿墨#0123 · 1/);
  const decision = { approvedMismatch: warning.key };
  const save = (profile = p, rows = plan) =>
    commitImport(profile, rows, "b", {}, "", decision);
  assert.throws(
    () => commitImport(p, plan, "b", {}, ""),
    /账号与当前档案不一致/,
  );
  assert.throws(() => save({ ...p, id: "other" }), /账号/);
  assert.throws(() => save(p, planImport([], [battle(2)])), /账号/);
  assert.throws(() => save(p, planImport([], [battle(3)])), /账号/);
  assert.equal(p.batches.length, 0);
  const batch = save();
  assert.equal(p.battles[0].account, "2");
  assert.equal(p.coops[0].account, "1");
  assert.equal(reviewImport(p, [battle(1)]).warning, undefined);
  undoBatch(p, batch);
  assert.equal(p.battles.length, 0);
  assert.equal(reviewImport(p, [battle(2)]).warning?.kind, "account");
});

test("打工强行导入保留原数据和冲突检查，撤销后不残留授权", () => {
  const p = blank("档案");
  p.battles.push(battle());
  const c = shift(2);
  const plan = planCoopImport([], [c], "preview");
  const decision = { approvedMismatch: reviewImport(p, [c]).warning!.key };
  assert.throws(() => commitCoopImport(p, plan, "c"), /账号/);
  const result = commitCoopImport(p, plan, "c", decision);
  assert.equal(result.added, 1);
  assert.equal(p.battles.length, 1);
  assert.equal(undoCoopBatch(p, result.batch), 1);
  assert.throws(() => commitCoopImport(p, plan, "c"), /账号/);
  assert.throws(
    () => planCoopImport([], [shift(), c], "preview"),
    /多个 stat.ink 账号/,
  );
  const extra = { 上传编号: "same" };
  assert.equal(
    planCoopImport([{ ...shift(), extra }], [{ ...c, extra }], "preview")[0]
      .type,
    "conflict",
  );
});

test("同来源改名不报错，跨来源比较本人完整名牌，忽略队友与缺失信息", () => {
  const p = blank("玩家");
  p.battles.push(battle());
  const c = shift();
  c.players![1].name = "新名";
  assert.equal(reviewImport(p, [c]).warning, undefined);
  c.source = "SplatNet 3";
  c.account = "splatnet:other";
  c.players![1].tag = "9898";
  const warning = reviewImport(p, [c]).warning!;
  assert.equal(warning.kind, "tag");
  assert.equal(warning.incoming, "新名#9898");
  assert.throws(
    () => commitCoopImport(p, planCoopImport([], [c]), "x"),
    /名牌/,
  );
  c.players![1].tag = undefined;
  assert.equal(reviewImport(p, [c]).warning, undefined);
  const s = { ...battle(), source: "Splashcat", account: "unrelated" };
  assert.equal(reviewImport(p, [s]).warning, undefined);
  p.battles[0].extra = {
    关联来源: JSON.stringify([JSON.stringify(["Splashcat", "abc", "123"])]),
  };
  assert.equal(reviewImport(p, [s]).warning?.kind, "account");
});

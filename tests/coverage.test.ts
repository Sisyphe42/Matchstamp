import assert from "node:assert/strict";
import test from "node:test";
import { backup, blank, restore } from "../src/core";
import { parseStatInk } from "../src/importer";
import { coopSummary, parseStatInkCoop } from "../src/coopImport";

const user = { id: 1 };
const raw = { id: 1, user, clear_waves: 3 };
test("real export keys preserve headgear, tricolor and zero values", () => {
  const [row] = parseStatInk([{ id: 1, user, result: "win",
    lobby: { key: "regular" }, rule: { key: "tricolor" },
    our_team_members: [{ rank_in_team: 1, signal: 0,
      gears: { headgear: { primary_ability: { key: "comeback" } } } }],
    their_team_members: [], third_team_percent: 25.2, challenge_lose: 0,
  }]).rows;
  assert.equal(row.players?.[0][0].gear?.[0].main, "comeback");
  assert.equal(row.players?.[0][0].signal, 0);
  assert.equal(row.third, 25.2);
  assert.equal(row.challengeLosses, 0);
});

test("extra wave outcome, player metadata, rewards and unknown shifts survive backup", () => {
  const profile = blank("test");
  profile.coops = parseStatInkCoop([
    { ...raw, clear_extra: true, job_point: 215, job_bonus: 0, job_rate: 2.15,
      king_smell: 0, shift: { from: "2026-01-01T00:00:00Z" },
      waves: [{wave: 4, danger_rate: 150, special_uses: {a:{special:{key:"crab"}, count:2}}}],
      players: [{number:"007", uniform:{key:"orange"}, special:{key:"crab"},splashtag_title:"title"}] },
    { ...raw, id: 2, eggstra_work: true },
    { ...raw, id: 3, clear_waves: null },
  ]).rows;
  const [first, second, last] = restore(backup(profile)).coops!;
  assert.deepEqual(first.waves?.[0].specialUses, ["crab", "crab"]);
  assert.equal(first.waves?.[0].cleared, true);
  assert.equal(first.players?.[0].uniform, "orange");
  assert.equal(first.players?.[0].tag, "007");
  assert.equal(first.jobBonus, 0);
  assert.equal(first.jobPoint, 215);
  assert.equal(second.cleared, false);
  assert.equal(last.cleared, undefined);
  assert.equal(coopSummary(profile.coops).clearRate, 0.5);
});

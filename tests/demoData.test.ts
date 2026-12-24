import assert from "node:assert/strict";
import test from "node:test";
import {
  backup,
  example,
  filterRows,
  sessionIndex,
  sortRows,
} from "../src/core";
import { validateBackup } from "../src/validation";

test("demo profile passes strict validateBackup round-trip", () => {
  const demo = example();
  const restored = validateBackup(backup(demo));
  assert.equal(restored.battles.length, 60);
  assert.equal(restored.coops?.length, 12);
  assert.equal(restored.media.length, 2);
  assert.equal((restored.prefs.views as unknown[] | undefined)?.length, 2);
});

test("demo battles preserve zero-regression baseline statistics and E2E invariants", () => {
  const demo = example();
  const sorted = sortRows(demo.battles);
  const sessions = sessionIndex(sorted, 30);
  const latest = filterRows(
    sorted,
    { kind: "standard", period: "latest" },
    sessions,
  );

  assert.equal(demo.battles.length, 60);
  assert.equal(latest.length, 20);
  assert.equal(
    latest.reduce((sum, b) => sum + (b.deaths ?? 0), 0),
    101,
  );
  assert.equal(new Set(latest.map((b) => b.stage)).size, 6);
  assert.equal(new Set(latest.map((b) => b.weapon)).size, 4);
  assert.equal(latest.filter((b) => b.mode === "area").length, 7);
  assert.equal(
    latest.filter((b) => b.mode === "area" && b.stage === "海女美术大学")
      .length,
    4,
  );

  // sample-59 is newest by timestamp and must stay unfavorited with empty tags for e2e/archive.mjs
  assert.equal(sorted[0].id, "sample-59");
  assert.equal(sorted[0].favorite, false);
  assert.deepEqual(sorted[0].tags, []);
  assert.equal(demo.battles[1].favorite, false);
});

test("all 60 demo battles include rich rank, power, medals, teams, replay codes, gear and reviews", () => {
  const demo = example();
  const battles = demo.battles;

  assert.equal(battles[0].rankBefore, "S+2");
  assert.equal(battles[59].rankAfter, "S+5");

  const rankUps = battles.filter((b) => b.rankUp);
  assert.equal(rankUps.length, 3);
  for (const b of rankUps) {
    assert.equal(b.result, "win");
    assert.notEqual(b.rankBefore, b.rankAfter);
  }

  for (let i = 0; i < battles.length; i++) {
    const b = battles[i];
    assert.ok(b.rankBefore && b.rankAfter);
    assert.equal(typeof b.rankExpChange, "number");
    assert.ok(Number.isInteger(b.rankExpChange));
    if (b.result === "win") assert.ok((b.rankExpChange ?? 0) > 0);
    else assert.ok((b.rankExpChange ?? 0) < 0);

    assert.equal(b.powerKind, "蛮颓开放分");
    assert.equal(typeof b.powerBefore, "number");
    assert.equal(typeof b.powerAfter, "number");
    if (i > 0) {
      assert.equal(b.powerBefore, battles[i - 1].powerAfter);
      assert.equal(b.rankBefore, battles[i - 1].rankAfter);
    }

    assert.ok(b.medals && b.medals.length >= 1 && b.medals.length <= 3);
    assert.equal(new Set(b.medals).size, b.medals.length);

    assert.equal(b.teams?.length, 2);
    assert.match(b.teams![0].color ?? "", /^#[0-9a-f]{6}$/i);
    assert.match(b.teams![1].color ?? "", /^#[0-9a-f]{6}$/i);

    assert.equal(b.players?.length, 2);
    for (const team of b.players!) {
      assert.equal(team.length, 4);
      for (const player of team) {
        assert.match(player.tag ?? "", /^\d{4}$/);
        assert.ok(player.title && player.title.length > 0);
        assert.equal(player.gear?.length, 3);
        assert.deepEqual(
          player.gear!.map((g) => g.slot),
          ["head", "clothing", "shoes"],
        );
        for (const piece of player.gear!) {
          assert.ok(piece.name && piece.main);
          assert.ok(
            piece.subs && piece.subs.length >= 2 && piece.subs.length <= 3,
          );
        }
      }
    }
  }

  const withReplay = battles.filter((b) => b.replayCode);
  assert.equal(withReplay.length, 12);
  for (const b of withReplay) {
    assert.match(
      b.replayCode!,
      /^R[A-Z0-9]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/,
    );
  }

  const withStreak = battles.filter((b) => (b.teams?.[0]?.streak ?? 0) >= 2);
  assert.ok(withStreak.length > 0);
  for (const b of withStreak) {
    assert.equal(b.result, "win");
    assert.ok(b.teams![0].streak! <= 4);
  }

  const reviewed = battles.filter((b) => b.notes && b.notes.trim().length > 0);
  assert.equal(reviewed.length, 8);
  const favorites = battles.filter((b) => b.favorite);
  assert.equal(favorites.length, 4);
  assert.ok(favorites.every((b) => b.id !== "sample-59"));
});

test("demo coops provide 12 complete Salmon Run shifts without dangling batches", () => {
  const demo = example();
  const coops = demo.coops ?? [];
  assert.equal(coops.length, 12);

  assert.equal(coops.filter((c) => c.rule === "regular").length, 8);
  assert.equal(coops.filter((c) => c.rule === "big_run").length, 2);
  assert.equal(coops.filter((c) => c.rule === "eggstra_work").length, 2);

  const stages = new Set(coops.map((c) => c.stage));
  assert.equal(stages.size, 6);
  assert.ok(
    coops
      .filter((c) => c.rule === "big_run")
      .every((c) => c.stage === "海女美术大学"),
  );

  assert.equal(coops.filter((c) => c.cleared).length, 9);
  const failed = coops.filter((c) => !c.cleared);
  assert.equal(failed.length, 3);
  for (const c of failed) {
    assert.ok(c.extra?.["失败原因"]);
    assert.ok(c.clearedWaves === 1 || c.clearedWaves === 2);
  }

  const kings = coops.filter((c) => c.king);
  assert.equal(kings.length, 4);
  assert.equal(kings.filter((c) => c.kingDefeated === true).length, 2);
  assert.equal(kings.filter((c) => c.kingDefeated === false).length, 2);
  for (const c of kings) {
    assert.ok(c.scales);
    assert.ok(
      (c.scales.bronze ?? 0) + (c.scales.silver ?? 0) + (c.scales.gold ?? 0) >
        0,
    );
  }

  for (const c of coops) {
    assert.equal(c.batch, undefined);
    assert.ok(
      c.hazardLevel !== undefined &&
        c.hazardLevel >= 155 &&
        c.hazardLevel <= 235,
    );
    assert.equal(c.grade, "传说");
    assert.ok(
      c.gradePoint !== undefined && c.gradePoint >= 40 && c.gradePoint <= 260,
    );
    assert.ok(c.waves && c.waves.length >= 2);
    if (c.rule === "eggstra_work") assert.equal(c.waves.length, 5);
    assert.equal(c.players?.length, 4);
    assert.ok(c.players!.some((p) => p.me));
    for (const p of c.players!) {
      assert.ok(p.weapons && p.weapons.length >= 3);
    }
    assert.ok(c.bosses && c.bosses.length >= 5);
  }

  const notedCoops = coops.filter((c) => c.notes && c.favorite);
  assert.equal(notedCoops.length, 3);
});

test("demo media replay codes, marks and preset views avoid stage keyword collision and link valid battles", () => {
  const demo = example();
  const battleIds = new Set(demo.battles.map((b) => b.id));

  assert.equal(demo.media.length, 2);
  let totalMarks = 0;
  const linkedBattleIds = new Set<string>();

  for (const m of demo.media) {
    assert.equal(m.kind, "code");
    assert.ok(m.code && m.code.length > 0);
    assert.doesNotMatch([m.name, m.notes, m.code].join(" "), /海女/);
    assert.ok(m.links.length > 0);
    for (const l of m.links) {
      assert.ok(battleIds.has(l.battleId));
      linkedBattleIds.add(l.battleId);
    }
    for (const k of m.marks) {
      totalMarks++;
      assert.doesNotMatch(
        [k.title, k.notes, ...(k.tags ?? [])].join(" "),
        /海女/,
      );
    }
  }

  assert.equal(totalMarks, 4);
  assert.ok(linkedBattleIds.has("sample-58"));
  assert.ok(linkedBattleIds.has("sample-55"));

  const views = demo.prefs.views as { name: string; q: Record<string, unknown> }[];
  assert.equal(views.length, 2);
  assert.equal(views[0].name, "复盘收藏");
  assert.equal(views[1].name, "KO 速胜");
});

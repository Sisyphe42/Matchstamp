import "../src/bootstrapCore";
import test from "node:test";
import assert from "node:assert/strict";
import { placeCoach, visibleBox } from "../src/tourPosition";
import { appCourse } from "../src/tourSteps";
import { splatoon3Course as gameCourse } from "../plugins/splatoon3/onboarding/course";
import { blank } from "../src/core";
import { planImport } from "../plugins/splatoon3/import/importer";
import { practiceAcceptedHighlight, practiceVault } from "../src/guidePractice";
import { practiceImport, practiceSchedule } from "../plugins/splatoon3/onboarding/practice";
import { stageStats } from "../plugins/splatoon3/rotations/history";
import { example } from "../plugins/splatoon3/model/workspaceCore";

test("the import exercise previews one duplicate and one new match", () => {
  const original = blank("个人");
  const {
    profiles: [sample],
  } = practiceVault(original, "splatoon3");
  const plan = planImport(sample.battles, practiceImport(sample));
  assert.deepEqual(
    plan.map((item) => item.type),
    ["repeat", "new"],
  );
  assert.equal(original.battles.length, 0);
  assert.equal(original.media.length, 0);
  assert.ok(sample.coops?.some((shift) => shift.cleared === false));
});

test("custom game practice keeps the game and isolates private data", () => {
  const original = blank("个人");
  original.game = { id: "custom", name: "自建游戏", style: "arena" };
  original.prefs = { private: true };
  const {
    profiles: [sample],
  } = practiceVault(original, "app");
  assert.deepEqual(sample.game, original.game);
  assert.notEqual(sample.game, original.game);
  assert.deepEqual(sample.prefs, {});
  assert.equal(sample.media[0].links[0].battleId, sample.battles[0].id);
  assert.equal(sample.coops?.length ?? 0, 0);
  assert.equal(sample.media[0].kind, "video");
  assert.equal(sample.media[0].highlightSignals?.length, 1);
  assert.equal(practiceAcceptedHighlight(sample).state, "accepted");
});

test("practice schedule stays offline and matches demo stage stats", () => {
  const demo = example();
  const now = Date.UTC(2026, 8, 12, 12, 30);
  const snapshot = practiceSchedule(now);
  assert.equal(snapshot.updated, now);
  assert.ok(
    snapshot.slots.some(
      (s) => s.group === "regular" && s.start <= now && now < s.end,
    ),
  );
  assert.ok(snapshot.slots.some((s) => s.group === "regular" && s.start > now));
  assert.ok(
    snapshot.slots.filter((s) => s.group === "event").length >= 3,
  );
  assert.ok(
    snapshot.slots.some((s) => s.group === "coop" && s.start <= now && now < s.end),
  );
  const challenge = snapshot.slots.find(
    (s) => s.group === "bankara_challenge" && s.start <= now && now < s.end,
  );
  assert.ok(challenge && challenge.kind === "battle");
  for (let i = 0; i < challenge.stages.length; i++) {
    const stats = stageStats(demo, challenge, i);
    const active = stats.find((row) => row.rule === challenge.rule);
    assert.ok(active && active.rows.length > 0);
  }
});

test("guide steps have stable unique identifiers and contiguous chapters", () => {
  for (const steps of [appCourse, gameCourse]) {
    assert.equal(new Set(steps.map((s) => s.id)).size, steps.length);
    const chapters = steps.filter(
      (s, i) => s.chapter !== steps[i - 1]?.chapter,
    );
    assert.equal(new Set(chapters.map((s) => s.chapter)).size, chapters.length);
    assert.deepEqual(
      steps.filter((s) => s.action === "finish"),
      [steps.at(-1)],
    );
  }
});

test("the active spotlight is clipped by scrolling panels", () => {
  const view = { left: 12, top: 80, width: 320, height: 220 };
  assert.deepEqual(
    visibleBox({ left: 5, top: 20, width: 380, height: 140 }, view),
    { left: 12, top: 80, width: 320, height: 80 },
  );
  assert.equal(
    visibleBox({ left: 12, top: 320, width: 300, height: 100 }, view).height,
    0,
  );
});

test("guide positioning respects viewport offsets and avoids small targets", () => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [667, 320],
    [768, 1024],
    [1280, 720],
    [1920, 1080],
  ]) {
    const v = { left: 13, top: 26, width, height };
    const w = Math.min(350, width - 22),
      h = height < 350 ? 170 : 224;
    for (const x of [0, 0.25, 0.5, 0.75, 1])
      for (const y of [0, 0.25, 0.5, 0.75, 1]) {
        const t = {
          left: v.left + x * (width - 66),
          top: v.top + y * (height - 40),
          width: 66,
          height: 40,
        };
        const p = placeCoach(v, t, w, h);
        assert.ok(p.left >= v.left + 10 && p.top >= v.top + 10);
        assert.ok(
          p.left + w <= v.left + width - 10 && p.top + h <= v.top + height - 10,
        );
        if (p.side !== "dock" || height >= 568)
          assert.ok(
            p.left + w <= t.left ||
              p.left >= t.left + t.width ||
              p.top + h <= t.top ||
              p.top >= t.top + t.height,
          );
      }
  }
});

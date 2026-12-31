import test from "node:test";
import assert from "node:assert/strict";
import {
  battleEvents,
  readHud,
  hudWidth,
  hudHeight,
  type HudFrame,
} from "../plugins/splatoon3/media/battleEvents";
function sequence(rows: number[]) {
  return rows.map((banners, i): HudFrame => ({
    time: i * 0.5,
    banners,
    ouch: false,
    result: false,
    teams: [110, 120, -100],
  }));
}
const titles = (frames: HudFrame[]) =>
  battleEvents(frames, 0.5)
    .filter((e) => e.kind === "kill")
    .map((e) => e.title);
test("count only sustained added rows, including triples and quads", () => {
  assert.deepEqual(
    titles(sequence([0, 0, 1, 1, 0, 1, 1, 2, 2, 3, 3, 4, 4, 3, 2, 1, 1, 0])),
    ["击杀", "双杀", "三杀", "四杀"],
  );
  assert.deepEqual(titles(sequence([0, 0, 1, 0, 0])), []);
  assert.deepEqual(titles(sequence([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2])), [
    "击杀",
    "2 条击杀提示",
  ]);
});
test("an unchanged banner survives a camera switch without a second kill", () => {
  const rows = sequence([0, 0, 1, 1, 1, 1, 1, 1, 2, 2]);
  for (const row of rows.slice(5)) row.teams = [-110, -120, 100];
  assert.deepEqual(titles(rows), ["击杀", "2 条击杀提示"]);
  assert.equal(
    battleEvents(rows, 0.5).filter((e) => e.kind === "switch").length,
    1,
  );
});
test("death needs two matching callouts and visible dots, and breaks a chain", () => {
  const rows = sequence([1, 1, 1, 1, 1, 2, 2]);
  for (const row of rows.slice(2, 5)) row.ouch = true;
  assert.equal(
    battleEvents(rows, 0.5).some((e) => e.kind === "death"),
    false,
  );
  rows[3].dots = true;
  assert.equal(
    battleEvents(rows, 0.5).filter((e) => e.kind === "death").length,
    1,
  );
  assert.deepEqual(titles(rows), ["击杀", "2 条击杀提示"]);
});
test("bright icons, banner text, timer and both teams are required", () => {
  const pixels = new Uint8ClampedArray(hudWidth * hudHeight * 4);
  function paint(
    x: number,
    y: number,
    w: number,
    h: number,
    color = [255, 255, 255],
  ) {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) pixels.set(color, 4 * (j * hudWidth + i));
  }
  for (let i = 0; i < 3; i++) {
    paint(161, 224 - i * 15, 6, 4);
    paint(192, 224 - i * 15, 40, 4);
  }
  assert.equal(readHud(pixels, 0).banners, 0);
  paint(201, 12, 12, 5);
  paint(116, 6, 76, 18, [220, 200, 10]);
  paint(233, 6, 76, 18, [60, 10, 200]);
  assert.equal(readHud(pixels, 1).banners, 3);
  paint(161, 224, 6, 4, [0, 0, 0]);
  assert.equal(readHud(pixels, 2).banners, 0);
});
test("isolated HUD, gaps and a title card alone cannot create a result", () => {
  const rows = sequence([0, 0, 0, 0, 0, 0]);
  for (const row of rows) {
    row.result = true;
    row.teams = undefined;
  }
  rows[2].teams = [100, 120, 0];
  assert.deepEqual(battleEvents(rows, 0.5), []);
});

function scoreOverlay() {
  const pixels = new Uint8ClampedArray(hudWidth * hudHeight * 4);
  const paint = (
    x: number,
    y: number,
    w: number,
    h: number,
    color = [255, 255, 255],
  ) => {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) pixels.set(color, 4 * (j * hudWidth + i));
  };
  const left = [190, 30, 210],
    right = [15, 200, 190];
  paint(200, 12, 10, 5); // Noise in the clock region.
  paint(28, 190, 42, 12);
  paint(320, 190, 42, 12);
  paint(28, 218, 190, 8, left);
  paint(218, 218, 178, 8, right);
  return { pixels, paint, left, right };
}

test("a clock-like flash requires the result banner and both sides of a completed tally", () => {
  const { pixels, paint, left, right } = scoreOverlay();
  const read = () => readHud(pixels, 0);
  assert.equal(read().result, false);
  paint(7, 7, 40, 8);
  assert.equal(read().result, true);
  paint(320, 190, 76, 18, [0, 0, 0]);
  assert.equal(read().result, false);
  paint(320, 190, 42, 12);
  paint(218, 218, 178, 8, left);
  assert.equal(read().result, false);
  paint(218, 218, 178, 8, right);
  paint(172, 218, 80, 8, [0, 0, 0]);
  assert.equal(read().result, false);
  paint(172, 218, 80, 8, left);
  paint(116, 6, 76, 18, left);
  paint(233, 6, 76, 18, right);
  assert.ok(read().teams);
  assert.equal(read().result, false);
});

test("tally confirmation preserves the first banner timestamp and rejects sampling gaps", () => {
  const { pixels, paint } = scoreOverlay();
  paint(7, 7, 40, 8);
  const tally = readHud(pixels, 12.5);
  paint(200, 12, 10, 5, [0, 0, 0]);
  const banner = readHud(pixels, 11);
  const frames = [
    ...sequence(Array(18).fill(0)),
    banner,
    { ...banner, time: 11.5 },
    { ...banner, time: 12 },
    tally,
  ];
  const results = () =>
    battleEvents(frames, 0.5)
      .filter((e) => e.kind === "result")
      .map((e) => e.time);
  assert.deepEqual(results(), [11]);
  tally.time = 14;
  assert.deepEqual(results(), []);
});

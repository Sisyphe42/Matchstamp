import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detectCuts,
  suggestSegments,
  type Sample,
  type Cut,
} from "../src/videoSignals";

function solid(r: number, g: number, b: number) {
  const pixels = new Uint8ClampedArray(96 * 54 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = r;
    pixels[i + 1] = g;
    pixels[i + 2] = b;
    pixels[i + 3] = 255;
  }
  return pixels;
}

const red = solid(255, 0, 0),
  green = solid(0, 128, 0),
  blue = solid(0, 0, 255);
const black = solid(0, 0, 0),
  white = solid(255, 255, 255);
const sequence = (...frames: Uint8ClampedArray[]): Sample[] =>
  frames.map((pixels, time) => ({ time, pixels }));

test("one boundary per black interval and isolated persistent color change", () => {
  const samples = Array.from({ length: 64 }, (_, i) => ({
    time: i / 2,
    pixels: i < 20 ? red : i < 24 ? black : i < 44 ? blue : green,
  }));
  const cuts = detectCuts(samples, 32);
  assert.deepEqual(
    cuts.map((c) => [c.time, c.kind]),
    [
      [12, "dark"],
      [22, "cut"],
    ],
  );
  assert.ok(cuts.every((c) => c.score > 0 && c.score <= 1));
  assert.deepEqual(suggestSegments(cuts, 32), [
    { start: 0, end: 12 },
    { start: 12, end: 22 },
    { start: 22, end: 32 },
  ]);
});

test("short flashes, leading or trailing darkness, and small fluctuations are ignored", () => {
  const flash = sequence(
    black,
    red,
    red,
    white,
    red,
    red,
    black,
    red,
    red,
    black,
    black,
  );
  assert.deepEqual(detectCuts(flash, 11), []);
  const noise = Array.from({ length: 16 }, (_, i) => {
    const pixels = solid(145, 147, 142);
    for (let j = 0; j < pixels.length; j += 4)
      pixels[j] += ((i * 31 + j) % 13) - 6;
    return { time: i, pixels };
  });
  assert.deepEqual(detectCuts(noise, 16), []);
  assert.deepEqual(suggestSegments([], 120), []);
});

test("abrupt return to the same scene after sustained darkness is one transition", () => {
  const cuts = detectCuts(sequence(red, red, black, black, red, red), 6);
  assert.deepEqual(
    cuts.map((c) => [c.time, c.kind]),
    [[4, "dark"]],
  );
  assert.deepEqual(suggestSegments(cuts, 6), []);
});

test("fade through black does not leave separate cut edges", () => {
  const dim = solid(55, 55, 55),
    low = solid(30, 30, 30);
  const cuts = detectCuts(
    sequence(white, white, dim, low, black, black, low, dim, white, white),
    10,
  );
  assert.deepEqual(
    cuts.map((c) => [c.time, c.kind]),
    [[6, "dark"]],
  );
});

test("coarse samples use seconds, not frame indexes, and reject invalid samples", () => {
  const samples = sequence(red, red, blue, blue)
    .map(({ time, pixels }) => ({ time: 5 * time, pixels }))
    .reverse();
  samples.push(
    { time: -5, pixels: blue },
    samples[2],
    { time: 7, pixels: new Uint8ClampedArray(4) },
    { time: 20, pixels: red },
  );
  const cuts = detectCuts(samples, 20);
  assert.deepEqual(
    cuts.map((c) => c.time),
    [10],
  );
  assert.equal(samples[0].time, 15);
  assert.deepEqual(detectCuts(samples, NaN), []);
});

test("dense edits do not subdivide a long recording, nearby dark intervals take priority", () => {
  const cuts: Cut[] = Array.from({ length: 20 }, (_, i) => ({
    time: 60 + 25 * i,
    kind: "cut",
    score: 0.7,
  }));
  assert.deepEqual(suggestSegments(cuts, 600), []);
  cuts.push(
    { time: 300, kind: "dark", score: 0.8 },
    { time: 307, kind: "dark", score: 0.8 },
  );
  assert.deepEqual(suggestSegments(cuts, 600), [
    { start: 0, end: 300 },
    { start: 300, end: 600 },
  ]);
  assert.deepEqual(suggestSegments(cuts, Infinity), []);
});

test("rearranging the same colors without changing the palette is too weak for a cut", () => {
  const left = red.slice(),
    right = blue.slice();
  for (let y = 0; y < 54; y++) {
    const start = (96 * y + 48) * 4,
      end = start + 48 * 4;
    left.set(blue.subarray(start, end), start);
    right.set(red.subarray(start, end), start);
  }
  assert.deepEqual(detectCuts(sequence(left, left, right, right), 4), []);
});

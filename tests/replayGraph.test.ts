import { test } from "node:test";
import assert from "node:assert/strict";
import { graphMoments } from "../plugins/splatoon3/media/replayGraph";

// Generate layout-only fixtures, without storing frames from any recording.
function sample(time: number, paired = true) {
  const pixels = new Uint8ClampedArray(96 * 54 * 4);
  function fill(x: number, y: number, w: number, h: number, v: number) {
    for (let i = y; i < y + h; i++)
      for (let j = x; j < x + w; j++) {
        pixels.set([v, v, v, 255], 4 * (i * 96 + j));
      }
  }
  fill(7, 16, 80, 17, 75);
  fill(7, 38, 80, 10, 55);
  fill(87, 12, 7, 8, 180);
  if (paired) fill(87, 28, 7, 8, 180);
  fill(1, 12, 12, 3, 140);
  fill(1, 34, 12, 3, 140);
  return { time, pixels };
}
test("graph candidates require a full frame and consecutive observations", () => {
  const frames = [
    sample(0),
    sample(1),
    sample(2),
    sample(3, false),
    sample(4),
    sample(8),
    sample(9),
  ];
  assert.deepEqual(graphMoments(frames, 1920, 1080, 1), [1, 9]);
  assert.deepEqual(graphMoments(frames, 1080, 1920, 1), []);
  assert.deepEqual(
    graphMoments([sample(0), sample(1, false)], 1280, 720, 1),
    [],
  );
  assert.deepEqual(
    graphMoments([sample(0), sample(1, false), sample(2)], 1280, 720, 1),
    [],
  );
});

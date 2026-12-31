import type { Sample } from "../../../src/videoSignals";

// Only the full-frame, two-team replay graph layout. All coordinates are in
// the 96 × 54 analysis frame, not the source video or its UI language.
function hasGraph({ pixels }: Sample) {
  if (pixels.length !== 96 * 54 * 4) return false;
  function fraction(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    lo: number,
    hi: number,
  ) {
    let count = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const p = 4 * (y * 96 + x);
        const peak = Math.max(pixels[p], pixels[p + 1], pixels[p + 2]);
        if (peak >= lo && peak <= hi) count++;
      }
    return count / ((x1 - x0) * (y1 - y0));
  }
  // Two dark gaps, a broad scoring plot, and the grey player-event strip.
  if (
    fraction(15, 12, 84, 15, 0, 30) < 0.78 ||
    fraction(15, 34, 84, 37, 0, 30) < 0.9 ||
    fraction(8, 17, 86, 33, 33, 255) < 0.88 ||
    fraction(8, 38, 86, 47, 33, 87) < 0.64
  )
    return false;
  // Require both score splashes and both loadout rows. This rejects dark
  // menus and streams with unrelated horizontal overlays.
  return (
    fraction(87, 13, 94, 20, 118, 255) > 0.42 &&
    fraction(87, 29, 94, 35, 118, 255) > 0.42 &&
    fraction(1, 12, 13, 15, 84, 255) > 0.43 &&
    fraction(1, 34, 13, 36, 84, 255) > 0.43
  );
}

export function graphMoments(
  samples: Sample[],
  width: number,
  height: number,
  step: number,
) {
  const moments: number[] = [];
  if (!height || Math.abs(width / height - 16 / 9) > 0.035) return moments;
  let run = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i && samples[i].time - samples[i - 1].time > 1.6 * step) run = 0;
    run = hasGraph(samples[i]) ? run + 1 : 0;
    // Use the second confirmed sample, away from the initial transition.
    if (run === 2) moments.push(samples[i].time);
  }
  return moments;
}

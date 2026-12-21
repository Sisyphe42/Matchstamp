export type Sample = { time: number; pixels: Uint8ClampedArray };
export type Cut = { time: number; kind: "cut" | "dark"; score: number };
export type Segment = { start: number; end: number };

const width = 96,
  height = 54;
const pixelsPerFrame = width * height;
const bins = 8;
type Frame = {
  time: number;
  tiles: Float32Array;
  palette: Float32Array;
  dark: boolean;
};

// Average color in 8 × 6 regions suppresses local motion. A second, spatially
// independent signature helps reject pans that move the same colors around.
function describe({ time, pixels }: Sample): Frame {
  const tiles = new Float32Array(8 * 6 * 3);
  const palette = new Float32Array(bins * 3);
  let dim = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const tile = (Math.floor(y / 9) * 8 + Math.floor(x / 12)) * 3;
      if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < 26) dim++;
      for (let c = 0; c < 3; c++) {
        const value = pixels[i + c];
        tiles[tile + c] += value;
        // Split between adjacent bins so compression noise at bin edges
        // cannot turn a nearly constant frame into a large palette change.
        const scaled = (value * (bins - 1)) / 255;
        const base = Math.floor(scaled);
        const fraction = scaled - base;
        palette[c * bins + base] += 1 - fraction;
        if (fraction) palette[c * bins + base + 1] += fraction;
      }
    }
  }
  return { time, tiles, palette, dark: dim >= pixelsPerFrame * 0.95 };
}

function distance(a: Frame, b: Frame) {
  let spatial = 0,
    color = 0;
  for (let i = 0; i < a.tiles.length; i++) {
    spatial += Math.abs(a.tiles[i] - b.tiles[i]);
  }
  for (let i = 0; i < a.palette.length; i++) {
    color += Math.abs(a.palette[i] - b.palette[i]);
  }
  const layout = spatial / (3 * 255 * pixelsPerFrame);
  const palette = color / (2 * 3 * pixelsPerFrame);
  // Both signatures must change. A spatial rearrangement alone is weak evidence.
  return Math.min(1, Math.sqrt(layout * palette));
}

// Times are the first observed sample after a change, not frame-accurate
// boundaries. Score measures visual strength, not the odds of a new match.
export function detectCuts(samples: Sample[], duration: number): Cut[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const sorted = samples
    .filter(
      (s) =>
        s.time >= 0 &&
        s.time < duration &&
        s.pixels.length === pixelsPerFrame * 4,
    )
    .sort((a, b) => a.time - b.time);
  const frames = sorted
    .filter((s, i) => s.time !== sorted[i - 1]?.time)
    .map(describe);
  const changes = frames.map((frame, i) =>
    i ? distance(frames[i - 1], frame) : 0,
  );
  const cuts: Cut[] = [];
  for (let i = 1; i < frames.length; i++) {
    const before = frames[i - 1],
      after = frames[i];
    if (after.dark) continue;
    if (before.dark) {
      let start = i - 1;
      while (start && frames[start - 1].dark) start--;
      // Ignore leading black and isolated black flashes that resume unchanged.
      if (start === 0) continue;
      const change = distance(frames[start - 1], after);
      if (i - start === 1 && change < 0.18) continue;
      cuts.push({
        time: after.time,
        kind: "dark",
        score: Math.min(1, 0.8 + 0.2 * change),
      });
      continue;
    }
    const score = changes[i];
    if (score < 0.26 || i < 2 || i + 1 >= frames.length) continue;
    // Require stable frames either side. This suppresses both edges of
    // a single-sample flash, and avoids duplicating a fade through black.
    const nearbyDark = frames
      .slice(Math.max(i - 4, 0), i + 4)
      .some(
        (frame) =>
          frame.dark &&
          Math.min(
            Math.abs(before.time - frame.time),
            Math.abs(after.time - frame.time),
          ) <= 3,
      );
    if (nearbyDark || frames[i - 2].dark || frames[i + 1].dark) continue;
    if (score < 1.45 * Math.max(changes[i - 1], changes[i + 1])) continue;
    cuts.push({ time: after.time, kind: "cut", score });
  }
  return cuts;
}

// Provide editable ranges only when there is evidence of a boundary. Prefer
// black transitions. Avoid arbitrary splits inside a dense run of edits.
export function suggestSegments(cuts: Cut[], duration: number): Segment[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const min = Math.max(5, Math.min(45, duration / 8));
  const ordered = cuts
    .filter(
      (c) =>
        c.time >= min && duration - c.time >= min && Number.isFinite(c.score),
    )
    .sort((a, b) => a.time - b.time);
  const boundaries: number[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const cut = ordered[i];
    if (cut.time - (boundaries.at(-1) ?? 0) < min) continue;
    if (cut.kind === "cut") {
      if (cut.score < 0.42) continue;
      const prev = ordered[i - 1],
        next = ordered[i + 1];
      if (prev && cut.time - prev.time < min) continue;
      if (next && next.time - cut.time < min) continue;
    }
    boundaries.push(cut.time);
  }
  if (!boundaries.length) return [];
  return [...boundaries, duration].map((end, i) => ({
    start: boundaries[i - 1] ?? 0,
    end,
  }));
}

// Explain unclassified transitions with observable differences only.
export function describeChange(
  before: Sample | undefined,
  after: Sample,
  kind: Cut["kind"],
) {
  if (kind === "dark" || !before) return "黑场结束";
  const tone = ({ pixels }: Sample) => {
    let r = 0,
      g = 0,
      b = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      r += pixels[i];
      g += pixels[i + 1];
      b += pixels[i + 2];
    }
    const n = pixels.length / 4;
    return {
      light: (0.299 * r + 0.587 * g + 0.114 * b) / n,
      warmth: (r - b) / n,
      saturation: (Math.max(r, g, b) - Math.min(r, g, b)) / n,
    };
  };
  const a = tone(before),
    b = tone(after);
  if (Math.abs(b.light - a.light) >= 18)
    return b.light > a.light ? "画面变亮" : "画面变暗";
  if (Math.abs(b.warmth - a.warmth) >= 24)
    return b.warmth > a.warmth ? "转为暖色" : "转为冷色";
  if (Math.abs(b.saturation - a.saturation) >= 16)
    return b.saturation > a.saturation ? "色彩增强" : "色彩减弱";
  return "画面构图变化";
}

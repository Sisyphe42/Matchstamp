// Splatoon 3, uncropped widescreen HUD. The decoder normalizes the frame once.
// Only scalars survive the scan. No screenshot templates or trained data.
export const hudWidth = 424,
  hudHeight = 240;
type Color = [number, number, number];
export type HudFrame = {
  time: number;
  teams?: Color;
  banners: number;
  ouch: boolean;
  dots?: boolean;
  result: boolean;
};
export type BattleEvent = {
  time: number;
  kind: "kill" | "death" | "switch" | "start" | "finish" | "result";
  title: string;
  evidence: string;
};
export function readHud(p: Uint8ClampedArray, time: number): HudFrame {
  function ratio(
    x: number,
    y: number,
    w: number,
    h: number,
    mode: "light" | "dark" | "clock" = "light",
  ) {
    let n = 0;
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        const k = 4 * (j * hudWidth + i);
        const r = p[k],
          g = p[k + 1],
          b = p[k + 2];
        if (
          mode === "dark"
            ? Math.max(r, g, b) < 96
            : mode === "clock"
              ? Math.min(r, g) > 138
              : Math.min(r, g, b) > 138
        )
          n++;
      }
    return n / (w * h);
  }
  // Read saturated pixels from the two player strips. A sign reversal in
  // the RGB difference indicates swapped teams, independent of ink color.
  function team(x: number): Color | undefined {
    let r = 0,
      g = 0,
      b = 0,
      n = 0;
    for (let y = 6; y < 24; y++)
      for (let i = x; i < x + 76; i++) {
        const k = 4 * (y * hudWidth + i);
        const a = p[k],
          c = p[k + 1],
          d = p[k + 2];
        if (Math.max(a, c, d) - Math.min(a, c, d) <= 58) continue;
        r += a;
        g += c;
        b += d;
        n++;
      }
    return n >= 140 ? [r / n, g / n, b / n] : undefined;
  }
  const frame: HudFrame = { time, banners: 0, ouch: false, result: false };
  if (p.length !== hudWidth * hudHeight * 4) return frame;
  const clock =
    ratio(200, 12, 24, 10, "clock") > 0.085 &&
    ratio(200, 10, 24, 13, "dark") > 0.33;
  if (!clock) {
    frame.result =
      ratio(7, 7, 72, 12) > 0.23 && ratio(6, 4, 76, 19, "dark") > 0.32;
    return frame;
  }
  const a = team(116),
    b = team(233);
  if (!a || !b) return frame;
  const diff: Color = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  if (Math.hypot(...diff) < 80) return frame;
  frame.teams = diff;
  // Stacked black banners, each with a bright splat icon and a line of text.
  // The status of an enemy player alone cannot identify who splatted them.
  for (let row = 0; row < 4; row++) {
    const y = 226 - 15 * row;
    if (
      ratio(161, y - 4, 7, 8) < 0.09 ||
      ratio(188, y - 4, 60, 8) < 0.055 ||
      ratio(159, y - 6, 104, 12, "dark") < 0.59
    )
      break;
    frame.banners++;
  }
  // English D-pad: "Ouch..." is narrower than "This way!" and has three
  // low dots. Require the lower callout too, to reject random white text.
  frame.ouch =
    ratio(7, 201, 5, 7) < 0.09 &&
    ratio(32, 201, 5, 7) < 0.09 &&
    ratio(12, 201, 13, 7) > 0.16 &&
    ratio(26, 201, 7, 4) < 0.09 &&
    ratio(10, 226, 24, 7) > 0.11;
  // Dots can flicker under compression. Require them in either of the
  // two otherwise matching observations rather than in every frame.
  frame.dots = frame.ouch && ratio(26, 205, 7, 3) > 0.055;
  return frame;
}
function reversed(a: Color, b: Color) {
  return (
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2] <
    -0.65 * Math.hypot(...a) * Math.hypot(...b)
  );
}
export function battleEvents(frames: HudFrame[], step: number): BattleEvent[] {
  const out: BattleEvent[] = [];
  let previous: Color | undefined;
  let start = -1,
    last = -Infinity,
    finished = -Infinity,
    death = -Infinity;
  let stack = 0,
    prior = 0,
    down = false;
  function reset() {
    stack = 0;
    prior = -Infinity;
    down = false;
  }
  function finish() {
    if (start >= 0 && last - start >= 8) {
      finished = last + step;
      out.push({
        time: finished,
        kind: "finish",
        title: "对战画面结束",
        evidence: "计时器和双方队列持续消失",
      });
    }
    start = -1;
    previous = undefined;
    reset();
  }
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i],
      next = frames[i + 1];
    const time = f.time;
    if (previous && time - last > Math.max(1.5, 2 * step)) finish();
    if (!f.teams) {
      if (
        f.result &&
        time - finished <= 18 &&
        frames.slice(i, i + 4).filter((x) => x.result).length === 4
      ) {
        out.push({
          time,
          kind: "result",
          title: "疑似结算画面",
          evidence: "对战后左上方连续出现赛果横幅",
        });
        finished = -Infinity;
      }
      continue;
    }
    if (
      !next?.teams ||
      next.time - time > step * 1.6 ||
      reversed(f.teams, next.teams)
    )
      continue;
    if (!previous) {
      start = time;
      finished = -Infinity;
      out.push({
        time,
        kind: "start",
        title: "进入对战画面",
        evidence: "计时器和双方队列出现",
      });
    } else if (reversed(previous, f.teams)) {
      out.push({
        time,
        kind: "switch",
        title: "切换阵营视角",
        evidence: "双方队列的墨色互换",
      });
      // The outgoing player's banner can persist across the camera cut.
      const retained = Math.min(stack, f.banners);
      reset();
      stack = retained;
    }
    previous = f.teams;
    last = next.time;
    if (f.ouch && next.ouch && (f.dots || next.dots) && !down) {
      down = true;
      death = time;
      out.push({
        time,
        kind: "death",
        title: "阵亡",
        evidence: "左下角出现 Ouch… 提示",
      });
    } else if (!f.ouch && !next.ouch) down = false;

    // Count a new row only after confirmation. Ignore a single missing
    // observation while one banner shifts up to make room for another.
    const steady = Math.min(f.banners, next.banners);
    if (steady > stack) {
      const stacked =
        steady > 1 && time - prior <= 5 && prior > death && stack > 0;
      const title =
        steady === 1
          ? "击杀"
          : stacked
            ? ["", "", "双杀", "三杀", "四杀"][steady]
            : steady + " 条击杀提示";
      out.push({
        time,
        kind: "kill",
        title,
        evidence:
          steady === 1 ? "底部出现击杀提示" : steady + " 行击杀提示叠加",
      });
      prior = time;
      stack = steady;
    } else if (Math.max(f.banners, next.banners) < stack) {
      stack = Math.max(f.banners, next.banners);
    }
  }
  if (previous && frames.at(-1)!.time - last >= Math.max(1.5, 2 * step))
    finish();
  return out;
}

const inkGlob = import.meta.glob<string>("./art/index-pc-battle-ink-*.png", {
  eager: true,
  import: "default",
  query: "?url",
});

export const INK_TEXTURES: string[] = Object.entries(inkGlob)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([, url]) => url);

export type InkPick = {
  cssUrl: string;
  rot: string;
  flipX: number;
};

function randomAngle(min = -35, max = 35): string {
  const deg = Math.round(min + Math.random() * (max - min));
  return `${deg}deg`;
}

/**
 * Picks `count` distinct random ink textures on every call (using Math.random)
 * so every ink splatter on the page gets a fresh shape & rotation each load.
 */
export function pickRandomInks(count: number): InkPick[] {
  if (!INK_TEXTURES.length) return [];
  const pool = [...INK_TEXTURES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picks: InkPick[] = [];
  for (let i = 0; i < count; i++) {
    const url = pool[i % pool.length];
    picks.push({
      cssUrl: `url("${url}")`,
      rot: randomAngle(-28, 28),
      flipX: Math.random() < 0.5 ? -1 : 1,
    });
  }
  return picks;
}

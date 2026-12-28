import { blank, example } from "./core";
import type { Profile, Battle } from "./model";
import type { Vault } from "./storage";
import type { Guide } from "./tourSteps";

export function practiceVault(original: Profile, guide: Guide): Vault {
  const p = example();
  p.name = "练习档案";
  p.demo = false;
  p.game = original.game && structuredClone(original.game);
  p.media = [p.media[0]];
  const clip = p.media[0];
  clip.name = "关键时刻 · 练习时间轴";
  clip.marks = [clip.marks[0]];
  clip.duration = clip.links[0].end;
  clip.position = 35;
  clip.notes = "拖动时间轴，标记值得复盘的时刻。";
  if (p.game) {
    const { time } = p.battles[0];
    p.battles = [
      {
        id: "practice",
        title: "推进时机",
        time,
        source: "手录",
        result: "win",
        mode: "",
        lobby: "",
        stage: "",
        weapon: "",
        version: "",
      },
    ];
    p.coops = [];
    clip.links[0].battleId = "practice";
    clip.marks[0].title = "首轮推进";
    clip.marks[0].notes = "";
    p.prefs = {};
  }
  if (guide === "splatoon3") p.battles[0].sourceId = "practice-original";
  const other = { ...blank("另一份档案"), game: p.game };
  return { current: p.id, profiles: [p, other], rev: 0 };
}

export function practiceImport(profile: Profile): Battle[] {
  const original = profile.battles[0];
  const incoming = {
    ...profile.battles[1],
    id: "practice-new",
    sourceId: "practice-new",
    time: (profile.battles.at(-1)!.time ?? 0) + 600_000,
  };
  return [original, incoming];
}

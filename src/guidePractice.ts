import { blank, example } from "./core";
import type { Profile, Battle, Highlight } from "./model";
import type { Vault } from "./storage";
import type { Guide } from "./tourSteps";
import type { Snapshot } from "./rotations/cache";
import type { Slot } from "./rotations/schedule";

export function practiceVault(original: Profile, guide: Guide): Vault {
  const p = example();
  p.name = "练习档案";
  p.demo = false;
  p.game = original.game && structuredClone(original.game);
  p.media = [p.media[0]];
  const clip = p.media[0];
  clip.kind = "video";
  delete clip.code;
  clip.fingerprint = "practice-video";
  clip.name = "关键时刻 · 练习时间轴";
  clip.marks = [clip.marks[0]];
  clip.duration = clip.links[0].end;
  clip.position = 35;
  clip.notes = "拖动时间轴，标记值得复盘的时刻。";
  clip.highlightSignals = [
    {
      kind: p.game ? "cut" : "kill",
      time: 140,
      title: p.game ? "关键切换" : "双杀提示",
      evidence: "练习时间轴示例线索",
    },
  ];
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

export function practiceAcceptedHighlight(profile: Profile): Highlight {
  const trigger = profile.media[0]?.highlightSignals?.[0];
  const title = trigger?.title ?? (profile.game ? "关键切换" : "双杀提示");
  return {
    id: "practice-clip-1",
    revision: "practice-rev-1",
    source: "local",
    state: "accepted",
    start: 132,
    end: 145,
    title,
    triggers: [
      trigger ?? {
        kind: profile.game ? "cut" : "kill",
        time: 140,
        title,
        evidence: "练习时间轴示例线索",
      },
    ],
  };
}

export function practiceSchedule(now = Date.now()): Snapshot {
  const hour = 3_600_000;
  const base = Math.floor(now / (2 * hour)) * (2 * hour);
  const slots: Slot[] = [
    {
      start: base,
      end: base + 2 * hour,
      kind: "battle",
      group: "regular",
      rule: "nawabari",
      stages: ["海女美术大学", "金眼鲷美术馆"],
    },
    {
      start: base,
      end: base + 2 * hour,
      kind: "battle",
      group: "bankara_challenge",
      rule: "area",
      stages: ["海女美术大学", "真鲭跨海大桥"],
    },
    {
      start: base,
      end: base + 2 * hour,
      kind: "battle",
      group: "bankara_open",
      rule: "yagura",
      stages: ["鬼头刀SPA度假区", "鱼露遗迹"],
    },
    {
      start: base,
      end: base + 2 * hour,
      kind: "battle",
      group: "xmatch",
      rule: "hoko",
      stages: ["竹蛏疏洪道", "金眼鲷美术馆"],
    },
    {
      start: base + 2 * hour,
      end: base + 4 * hour,
      kind: "battle",
      group: "regular",
      rule: "nawabari",
      stages: ["鱼露遗迹", "竹蛏疏洪道"],
    },
    {
      start: base + 2 * hour,
      end: base + 4 * hour,
      kind: "battle",
      group: "bankara_challenge",
      rule: "hoko",
      stages: ["竹蛏疏洪道", "金眼鲷美术馆"],
    },
    {
      start: base + 2 * hour,
      end: base + 4 * hour,
      kind: "battle",
      group: "bankara_open",
      rule: "area",
      stages: ["海女美术大学", "真鲭跨海大桥"],
    },
    {
      start: base + 2 * hour,
      end: base + 4 * hour,
      kind: "battle",
      group: "xmatch",
      rule: "yagura",
      stages: ["鬼头刀SPA度假区", "鱼露遗迹"],
    },
    {
      start: base - 4 * hour,
      end: base - 2 * hour,
      kind: "battle",
      group: "event",
      eventGroup: 0,
      event: "月一·活动比赛",
      rule: "hoko",
      stages: ["竹蛏疏洪道", "金眼鲷美术馆"],
    },
    {
      start: base,
      end: base + 2 * hour,
      kind: "battle",
      group: "event",
      eventGroup: 0,
      event: "月一·活动比赛",
      rule: "hoko",
      stages: ["竹蛏疏洪道", "金眼鲷美术馆"],
    },
    {
      start: base + 4 * hour,
      end: base + 6 * hour,
      kind: "battle",
      group: "event",
      eventGroup: 0,
      event: "月一·活动比赛",
      rule: "hoko",
      stages: ["竹蛏疏洪道", "金眼鲷美术馆"],
    },
    {
      start: base - 2 * hour,
      end: base + 38 * hour,
      kind: "coop",
      group: "coop",
      rule: "regular",
      stages: ["麦年海洋发电所"],
      weapons: ["斯普拉射击枪", "碳纤维滚筒", "斯普拉蓄力狙击枪", "回旋泼桶"],
      boss: "横纲",
    },
    {
      start: base + 38 * hour,
      end: base + 78 * hour,
      kind: "coop",
      group: "coop",
      rule: "regular",
      stages: ["鲑坝"],
      weapons: ["随机武器", "随机武器", "随机武器", "随机武器"],
      boss: "辰龙",
    },
  ];
  slots.sort((a, b) => a.start - b.start);
  return {
    updated: now,
    slots,
    known: [
      "regular",
      "bankara_challenge",
      "bankara_open",
      "xmatch",
      "event",
      "coop",
      "big_run",
      "eggstra_work",
    ],
  };
}

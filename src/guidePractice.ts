import { msg } from "./i18n";
import { blank } from "./core";
import { gameId } from "./games";
import { getRegisteredPlugin } from "./host/registry/builtins";
import type { Profile, Highlight } from "./model";
import type { Vault } from "./storage";
import type { Guide } from "./tourSteps";

export function practiceVault(original: Profile, guide: Guide): Vault {
  const registered = getRegisteredPlugin(gameId(original));
  const custom = registered?.onboarding?.courses?.find(
    (c) => c.id === guide && c.createPracticeVault,
  );
  if (custom?.createPracticeVault) {
    return custom.createPracticeVault(original, guide) as Vault;
  }
  const p = blank(msg("练习档案"));
  p.demo = false;
  p.game = original.game && structuredClone(original.game);
  const now = Date.now();
  p.battles = [
    {
      id: "practice",
      title: msg("推进时机"),
      time: now - 3600_000,
      source: "手录",
      result: "win",
      mode: "",
      lobby: "",
      stage: "",
      weapon: "",
      version: "",
    },
  ];
  p.media = [
    {
      id: "practice-media",
      kind: "video",
      name: msg("关键时刻 · 练习时间轴"),
      fingerprint: "practice-video",
      duration: 240,
      position: 35,
      notes: msg("拖动时间轴，标记值得复盘的时刻。"),
      links: [{ battleId: "practice", start: 0, end: 240 }],
      marks: [
        {
          id: "practice-mark-1",
          time: 120,
          title: msg("首轮推进"),
          notes: "",
        },
      ],
      highlightSignals: [
        {
          kind: "cut",
          time: 140,
          title: msg("关键切换"),
          evidence: msg("练习时间轴示例线索"),
        },
      ],
    },
  ];
  const other = { ...blank(msg("另一份档案")), game: p.game };
  return { current: p.id, profiles: [p, other], rev: 0 };
}

export function practiceAcceptedHighlight(profile: Profile): Highlight {
  const trigger = profile.media[0]?.highlightSignals?.[0];
  const title = trigger?.title ?? msg("关键切换");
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
        kind: "cut",
        time: 140,
        title,
        evidence: msg("练习时间轴示例线索"),
      },
    ],
  };
}

import { defineGamePlugin, type GamePluginManifestV3 } from "../../sdk/v3";
import { type Profile, sortRows } from "../../sdk/compat";
import manifestJson from "./plugin.json" with { type: "json" };
import { splatoonAiAdapter } from "./ai/adapter";
import { splatoonMediaCoreAdapter } from "./media/analyzer";
import { kingNames } from "./model/coopRecording";
import { localizeImportedProfile } from "./model/splatTerms";
import { upgradeDemoProfile } from "./model/upgrade";
import { example, searchText } from "./model/workspaceCore";
import {
  splatoon3Course,
  splatoon3GuideSummary,
  splatoon3GuideTitle,
  splatoon3LegacySteps,
} from "./onboarding/course";
import {
  splatoon3ActiveControls,
  splatoon3HelpDescriptions,
  splatoon3HelpRules,
  splatoon3PageIntros,
} from "./onboarding/pageHelp";
import { battleTopic } from "./onboarding/battleHelp";
import { createSplatoonPracticeVault } from "./onboarding/practice";

const reservedGameNames = [
  "splatoon3",
  "斯普拉遁3",
  "斯普拉顿3",
  "斯普拉通3",
  "スプラトゥーン3",
  "喷射战士3",
  "噴射戰士3",
];

function resetDemoProfile(prev: Profile): Profile {
  const fresh = example();
  fresh.id = prev.id;
  const prefs: Record<string, unknown> = { ...fresh.prefs };
  if (prev.prefs.demoFilms !== undefined) {
    prefs.demoFilms = prev.prefs.demoFilms;
  }
  fresh.prefs = prefs;
  return fresh;
}

export const splatoon3CorePlugin = defineGamePlugin({
  manifest: manifestJson as GamePluginManifestV3,
  data: {
    upgradeLegacyProfile<T>(profile: T): T {
      return upgradeDemoProfile(profile as unknown as Profile) as unknown as T;
    },
    normalizeLegacyProfile<T>(profile: T): void {
      localizeImportedProfile(profile as unknown as Profile);
    },
    validateLegacyLinks(
      profile: Profile,
      ctx: { batches: ReadonlySet<string>; videos: ReadonlySet<string> },
    ): boolean {
      for (const c of profile.coops ?? []) {
        if (c.batch && !ctx.batches.has(c.batch)) return false;
        if (!c.recording) continue;
        if (!ctx.videos.has(c.recording.mediaId)) return false;
        const kings = kingNames(c.king);
        if (
          Object.keys(c.recording.kingHp ?? {}).some(
            (name) => !kings.includes(name),
          )
        ) {
          return false;
        }
      }
      return true;
    },
    createDemoProfile() {
      return example();
    },
    resetDemoProfile(existing: Profile) {
      return resetDemoProfile(existing);
    },
    countRecords(profile: Profile) {
      return profile.battles.length + (profile.coops?.length ?? 0);
    },
    formatProfileStats(profile: Profile) {
      return (
        profile.battles.length +
        " 局对战 · " +
        (profile.coops?.length ?? 0) +
        " 次打工 · " +
        profile.media.length +
        " 项素材"
      );
    },
    reservedGameNames,
    isEmptyProfile(profile: Profile) {
      return (
        !profile.battles.length &&
        !(profile.coops?.length) &&
        !profile.media.length
      );
    },
    backupHint: "备份包含私密笔记、回放码和成员信息。",
  },
  workspace: {
    reviewLabel(profile, review) {
      if (review.target === "coop")
        return profile.coops?.find((row) => row.id === review.targetId)?.stage || "查看打工";
    },
    recordKinds: [
      { id: "battle", label: "对战" },
      { id: "coop", label: "打工", collection: "coop" },
    ],
    search(profile: Profile, term: string, helpers) {
      const q = term.trim().toLowerCase();
      return sortRows(profile.battles)
        .filter((b) => !q || searchText(b, false).includes(q))
        .map((b) => ({
          id: b.id,
          kind: "battle",
          title: b.title || b.stage || b.mode || "未命名对局",
          subtitle: [b.stage, b.weapon].filter(Boolean).join(" · "),
          time: b.time,
          open: () => helpers.openDetail(b.id, "battle"),
        }));
    },
  },
  media: splatoonMediaCoreAdapter,
  ai: splatoonAiAdapter,
  onboarding: {
    pageForScene(scene) {
      if (["rotations", "stage-card", "rotations-coop"].includes(scene)) return "rotations";
      if (["coop", "failed", "shift", "crew"].includes(scene)) return "battles";
    },
    courses: [
      {
        id: "splatoon3",
        title: splatoon3GuideTitle,
        summary: splatoon3GuideSummary,
        lessons: splatoon3Course,
        legacySteps: splatoon3LegacySteps,
        stepTheme: (step) =>
          ["对局与打工", "逐波复盘"].includes(step.chapter)
            ? "coop"
            : "splatoon3",
        createPracticeVault: (original, guide) =>
          createSplatoonPracticeVault(original as Profile, guide),
      },
    ],
  },
  pageHelp: {
    pageIntros: splatoon3PageIntros,
    descriptions: splatoon3HelpDescriptions,
    activeControls: splatoon3ActiveControls,
    rules: splatoon3HelpRules,
    resolve: (el) => battleTopic(el),
    gameSettingsDetail: (webMode) =>
      webMode
        ? "切换本游戏的档案，继续斯普拉遁 3 入门，或查看战绩导入和社区查询方式。"
        : "切换本游戏的档案，继续斯普拉遁 3 入门，或管理 stat.ink 战绩检查。",
  },
});

export default splatoon3CorePlugin;

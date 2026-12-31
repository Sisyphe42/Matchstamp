import { term } from "./i18n/game";
import { msg, uiLabel } from "./i18n";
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

const coopSteps = new Set(
  splatoon3Course
    .filter((step) => ["对局与打工", "逐波复盘"].includes(step.chapter))
    .map((step) => step.id),
);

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
  manifest: {
    ...manifestJson,
    tabs: manifestJson.tabs.map((tab) => ({
      ...tab,
      get label() {
        return uiLabel(tab.label);
      },
      get hint() {
        return uiLabel(tab.hint);
      },
    })),
  } as GamePluginManifestV3,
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
      return msg(
        "{0} 局对战 · {1} 次打工 · {2} 项素材",
        profile.battles.length,
        profile.coops?.length ?? 0,
        profile.media.length,
      );
    },
    reservedGameNames,
    isEmptyProfile(profile: Profile) {
      return (
        !profile.battles.length &&
        !profile.coops?.length &&
        !profile.media.length
      );
    },
    get backupHint() {
      return msg("备份包含私密笔记、回放码和成员信息。");
    },
  },
  workspace: {
    reviewLabel(profile, review) {
      if (review.target === "coop")
        return (
          term(
            profile.coops?.find((row) => row.id === review.targetId)?.stage,
          ) || msg("查看打工")
        );
    },
    recordKinds: [
      {
        id: "battle",
        get label() {
          return msg("对战");
        },
      },
      {
        id: "coop",
        get label() {
          return msg("打工");
        },
        collection: "coop",
      },
    ],
    search(profile: Profile, query: string, helpers) {
      const q = query.trim().toLowerCase();
      return sortRows(profile.battles)
        .filter((b) => !q || searchText(b, false).includes(q))
        .map((b) => ({
          id: b.id,
          kind: "battle",
          title: b.title || term(b.stage) || b.mode || msg("未命名对局"),
          subtitle: [term(b.stage), term(b.weapon)].filter(Boolean).join(" · "),
          time: b.time,
          open: () => helpers.openDetail(b.id, "battle"),
        }));
    },
  },
  media: splatoonMediaCoreAdapter,
  ai: splatoonAiAdapter,
  onboarding: {
    pageForScene(scene) {
      if (["rotations", "stage-card", "rotations-coop"].includes(scene))
        return "rotations";
      if (["coop", "failed", "shift", "crew"].includes(scene)) return "battles";
    },
    courses: [
      {
        id: "splatoon3",
        get title() {
          return uiLabel(splatoon3GuideTitle);
        },
        get summary() {
          return uiLabel(splatoon3GuideSummary);
        },
        get lessons() {
          return splatoon3Course.map((step) => ({
            ...step,
            chapter: uiLabel(step.chapter),
            title: uiLabel(step.title),
            text: uiLabel(step.text),
            ...(step.next ? { next: uiLabel(step.next) } : {}),
          }));
        },
        legacySteps: splatoon3LegacySteps,
        stepTheme: (step) => (coopSteps.has(step.id) ? "coop" : "splatoon3"),
        createPracticeVault: (original, guide) =>
          createSplatoonPracticeVault(original as Profile, guide),
      },
    ],
  },
  pageHelp: {
    get pageIntros() {
      return { rotations: uiLabel(splatoon3PageIntros.rotations) };
    },
    get descriptions() {
      return splatoon3HelpDescriptions.map(
        ([target, name, body]): [string, string, string] => [
          target,
          uiLabel(name),
          uiLabel(body),
        ],
      );
    },
    activeControls: splatoon3ActiveControls,
    get rules() {
      return splatoon3HelpRules.map((rule) => ({
        ...rule,
        title: uiLabel(rule.title),
        body: uiLabel(rule.body),
      }));
    },
    resolve: (el) => battleTopic(el),
    gameSettingsDetail: (webMode) =>
      webMode
        ? msg(
            "切换本游戏的档案，继续斯普拉遁 3 入门，或查看战绩导入和社区查询方式。",
          )
        : msg(
            "切换本游戏的档案，继续斯普拉遁 3 入门，或管理 stat.ink 战绩检查。",
          ),
  },
});

export default splatoon3CorePlugin;

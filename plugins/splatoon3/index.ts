import { createElement } from "react";
import { defineGamePlugin } from "../../sdk/v3";
import { sortRows } from "../../src/core";
import type { Profile } from "../../src/model";
import { splatoon3CorePlugin } from "./core";
import { splatoonCueIcons } from "./media/CueIcon";
import { searchText } from "./model/workspaceCore";
import { SplatoonOnboardingFinish } from "./onboarding/SplatoonOnboardingFinish";
import { shiftSearchText } from "./ui/CoopView";
import { Result } from "./ui/Home";
import { ArtCredits, InkArt, SplatoonCredits } from "./ui/InkArt";
import {
  SplatoonGameSettingsSection,
  SplatoonProfileSettingsSection,
} from "./ui/SplatoonSettings";
import { SplatoonWorkspace } from "./ui/SplatoonWorkspace";
import { stageLabel, StagePhoto } from "./ui/StageGallery";
import { gameBadge } from "./ui/Stickers";
import "./assets/previewTextures.css";
import "./ui/inkTheme.css";
import "./ui/paper.css";
import "./ui/coopTheme.css";
import "./rotations/rotations.css";
import "./rotations/shifts.css";

const baseCourse = splatoon3CorePlugin.onboarding!.courses![0];

export const splatoon3Plugin = defineGamePlugin({
  ...splatoon3CorePlugin,
  appearance: {
    themeClass: "ink-mode",
    skin: "ink",
    icon: gameBadge,
    coverArt: InkArt,
    credits: SplatoonCredits,
    artCredits: ArtCredits,
  },
  workspace: {
    ...splatoon3CorePlugin.workspace,
    surface: SplatoonWorkspace,
    search(profile: Profile, term: string, helpers) {
      const q = term.trim().toLowerCase();
      const battleHits = sortRows(profile.battles)
        .filter(
          (b) =>
            !q ||
            searchText(b, false).includes(q) ||
            stageLabel(b).toLowerCase().includes(q),
        )
        .map((b) => ({
          id: b.id,
          kind: "battle",
          title: b.title || stageLabel(b) || b.mode || "未命名对局",
          subtitle: [b.title ? b.stage : "", b.weapon]
            .filter(Boolean)
            .join("　"),
          time: b.time,
          leading: createElement(StagePhoto, { b, className: "findStage" }),
          trailing: createElement(Result, { b }),
          open: () => helpers.openDetail(b.id, "battle"),
        }));
      const shiftHits = q
        ? (profile.coops ?? [])
            .filter((c) => shiftSearchText(c).includes(q))
            .map((c) => ({
              id: c.id,
              kind: "coop",
              title: c.stage,
              subtitle:
                c.cleared == null ? "打工" : c.cleared ? "通关" : "失败",
              time: c.time,
              open: () =>
                helpers.openRecordKind
                  ? helpers.openRecordKind("coop", c.id)
                  : helpers.openDetail(c.id, "coop"),
            }))
        : [];
      return [...battleHits, ...shiftHits];
    },
  },
  settings: {
    gameSection: SplatoonGameSettingsSection,
    profileSection: SplatoonProfileSettingsSection,
  },
  media: {
    ...splatoon3CorePlugin.media,
    cueIcons: splatoonCueIcons,
  },
  onboarding: {
    ...splatoon3CorePlugin.onboarding,
    courses: [
      {
        ...baseCourse,
        icon: gameBadge,
        finishActions: SplatoonOnboardingFinish,
      },
    ],
  },
});

export default splatoon3Plugin;

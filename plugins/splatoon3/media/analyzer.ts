import { msg } from "../i18n";
import { term } from "../i18n/game";
import type { GameMediaAdapter, MediaRecordLinkItem } from "../../../sdk/v3";
import {
  type CoopShift,
  type Profile,
  day,
  clock as localTime,
  type Sample,
} from "../../../sdk/compat";
import { modeName } from "../model/labels";
import {
  battleEvents,
  hudHeight,
  hudWidth,
  readHud,
  type HudFrame,
} from "./battleEvents";
import { graphMoments } from "./replayGraph";
import { demoSamples, hasDemoFilms, loadDemoFilms } from "./localFilm";
import { detachRecording, shiftsByVideo } from "../model/coopRecording";
import { coopRuleName, coopStageCanonicalName } from "../import/coopImport";

function shiftLabel(shift: CoopShift) {
  return [
    term(coopStageCanonicalName(shift.stage)),
    term(coopRuleName(shift)),
    shift.time ? `${day(shift.time)} ${localTime(shift.time)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function linksByMedia(
  profile: Profile,
  mediaId: string,
): MediaRecordLinkItem[] {
  const shifts = shiftsByVideo(profile.coops).get(mediaId) ?? [];
  return shifts.map((shift) => ({
    id: shift.id,
    title: shiftLabel(shift),
    time: shift.recording?.time,
    kind: "coop",
  }));
}

export const splatoonMediaCoreAdapter: GameMediaAdapter = {
  scanAnalyzer: {
    id: "splatoon3-hud",
    get label() {
      return msg("斯普拉遁 3 对战画面解析");
    },
    sampleHud: true,
    overlay: {
      width: hudWidth,
      height: hudHeight,
      aspectRatio: 16 / 9,
      aspectTolerance: 0.035,
      readFrame: readHud,
    },
    analyzeSamples: ({ samples, hud, width, height, step }) => ({
      events: battleEvents(hud as HudFrame[], step),
      graphs: graphMoments(samples as Sample[], width, height, step),
    }),
    proxyLoader: demoSamples,
  },
  demoMediaHook: {
    hasDemoMedia: hasDemoFilms,
    loadDemoMedia: loadDemoFilms,
    proxyLoader: demoSamples,
  },
  linker: {
    get timelineTitle() {
      return msg("打工复盘");
    },
    linksByMedia,
    detachWarning(profile: Profile, mediaId: string) {
      const shifts = shiftsByVideo(profile.coops).get(mediaId) ?? [];
      return shifts.some((c) => c.recording?.kingHp)
        ? msg("同时清除随录像记录的头目鲑鱼血量。")
        : undefined;
    },
    detachMedia: detachRecording,
  },
  formatModeLabel: (mode) => term(modeName(mode)),
};

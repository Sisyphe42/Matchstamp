import { bindModuleServices } from "../../../sdk/v3/services";
import * as hostAiContext from "../../ai/context";
import * as hostBulk from "../../bulk";
import * as hostCommunity from "../../community";
import * as hostCommunityHost from "../../communityHost";
import * as hostCore from "../../core";
import * as hostGames from "../../games";
import * as hostHighlightLibrary from "../../HighlightLibrary";
import * as hostHighlights from "../../highlights";
import * as hostLabels from "../../labels";
import * as hostLicenseNotice from "../../LicenseNotice";
import * as hostMediaCore from "../../mediaCore";
import * as hostModal from "../../Modal";
import * as hostPages from "../../pages";
import * as hostReviewList from "../../ReviewList";
import * as hostReviews from "../../reviews";
import * as hostVideoSignals from "../../videoSignals";
import * as hostWebCredentials from "../../webCredentials";
import { registerHostRuntimeModules } from "./loader";

bindModuleServices({
  ReviewList: hostReviewList.ReviewList,
  HighlightNotes: hostHighlightLibrary.HighlightNotes,
  LicenseNotice: hostLicenseNotice.LicenseNotice,
  detachNote: hostHighlights.detachNote,
  removeReviews: hostReviews.removeReviews,
  media: {
    clock: hostMediaCore.clock,
    status: hostMediaCore.mediaStatus,
    fingerprint: hostMediaCore.fingerprint,
    file: (profile, id) => hostMediaCore.localFiles.get(hostMediaCore.mediaKey(profile, id)),
    cacheDemoFile(profile, id, file) {
      hostMediaCore.localFiles.set(hostMediaCore.mediaKey(profile, id), file);
    },
  },
  credentials: {
    savedCredential: hostWebCredentials.savedCredential,
    saveCredential: hostWebCredentials.saveCredential,
    forgetCredential: hostWebCredentials.forgetCredential,
    sealCredential: hostWebCredentials.sealCredential,
    openCredential: hostWebCredentials.openCredential,
  },
});

// Already packaged modules may still use the old shared keys.
registerHostRuntimeModules({
  "src/Modal": hostModal as unknown as Record<string, unknown>,
  "src/HighlightLibrary": hostHighlightLibrary as unknown as Record<
    string,
    unknown
  >,
  "src/LicenseNotice": hostLicenseNotice as unknown as Record<string, unknown>,
  "src/ReviewList": hostReviewList as unknown as Record<string, unknown>,
  "src/ai/context": hostAiContext as unknown as Record<string, unknown>,
  "src/bulk": hostBulk as unknown as Record<string, unknown>,
  "src/community": hostCommunity as unknown as Record<string, unknown>,
  "src/communityHost": hostCommunityHost as unknown as Record<string, unknown>,
  "src/core": hostCore as unknown as Record<string, unknown>,
  "src/games": hostGames as unknown as Record<string, unknown>,
  "src/highlights": hostHighlights as unknown as Record<string, unknown>,
  "src/labels": hostLabels as unknown as Record<string, unknown>,
  "src/mediaCore": hostMediaCore as unknown as Record<string, unknown>,
  "src/pages": hostPages as unknown as Record<string, unknown>,
  "src/reviews": hostReviews as unknown as Record<string, unknown>,
  "src/videoSignals": hostVideoSignals as unknown as Record<string, unknown>,
  "src/webCredentials": hostWebCredentials as unknown as Record<string, unknown>,
});

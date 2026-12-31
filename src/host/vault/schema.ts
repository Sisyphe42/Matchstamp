import type { AiReview, Batch, Game, Media, Revision } from "../../model";
import type { PluginSettingsByGame } from "../../plugins/settings";
import type {
  BaseRecord,
  PluginRecord,
  ProfileV2 as SdkProfileV2,
  VaultPluginState,
  VaultV2 as SdkVaultV2,
} from "../../../sdk/v3/model";

export type { BaseRecord, PluginRecord, VaultPluginState };

export { vaultSchemaVersion } from "../../../sdk/v3/model";

export const GENERIC_BATTLE_KEYS = [
  "id",
  "title",
  "time",
  "duration",
  "mode",
  "stage",
  "weapon",
  "version",
  "result",
  "ours",
  "theirs",
  "scoreUnit",
  "source",
  "sourceId",
  "account",
  "batch",
  "issue",
  "favorite",
  "notes",
  "tags",
  "session",
  "aliases",
  "extra",
  "ext",
] as const;

export type ProfileV2 = Omit<SdkProfileV2, "media" | "history" | "batches" | "aiReviews"> & {
  media: Media[];
  history: Revision[];
  batches: Batch[];
  aiReviews?: AiReview[];
};

export type VaultV2 = Omit<SdkVaultV2, "profiles" | "plugins" | "games"> & {
  games: Record<string, Game>;
  profiles: ProfileV2[];
  plugins?: PluginSettingsByGame;
};

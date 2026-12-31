import type {
  AiReview,
  Batch,
  Game,
  Media,
  Page,
  Revision,
} from "../../src/model";

export type { AiReview, Batch, Game, Media, Page, Revision };

export type BaseRecord = {
  id: string;
  title?: string;
  time?: number;
  duration?: number;
  mode: string;
  stage: string;
  weapon: string;
  version: string;
  result: "win" | "lose" | "other";
  ours?: number;
  theirs?: number;
  scoreUnit?: string;
  source: string;
  sourceId?: string;
  account?: string;
  batch?: string;
  issue?: string;
  favorite?: boolean;
  notes?: string;
  tags?: string[];
  session?: string;
  aliases?: string[];
  extra?: Record<string, string>;
  ext?: Record<string, unknown>;
};

export type PluginRecord = {
  id: string;
  source?: string;
  sourceId?: string;
  account?: string;
  batch?: string;
  time?: number;
  stage?: string;
  favorite?: boolean;
  notes?: string;
  tags?: string[];
  extra?: Record<string, string>;
  [key: string]: unknown;
};

export type ProfileV2 = {
  id: string;
  gameId: string;
  game?: Game;
  name: string;
  demo?: boolean;
  demoRulesAdded?: boolean;
  battles: BaseRecord[];
  collections?: Record<string, PluginRecord[]>;
  media: Media[];
  history: Revision[];
  batches: Batch[];
  aiReviews?: AiReview[];
  highlightReel?: string[];
  prefs: Record<string, unknown>;
};

export type VaultPluginState = {
  removedBuiltins?: string[];
};

export type VaultV2 = {
  schemaVersion: 2;
  profiles: ProfileV2[];
  current: string;
  lastProfiles?: Record<string, string>;
  games: Record<string, Game>;
  plugins?: Record<string, unknown>;
  pluginState?: VaultPluginState;
  rev: number;
  commit?: string;
};

export const vaultSchemaVersion: VaultV2["schemaVersion"] = 2;

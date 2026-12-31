import type { Profile } from "../compat/model";
import type { ComponentType, ReactNode } from "react";
import type {
  AiReview,
  BaseRecord,
  Batch,
  Game,
  Media,
  Page,
  PluginRecord,
  ProfileV2,
  Revision,
} from "./model";
import type { PluginRouterApi } from "./router";

export type RecordKindSpec = {
  id: string;
  label: string;
  collection?: string;
  pluralLabel?: string;
  icon?: string;
};

export type WorkspaceProps = {
  profile: ProfileV2;
  game?: Game;
  records: BaseRecord[];
  collections: Record<string, PluginRecord[]>;
  page: Page | string;
  subpath: string[];
  query: Record<string, string>;
  practice?: boolean;
  router: PluginRouterApi;
  update: (fn: (profile: ProfileV2) => void, afterSave?: () => void) => void;
  notify: (message: string) => void;
  openDetail: (id: string, kind?: string) => void;
  openEditor: (record?: BaseRecord, kind?: string) => void;
  openMedia: (id?: string, time?: number) => void;
  drill: (records: BaseRecord[], label: string) => void;
  children?: ReactNode;
};

export type ScopeBarProps = {
  profile: ProfileV2;
  records: BaseRecord[];
  collections: Record<string, PluginRecord[]>;
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  practice?: boolean;
};

export type ToolbarProps = {
  profile: ProfileV2;
  records: BaseRecord[];
  kind?: string;
  onImport?: () => void;
  onCreate?: () => void;
  notify: (message: string) => void;
};

export type DetailProps = {
  profile: ProfileV2;
  record: BaseRecord | PluginRecord;
  kind?: string;
  media: Media[];
  aiReviews: AiReview[];
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  openMedia: (id?: string, time?: number) => void;
  update: (fn: (profile: ProfileV2) => void, afterSave?: () => void) => void;
  notify: (message: string) => void;
  practice?: boolean;
};

export type EditorProps = {
  profile: ProfileV2;
  record?: BaseRecord | PluginRecord;
  kind?: string;
  onSave: (record: BaseRecord | PluginRecord) => void;
  onCancel: () => void;
  defaults?: Record<string, string>;
  practice?: boolean;
};

export type ImporterProps = {
  profile: ProfileV2;
  onImport: (result: {
    records?: BaseRecord[];
    collections?: Record<string, PluginRecord[]>;
    batch?: Batch;
  }) => void;
  onClose: () => void;
  notify: (message: string) => void;
  practice?: boolean;
};

export type HistoryProps = {
  profile: ProfileV2;
  history: Revision[];
  batches: Batch[];
  onRestore?: (revisionId: string) => void;
  onUndoBatch?: (batchId: string) => void;
};

export type GameWorkspaceAction =
  | { type: "open-detail"; id: string; kind?: string }
  | { type: "open-editor"; record?: BaseRecord; kind?: string }
  | { type: "open-import"; initialSite?: string; initialKind?: string }
  | { type: "open-history" }
  | { type: "open-pending-review" }
  | { type: "open-batch"; batch: string }
  | { type: "open-record-kind"; kind: string; shiftId?: string }
  | { type: "apply-route"; subpath: string[]; query: Record<string, string> }
  | { type: "apply-practice-scene"; scene: string; guide: string; stepId: string }
  | { type: "reset-profile" };

export type GameWorkspaceRouteState = {
  recordKind?: string;
  shiftId?: string;
  detailId?: string;
  mediaId?: string;
  highlightId?: string;
  time?: number;
};

export type GameWorkspaceBridge = {
  openDetail: (id: string, kind?: string) => void;
  openEditor: (record?: BaseRecord, kind?: string) => void;
  openImport: (initialSite?: string, initialKind?: string) => void;
  openHistory: () => void;
  openPendingReview: () => void;
  openBatch: (batch: string) => void;
  openRecordKind: (kind: string, shiftId?: string) => void;
  drill: (ids: string[], label: string) => void;
  onExternalNavigate: (nextPage: string) => void;
  applyRoute: (page: string, subpath: string[], query: Record<string, string>) => void;
  applyPracticeScene: (scene: string, guide: string, stepId: string) => void;
  captureViewState?: () => unknown;
  restoreViewState?: (snapshot: unknown) => void;
  resetViewState: () => void;
  getPendingCount: () => number;
  getRouteState: () => GameWorkspaceRouteState;
  getSyncState: () => Record<string, unknown>;
};

export type GameWorkspaceSurfaceProps = {
  profile: any;
  page: string;
  practice: boolean;
  online: boolean;
  visit: number;
  searchOpen: boolean;
  pageSlot: HTMLElement | null;
  toolbarSlot: HTMLElement | null;
  bannerSlot: HTMLElement | null;
  notesSlot: HTMLElement | null;
  update: (fn: (profile: any) => void, afterSave?: () => void) => void;
  notify: (message: string, batch?: string) => void;
  notifySpecial?: (kind: string, count: number) => void;
  navigate: (page: string) => void;
  openMedia: (id?: string, time?: number) => void;
  openHighlight: (id: string, highlight: string) => void;
  ensurePersonal: () => void;
  dismissHostModals: () => void;
  registerBridge: (bridge: GameWorkspaceBridge | null) => void;
  onRouteStateChange?: (state: GameWorkspaceRouteState) => void;
  onSyncStateChange?: (state: Record<string, unknown>) => void;
};

export type ProfileSettingsProps = {
  profile: ProfileV2;
  update: (fn: (profile: ProfileV2) => void, afterSave?: () => void) => void;
  notify: (message: string) => void;
  practice?: boolean;
  workspaceApi?: GameWorkspaceBridge | null;
  resetDemo?: () => void;
};

export type GameSettingsProps = {
  gameId: string;
  game?: Game;
  profile?: any;
  profiles: ProfileV2[];
  state?: Record<string, unknown>;
  setState?: (next: Record<string, unknown>) => void;
  online?: boolean;
  notify: (message: string) => void;
  practice?: boolean;
  workspaceApi?: GameWorkspaceBridge | null;
};

export type SearchHit = {
  id: string;
  kind: string;
  title: string;
  subtitle?: string;
  time?: number;
  score?: number;
  leading?: ReactNode;
  trailing?: ReactNode;
  open: () => void;
};

export type GameWorkspaceAdapter = {
  recordKinds?: RecordKindSpec[];
  reviewLabel?: (profile: Profile, review: AiReview) => string | undefined;
  surface?: ComponentType<GameWorkspaceSurfaceProps>;
  pages?: Record<string, ComponentType<WorkspaceProps>>;
  homeSection?: ComponentType<WorkspaceProps>;
  scopeBar?: ComponentType<ScopeBarProps>;
  toolbar?: ComponentType<ToolbarProps>;
  detail?: ComponentType<DetailProps>;
  editor?: ComponentType<EditorProps>;
  importer?: ComponentType<ImporterProps>;
  history?: ComponentType<HistoryProps>;
  formatField?: (field: string, value: unknown) => string;
  search?: (
    profile: any,
    query: string,
    helpers: {
      openDetail: (id: string, kind?: string) => void;
      openRecordKind?: (kind: string, id?: string) => void;
    },
  ) => SearchHit[];
};

export type GameSettingsAdapter = {
  profileSection?: ComponentType<ProfileSettingsProps>;
  gameSection?: ComponentType<GameSettingsProps>;
};

export type GameDataAdapter = {
  normalizeRecord?: (raw: unknown) => BaseRecord;
  normalizeCollectionItem?: (collection: string, raw: unknown) => PluginRecord;
  validateProfile?: (profile: ProfileV2) => { valid: boolean; errors: string[] };
  validateLegacyLinks?: (
    profile: any,
    ctx: { batches: ReadonlySet<string>; videos: ReadonlySet<string> },
  ) => boolean;
  migrateProfile?: (profile: ProfileV2, fromVersion?: number) => ProfileV2;
  upgradeLegacyProfile?: <T>(profile: T) => T;
  normalizeLegacyProfile?: <T>(profile: T) => void;
  createDemoProfile?: () => any;
  resetDemoProfile?: (existing: any) => any;
  countRecords?: (profile: any) => number;
  formatProfileStats?: (profile: any) => string;
  reservedGameNames?: string[];
  isEmptyProfile?: (profile: any) => boolean;
  backupHint?: string;
  seedDemo?: () => Partial<
    Pick<ProfileV2, "battles" | "collections" | "media" | "batches">
  >;
  exportSummary?: (profile: ProfileV2) => Record<string, unknown>;
};

export type GameAppearanceAdapter = {
  themeClass?: string;
  skin?: string;
  cssVars?: Record<string, string>;
  accentColor?: string;
  badgeLabel?: string;
  icon?: string;
  coverArt?: ComponentType;
  credits?: ComponentType;
  artCredits?: ComponentType;
  stylesHref?: string;
};

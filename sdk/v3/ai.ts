import type { AiReview, BaseRecord, Media, PluginRecord, ProfileV2 } from "./model";

export type RecordQuery = {
  kind?: string;
  from?: string;
  to?: string;
  mode?: string;
  stage?: string;
  weapon?: string;
  outcome?: string;
  recent?: number;
  limit?: number;
  offset?: number;
};

export type AnalyzeQuery = RecordQuery & {
  groupBy?: "date" | "mode" | "stage" | "weapon" | "outcome";
};

export type RecordRef = {
  id: string;
  kind: string;
  title?: string;
  time?: number;
  summary: Record<string, unknown>;
};

export type PagedResult<T> = {
  items: T[];
  total: number;
  offset: number;
  limit: number;
};

export type AnalyzeResult = {
  total: number;
  wins?: number;
  losses?: number;
  groups?: { key: string; count: number; extra?: Record<string, unknown> }[];
  stats: Record<string, unknown>;
};

export type CreateRecordInput = {
  kind?: string;
  key: string;
  time: number;
  mode: string;
  stage: string;
  weapon?: string;
  result?: BaseRecord["result"];
  duration?: number;
  title?: string;
  fields?: Record<string, unknown>;
};

export class AdapterRuleError extends Error {
  readonly safeForCaller = true;
  constructor(message: string) {
    super(message);
    this.name = "AdapterRuleError";
  }
}

export type AccessCtx = {
  profileId: string;
  gameId: string;
  privateText: boolean;
  media: boolean;
  analysis: boolean;
  highlights: boolean;
  write: boolean;
};

export type ReviewSubject = {
  kind: "record" | "collection" | "media";
  id: string;
  collection?: string;
  record?: BaseRecord | PluginRecord;
  media?: Media;
};

export type EvidenceContribution = {
  section: string;
  title: string;
  data: Record<string, unknown>;
  redacted?: boolean;
};

export type McpRouteHandler = {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  handle: (
    args: Record<string, unknown>,
    ctx: { profile: ProfileV2; access: AccessCtx },
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
};

export type ReviewSubjectChoice = {
  subject: { kind: string; id: string; time?: number };
  label: string;
  time?: number;
};

export type GameAiAdapter = {
  gameLabel?: string;
  weaponLabel?: string;
  hasRichHudAnalysis?: boolean;
  supportsKind?: (kind: string) => boolean;
  supportsOpenTarget?: (target: string) => boolean;
  normalizeCreateMode?: (mode: string) => string;
  formatModeLabel?: (mode: string) => string;
  listRecords?: (
    profile: ProfileV2,
    query: RecordQuery,
    access: AccessCtx,
  ) => PagedResult<RecordRef>;
  listLegacyRecords?: (
    profile: unknown,
    query: RecordQuery,
    access: AccessCtx,
  ) => Record<string, unknown>;
  getRecord?: (
    profile: ProfileV2,
    id: string,
    kind: string | undefined,
    access: AccessCtx,
  ) => Record<string, unknown> | null;
  getLegacyRecord?: (
    profile: unknown,
    handle: string,
    query: { limit: number; offset: number },
    helpers: {
      lookup: (p: unknown, handle: string) => { kind: string; row: Record<string, unknown> };
      handle: (kind: string, id: string) => string;
      grants: AccessCtx;
      reviews: (item: { kind: string; row: Record<string, unknown> }) => unknown;
      highlights: (handle: string) => unknown;
    },
  ) => Record<string, unknown>;
  analyze?: (
    profile: ProfileV2,
    query: AnalyzeQuery,
    access: AccessCtx,
  ) => AnalyzeResult;
  analyzeLegacy?: (
    profile: unknown,
    query: AnalyzeQuery,
  ) => Record<string, unknown>;
  linkedMedia?: (
    profile: unknown,
    item: { kind: string; row: Record<string, unknown> },
  ) => Media[];
  mediaRecordLinks?: (
    profile: unknown,
    mediaId: string,
    handleFn: (kind: string, id: string) => string,
  ) => { record: string; time?: number }[];
  recentReviewSubjects?: (profile: unknown) => ReviewSubjectChoice[];
  recordFacts?: (
    row: Record<string, unknown>,
    kind: string,
  ) => string[];
  recentFacts?: (totals: Record<string, unknown>, kind: string) => string[];
  createRecord?: (
    profile: ProfileV2,
    input: CreateRecordInput,
    access: AccessCtx,
  ) => BaseRecord | PluginRecord;
  onLegacyRecordCreated?: (profile: unknown, record: BaseRecord) => void;
  buildEvidence?: (
    profile: ProfileV2,
    subject: ReviewSubject,
    access: AccessCtx,
  ) => EvidenceContribution[];
  formatReview?: (review: AiReview) => { title: string; text: string };
  mcpRoutes?: McpRouteHandler[];
};

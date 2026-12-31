import type { MatchSummaryStats } from "./analysis";

/** Types for a Matchstamp v2 page. The host installs the global before page scripts. */
export type Json =
  null | boolean | number | string | Json[] | { [key: string]: Json };
export type Destination =
  | "home"
  | "battles"
  | "analysis"
  | "media"
  | "notes"
  | "settings"
  | "settings.plugin"
  | `tab.${string}`;
export interface MatchSummary {
  id: string;
  time?: number;
  duration?: number;
  result: "win" | "lose" | "other";
  mode: string;
  stage: string;
  weapon: string;
  ours?: number;
  theirs?: number;
}
export interface PluginContext {
  tab: string;
  practice: boolean;
  theme: "light" | "dark";
  reducedMotion: boolean;
  preferences: Record<string, string | boolean>;
  defaults: Partial<Record<"mode" | "stage" | "weapon", string>>;
  /** null means unavailable, [] means the user has no matches. */
  records: MatchSummary[] | null;
  /** Full-profile statistics, subject to the same grant as records. */
  summary: MatchSummaryStats | null;
  canSave: boolean;
  state: Json;
}
export interface Matchstamp {
  readonly apiVersion: 2;
  subscribe(render: (context: PluginContext) => void): () => void;
  navigate(destination: Destination): void;
  createMatch(): void;
  openMatch(id: string): void;
  saveState(value: Json): void;
}
declare global {
  const matchstamp: Matchstamp;
  interface Window {
    readonly matchstamp: Matchstamp;
  }
}

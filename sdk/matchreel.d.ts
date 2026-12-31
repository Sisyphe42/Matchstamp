import type { Matchstamp } from "./matchstamp";
export * from "./matchstamp";

/** @deprecated Use Matchstamp. */
export type MatchReel = Matchstamp;

declare global {
  /** @deprecated Use matchstamp. */
  const matchreel: Matchstamp;
  interface Window {
    /** @deprecated Use window.matchstamp. */
    readonly matchreel: Matchstamp;
  }
}
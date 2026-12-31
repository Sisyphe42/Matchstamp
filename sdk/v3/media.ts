import type { ComponentType } from "react";
import type { Link, Profile } from "../compat/model";
import type { Media, ProfileV2 } from "./model";

export type VideoSampleFrame = {
  time: number;
  width: number;
  height: number;
  imageData: ImageData;
};

export type VideoCue = {
  id?: string;
  kind: string;
  time: number;
  end?: number;
  title: string;
  evidence: string;
  confidence?: number;
  data?: Record<string, unknown>;
};

export type VideoAnalyzer = {
  id: string;
  label: string;
  sampleRateHz?: number;
  analyze: (ctx: {
    mediaId: string;
    duration: number;
    readFrame: (time: number) => Promise<VideoSampleFrame>;
    signal?: AbortSignal;
  }) => Promise<VideoCue[]>;
};

export type VideoOverlaySampler = {
  width: number;
  height: number;
  aspectRatio?: number;
  aspectTolerance?: number;
  readFrame: (pixels: Uint8ClampedArray, time: number) => unknown;
};

export type VideoScanAnalyzer = {
  id: string;
  label: string;
  sampleHud?: boolean;
  overlay?: VideoOverlaySampler;
  analyzeSamples: (ctx: {
    samples: unknown[];
    hud: unknown[];
    width: number;
    height: number;
    step: number;
    cuts: { time: number; kind: string }[];
  }) => {
    events: { time: number; kind: string; title: string; evidence: string }[];
    graphs: number[];
  };
  proxyLoader?: (
    file: File,
    signal: AbortSignal,
  ) => Promise<File | undefined>;
};

export type MediaRecordLinkItem = {
  id: string;
  title: string;
  subtitle?: string;
  time?: number;
  kind: string;
};

export type MediaRecordLinkAdapter = {
  matchRecord?: (
    profile: ProfileV2,
    media: Media,
    cues: readonly VideoCue[],
  ) => { recordId: string; start: number; end?: number; offset?: number }[];
  labelLink?: (profile: ProfileV2, link: Link) => string;
  timelineTitle?: string;
  linksByMedia?: (profile: Profile, mediaId: string) => MediaRecordLinkItem[];
  detachWarning?: (profile: Profile, mediaId: string) => string | undefined;
  detachMedia?: (profile: Profile, mediaId: string) => void;
};

export type DemoMediaBatch = {
  additions: Media[];
  upgrade?: {
    id: string;
    fingerprint: string;
    renameFrom?: string;
    renameTo?: string;
  };
  credits: Map<string, string>;
  seeded: string[];
  failed: boolean;
};

export type DemoMediaLoader = {
  id: string;
  label: string;
  kind: Media["kind"];
  load: (signal?: AbortSignal) => Promise<{
    name: string;
    mimeType: string;
    bytes: Uint8Array;
    duration?: number;
  }>;
};

export type DemoMediaHook = {
  hasDemoMedia: (profile: Profile) => boolean;
  loadDemoMedia: (
    profile: Profile,
    signal: AbortSignal,
  ) => Promise<DemoMediaBatch>;
  proxyLoader?: (
    file: File,
    signal: AbortSignal,
  ) => Promise<File | undefined>;
};

export type GameMediaAdapter = {
  analyzers?: VideoAnalyzer[];
  scanAnalyzer?: VideoScanAnalyzer;
  cueIcons?: Record<
    string,
    ComponentType<{ kind: string; title: string; size?: number }>
  >;
  linker?: MediaRecordLinkAdapter;
  demoMedia?: DemoMediaLoader[];
  demoMediaHook?: DemoMediaHook;
  formatModeLabel?: (mode: string) => string;
};

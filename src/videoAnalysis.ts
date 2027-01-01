import { msg } from "./i18n";
import type { VideoScanAnalyzer } from "../sdk/v3";
import { resolveGamePlugin } from "./host/registry/builtins";
import {
  detectCuts,
  suggestSegments,
  type Cut,
  type Segment,
} from "./videoSignals";
import { sampleVideo } from "./videoFrames";

export type ScanEvent = {
  time: number;
  kind: string;
  title: string;
  evidence: string;
};
export type Scan = {
  events: ScanEvent[];
  graphs: number[];
};
export type VideoHudFrame = {
  time: number;
  teams?: [number, number, number];
  banners: number;
  ouch: boolean;
  dots?: boolean;
  result: boolean;
};
export type VideoResult = Scan & {
  width: number;
  height: number;
  duration: number;
  step: number;
  hud: unknown[];
  cuts: Cut[];
  segments: Segment[];
  sampleCount: number;
};
export type ScanState = {
  status: "idle" | "running" | "ready" | "cancelled" | "error";
  progress?: number;
  result?: VideoResult;
  error?: string;
};
const idle: ScanState = { status: "idle" };

export const genericScanAnalyzer: VideoScanAnalyzer = {
  id: "generic-cuts",
  get label() { return msg("通用画面切换解析"); },
  sampleHud: false,
  analyzeSamples: ({ cuts }) => ({
    events: cuts.map((c) => ({
      time: c.time,
      kind: "cut" as const,
      title: c.kind === "dark" ? "黑场结束" : "画面切换",
      evidence: "画面变化线索，需要人工核对",
    })),
    graphs: [],
  }),
};

type ProxyLoader = (
  file: File,
  signal: AbortSignal,
) => Promise<File | undefined>;

const runningTasks = new Set<VideoAnalysis>();
let analysisGeneration = 0;

export function bumpAnalysisGeneration(): void {
  analysisGeneration++;
  for (const task of [...runningTasks]) {
    task.cancel();
  }
}

// A task belongs to a File instance and analyzer object identity. Replacing a
// plugin or bumping the generation never reuses a stale task or callback.
export class VideoAnalysis {
  private state = idle;
  private listeners = new Set<() => void>();
  private task?: { controller: AbortController; owner: object };
  constructor(
    private file: File,
    private analyzer: VideoScanAnalyzer = genericScanAnalyzer,
  ) {}
  snapshot = () => this.state;
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };
  private publish(state: ScanState) {
    this.state = state;
    for (const notify of this.listeners) notify();
  }
  ownedBy(owner: object) {
    return this.task?.owner === owner;
  }
  cancel(owner?: object) {
    if (!this.task || (owner && !this.ownedBy(owner))) return false;
    this.task.controller.abort();
    this.task = undefined;
    runningTasks.delete(this);
    this.publish({ status: "cancelled", result: this.state.result });
    return true;
  }
  dismiss() {
    if (this.state.status === "error")
      this.publish(
        this.state.result
          ? { status: "ready", result: this.state.result }
          : idle,
      );
  }
  async start(owner: object, proxyLoader?: ProxyLoader) {
    if (this.task) return;
    const controller = new AbortController();
    const { signal } = controller;
    this.task = { controller, owner };
    runningTasks.add(this);
    const previous = this.state.result;
    const update = (progress: number) => {
      if (!signal.aborted && progress !== this.state.progress)
        this.publish({ status: "running", progress, result: previous });
    };
    update(0);
    try {
      const read = (file: File) =>
        sampleVideo(
          file,
          signal,
          (n, total) => update(Math.floor((100 * n) / total)),
          this.analyzer.overlay,
        );
      const proxy = await proxyLoader?.(this.file, signal).catch(
        () => undefined,
      );
      signal.throwIfAborted();
      const { duration, width, height, step, samples, hud } = await (proxy
        ? read(proxy).catch(() => read(this.file))
        : read(this.file));
      signal.throwIfAborted();
      const cuts = detectCuts(samples, duration);
      const analyzed = this.analyzer.analyzeSamples({
        samples,
        hud,
        width,
        height,
        step,
        cuts,
      });
      const result: VideoResult = {
        duration,
        width,
        height,
        step,
        hud,
        cuts,
        sampleCount: samples.length,
        segments: suggestSegments(cuts, duration),
        events: analyzed.events,
        graphs: analyzed.graphs,
      };
      this.task = undefined;
      runningTasks.delete(this);
      this.publish({ status: "ready", result });
      return result;
    } catch (error) {
      if (signal.aborted) {
        runningTasks.delete(this);
        return;
      }
      this.task = undefined;
      runningTasks.delete(this);
      this.publish({
        status: "error",
        result: previous,
        error: error instanceof Error ? error.message : msg("解析失败，请重试。"),
      });
    }
  }
}

function resolveAnalyzer(
  target?: string | VideoScanAnalyzer,
): VideoScanAnalyzer {
  if (target && typeof target === "object" && "analyzeSamples" in target)
    return target;
  if (typeof target === "string")
    return resolveGamePlugin(target).media?.scanAnalyzer ?? genericScanAnalyzer;
  return genericScanAnalyzer;
}

export function createAnalysisCache() {
  let cachedGeneration = analysisGeneration;
  let caches = new WeakMap<VideoScanAnalyzer, WeakMap<File, VideoAnalysis>>();
  return function resolve(
    file: File,
    target?: string | VideoScanAnalyzer,
  ) {
    if (cachedGeneration !== analysisGeneration) {
      cachedGeneration = analysisGeneration;
      caches = new WeakMap();
    }
    const analyzer = resolveAnalyzer(target);
    let cache = caches.get(analyzer);
    if (!cache) {
      cache = new WeakMap<File, VideoAnalysis>();
      caches.set(analyzer, cache);
    }
    let analysis = cache.get(file);
    if (!analysis) {
      analysis = new VideoAnalysis(file, analyzer);
      cache.set(file, analysis);
    }
    return analysis;
  };
}
// Keep the last visit available when the user goes to Settings to grant access.
// Only a live media grant carries that cache into the next visit.
export let analysisFor = createAnalysisCache();
const readers = new Set<AbortSignal>();
export function retainAnalysis(signal: AbortSignal) {
  if (signal.aborted) return;
  readers.add(signal);
  signal.addEventListener("abort", () => readers.delete(signal), {
    once: true,
  });
}
export function libraryCache() {
  return readers.size ? analysisFor : createAnalysisCache();
}
export function publishLibraryCache(cache: typeof analysisFor) {
  analysisFor = cache;
}

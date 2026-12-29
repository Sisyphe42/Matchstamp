import { battleEvents, type BattleEvent, type HudFrame } from "./battleEvents";
import { graphMoments } from "./replayGraph";
import {
  detectCuts,
  suggestSegments,
  type Cut,
  type Segment,
} from "./videoSignals";
import { sampleVideo } from "./videoFrames";

export type Scan = {
  events: (
    BattleEvent | { time: number; kind: "cut"; title: string; evidence: string }
  )[];
  graphs: number[];
};
export type VideoResult = Scan & {
  width: number;
  height: number;
  duration: number;
  step: number;
  hud: HudFrame[];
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

type ProxyLoader = (
  file: File,
  signal: AbortSignal,
) => Promise<File | undefined>;

// A task belongs to a File instance. Reconnecting a different file cannot
// reuse the previous scan, and dropping the last file reference frees it.
export class VideoAnalysis {
  private state = idle;
  private listeners = new Set<() => void>();
  private task?: { controller: AbortController; owner: object };
  constructor(
    private file: File,
    private splatoon: boolean,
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
          this.splatoon,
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
      const result = {
        duration,
        width,
        height,
        step,
        hud,
        cuts,
        sampleCount: samples.length,
        segments: suggestSegments(cuts, duration),
        events: this.splatoon
          ? battleEvents(hud, step)
          : cuts.map((c) => ({
              time: c.time,
              kind: "cut" as const,
              title: c.kind === "dark" ? "黑场结束" : "画面切换",
              evidence: "画面变化线索，需要人工核对",
            })),
        graphs: this.splatoon ? graphMoments(samples, width, height, step) : [],
      };
      this.task = undefined;
      this.publish({ status: "ready", result });
      return result;
    } catch (error) {
      if (signal.aborted) return;
      this.task = undefined;
      this.publish({
        status: "error",
        result: previous,
        error: error instanceof Error ? error.message : "解析失败，请重试。",
      });
    }
  }
}
export function createAnalysisCache() {
  const games = new WeakMap<File, VideoAnalysis>();
  const splatoonScans = new WeakMap<File, VideoAnalysis>();
  return function resolve(file: File, splatoon: boolean) {
    const cache = splatoon ? splatoonScans : games;
    let analysis = cache.get(file);
    if (!analysis) {
      analysis = new VideoAnalysis(file, splatoon);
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

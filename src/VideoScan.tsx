import { useEffect, useRef, useSyncExternalStore } from "react";
import { ScanLine, ScanSearch, X } from "lucide-react";
import type { VideoAnalysis, Scan } from "./videoAnalysis";
import "./videoScan.css";

const empty = () => undefined;
const noop = () => () => {};
export function useScan(analysis?: VideoAnalysis) {
  return useSyncExternalStore(
    analysis?.subscribe ?? noop,
    analysis?.snapshot ?? empty,
  );
}

export function VideoScan({
  analysis,
  autoStart,
  proxyLoader,
  onScan,
}: {
  analysis: VideoAnalysis;
  autoStart?: boolean;
  proxyLoader?: (file: File, signal: AbortSignal) => Promise<File | undefined>;
  onScan: (scan: Scan) => void;
}) {
  const { progress, error, result: scan } = useScan(analysis)!;
  const owner = useRef({});
  function start() {
    void analysis
      .start(owner.current, autoStart ? proxyLoader : undefined)
      .then((result) => {
        if (result) onScan(result);
      });
  }
  useEffect(() => {
    if (autoStart && !analysis.snapshot().result) start();
    const current = owner.current;
    return () => {
      analysis.cancel(current);
    };
  }, [analysis, autoStart]);
  const label = scan ? "重新解析" : "解析视频";
  return (
    <div className="videoScan">
      {progress != null ? (
        <div className="scanProgress">
          <progress aria-label="解析进度" max={100} value={progress} />
          <span>解析中 {progress}%</span>
          <button aria-label="取消解析" onClick={() => analysis.cancel()}>
            <X />
          </button>
        </div>
      ) : (
        <button aria-label={label} title={label} onClick={start}>
          {scan ? <ScanLine /> : <ScanSearch />}
        </button>
      )}
      {error && (
        <div className="scanError" role="alert">
          {error}
          <button onClick={() => analysis.dismiss()} aria-label="关闭解析错误">
            <X />
          </button>
        </div>
      )}
    </div>
  );
}

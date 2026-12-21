import { useEffect, useRef, useState } from "react";
import { ScanLine, ScanSearch, X } from "lucide-react";
import { battleEvents, type BattleEvent } from "./battleEvents";
import { demoSamples } from "./localFilm";
import { sampleVideo } from "./videoFrames";
import { graphMoments } from "./replayGraph";
import "./videoScan.css";

export type Scan = {
  events: BattleEvent[];
  graphs: number[];
};
type Props = {
  scan?: Scan;
  setScan: (result: Scan) => void;
  file: File;
  autoStart?: boolean;
};

export function VideoScan({ scan, setScan, file, autoStart }: Props) {
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState("");
  const job = useRef<AbortController | null>(null);
  useEffect(() => {
    if (autoStart && !scan) void start();
    return () => {
      job.current?.abort();
      job.current = null;
    };
  }, [file]);
  async function start() {
    if (job.current) return;
    const task = new AbortController();
    job.current = task;
    setProgress(0);
    setError("");
    try {
      const read = (input: File) =>
        sampleVideo(input, task.signal, (done, total) => {
          if (job.current === task)
            setProgress(Math.floor((100 * done) / total));
        });
      const proxy = autoStart
        ? await demoSamples(file, task.signal).catch(() => undefined)
        : undefined;
      const { samples, hud, width, height, step } = await (proxy
        ? read(proxy).catch(() => read(file))
        : read(file));
      if (job.current !== task || task.signal.aborted) return;
      setScan({
        events: battleEvents(hud, step),
        graphs: graphMoments(samples, width, height, step),
      });
    } catch (err) {
      if (job.current === task && !task.signal.aborted)
        setError(err instanceof Error ? err.message : "解析失败，请重试。");
    } finally {
      if (job.current === task) {
        job.current = null;
        setProgress(undefined);
      }
    }
  }
  const label = scan ? "重新解析" : "解析视频";
  return (
    <div className="videoScan">
      {progress != null ? (
        <div className="scanProgress">
          <progress aria-label="解析进度" max={100} value={progress} />
          <span>解析中 {progress}%</span>
          <button aria-label="取消解析" onClick={() => job.current?.abort()}>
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
          <button onClick={() => setError("")} aria-label="关闭解析错误">
            <X />
          </button>
        </div>
      )}
    </div>
  );
}

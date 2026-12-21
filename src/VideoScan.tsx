import { useEffect, useRef, useState } from "react";
import {
  ScanLine,
  Repeat,
  X,
  BookmarkPlus,
  Link2,
  ChartSpline,
  Play,
  RotateCcw,
  MonitorPlay,
  ArrowRight,
} from "lucide-react";
import { sampleVideo } from "./videoFrames";
import {
  detectCuts,
  suggestSegments,
  type Cut,
  type Segment,
} from "./videoSignals";
import { graphMoments } from "./replayGraph";
import { clock } from "./mediaCore";
import type { Link } from "./model";
import "./videoScan.css";

type Scan = {
  width: number;
  height: number;
  duration: number;
  step: number;
  thumbs: { time: number; src: string }[];
  cuts: Cut[];
  segments: Segment[];
  graphs: number[];
};
type Props = {
  file: File;
  splatoon: boolean;
  links: Link[];
  position: number;
  jump: (time: number) => void;
  repeating?: number;
  playback: (span?: Segment) => void;
  autoStart?: boolean;
  draft?: (span: Segment) => void;
  bookmark?: (time: number, title: string) => void;
};

export function VideoScan({
  file,
  autoStart,
  splatoon,
  links,
  position,
  jump,
  repeating,
  playback,
  draft,
  bookmark,
}: Props) {
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [scan, setScan] = useState<Scan>();
  const [error, setError] = useState("");
  const [more, showMore] = useState(false);
  const job = useRef<AbortController | null>(null);
  function stop() {
    job.current?.abort();
    job.current = null;
    setProgress(undefined);
  }
  useEffect(() => {
    setScan(undefined);
    setError("");
    setProgress(undefined);
    showMore(false);
    if (autoStart) void start();
    return () => {
      job.current?.abort();
      job.current = null;
    };
  }, [file]);
  async function start() {
    if (job.current) return;
    playback();
    const task = new AbortController();
    job.current = task;
    setProgress({ done: 0, total: 0 });
    setError("");
    try {
      const { samples, thumbs, width, height, duration, step } =
        await sampleVideo(file, task.signal, (done, total) => {
          if (job.current === task) setProgress({ done, total });
        });
      if (job.current !== task) return;
      const cuts = detectCuts(samples, duration);
      const segments = suggestSegments(cuts, duration);
      const graphs = splatoon ? graphMoments(samples, width, height, step) : [];
      setScan({
        width,
        height,
        duration,
        step,
        thumbs,
        cuts,
        segments,
        graphs,
      });
      showMore(false);
    } catch (err) {
      if (job.current === task)
        setError(
          err instanceof Error ? err.message : "解析失败，请重试或重连原文件。",
        );
    } finally {
      if (job.current === task) {
        job.current = null;
        setProgress(undefined);
      }
    }
  }
  const active = scan?.thumbs.findLastIndex((t) => t.time <= position) ?? -1;
  const frames = scan?.thumbs || [];
  return (
    <section className="panel videoScan" aria-label="录像解析">
      <div className="ml-actions scanTools">
        <ScanLine size={20} />
        <h3>录像解析</h3>
        {scan && !progress && (
          <button
            className="textBtn"
            onClick={() => {
              playback();
              setScan(undefined);
              setError("");
            }}
          >
            清除结果
          </button>
        )}
        {progress ? (
          <button className="btn" onClick={stop}>
            <X />
            取消解析
          </button>
        ) : (
          <button className={"btn " + (!scan ? "primary" : "")} onClick={start}>
            {scan ? <RotateCcw /> : <MonitorPlay />}
            {scan ? "重新解析" : "解析视频"}
          </button>
        )}
      </div>
      {progress && (
        <div className="scanProgress" aria-live="polite">
          <progress
            aria-label="抽帧进度"
            max={progress.total || 1}
            value={progress.total ? progress.done : undefined}
          />
          <small>
            {!progress.total
              ? "正在打开视频…"
              : progress.done === progress.total
                ? "正在比较画面…"
                : "正在抽帧　" +
                  Math.floor((progress.done * 100) / progress.total) +
                  "%"}
          </small>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {!scan && !progress && (
        <p className="muted">
          在本机提取预览帧，查找黑场和切镜{splatoon ? "，定位回放趋势图" : ""}
          。解析结果仅在当前素材打开期间保留。
        </p>
      )}
      {scan && (
        <div className="scanResults">
          <div className="scanData">
            <b>
              {scan.width} × {scan.height}
            </b>
            <span>{clock(scan.duration)}</span>
            <span>每 {Number(scan.step.toFixed(2))} 秒采样</span>
            <span>仅本次查看</span>
          </div>
          <div className="scanReel" aria-label="按时间预览">
            {frames.map(({ src, time }, i) => (
              <button
                key={i}
                className="scanFrame"
                aria-current={active === i ? "true" : undefined}
                onClick={() => jump(time)}
                title={"跳到 " + clock(time)}
                aria-label={"预览 " + clock(time)}
              >
                <img src={src} alt="" />
                <span>{clock(time)}</span>
              </button>
            ))}
          </div>
          {!!scan.graphs.length && (
            <div className="scanGraphs">
              <h4>
                <ChartSpline size={17} /> 疑似回放趋势图 · {scan.graphs.length}
              </h4>
              <small>这里标的是图表出现的视频时间。局内时间仍需校准。</small>
              {scan.graphs.map((t) => (
                <div className="row wrap" key={t}>
                  <button className="textBtn" onClick={() => jump(t)}>
                    <Play size={14} />
                    {clock(t)}
                  </button>
                  {bookmark && (
                    <button
                      className="btn"
                      onClick={() => bookmark(t, "回放趋势图")}
                    >
                      <BookmarkPlus />
                      添加图表书签
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="scanSection">
            <h4>画面变化 · {scan.cuts.length}</h4>
            {scan.cuts.length ? (
              <div className="cutList">
                {scan.cuts.map((c) => (
                  <button
                    className="scanCut"
                    key={c.time}
                    onClick={() => jump(c.time)}
                  >
                    <span>{c.kind === "dark" ? "黑场结束" : "切镜"}</span>
                    {clock(c.time)}
                  </button>
                ))}
              </div>
            ) : (
              <small>未发现明显转场。可点预览帧定位，再手动标记。</small>
            )}
          </div>
          {!!scan.segments.length && (
            <div className="scanSection">
              <h4>候选区间 · {scan.segments.length}</h4>
              <small>
                转场也可能来自菜单或回放。点时间核对画面
                {draft ? "，确认起止后再保存关联。" : "。"}
              </small>
              {scan.segments.slice(0, more ? undefined : 4).map((s, i) => {
                const overlap = links.some(
                  (l) => l.start < s.end && (l.end ?? Infinity) > s.start,
                );
                return (
                  <div className="scanSegment" key={s.start}>
                    <span className="scanIndex">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div className="scanRange">
                      <button title="查看起点" onClick={() => jump(s.start)}>
                        {clock(s.start)}
                      </button>
                      <ArrowRight size={14} />
                      <button
                        title="查看结束前的画面"
                        onClick={() => jump(Math.max(s.start, s.end - 0.5))}
                      >
                        {clock(s.end)}
                      </button>
                    </div>
                    <small>
                      {overlap
                        ? "与已有区间重叠"
                        : "时长 " + clock(s.end - s.start)}
                    </small>
                    <button
                      className="textBtn scanLoop"
                      aria-pressed={repeating === s.start}
                      onClick={() =>
                        playback(repeating === s.start ? undefined : s)
                      }
                    >
                      <Repeat size={15} />
                      {repeating === s.start ? "停止预览" : "循环预览"}
                    </button>
                    {draft && (
                      <button className="btn" onClick={() => draft(s)}>
                        <Link2 />
                        关联对局
                      </button>
                    )}
                  </div>
                );
              })}
              {scan.segments.length > 4 && (
                <button className="textBtn" onClick={() => showMore(!more)}>
                  {more ? "收起区间" : "查看全部区间"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

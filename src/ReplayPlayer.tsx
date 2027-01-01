import { msg } from "./i18n";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  BookmarkPlus,
  Check,
  Maximize,
  Minimize,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { clock, parseClock } from "./mediaCore";
import {
  adjacentTime,
  cueAt,
  cueTime,
  iconPitch,
  placeCues,
  type Cue,
} from "./reelTimeline";
import type { Segment } from "./videoSignals";
import "./replayPlayer.css";
import { CueIcon } from "./CueIcon";

type Props = {
  children: ReactNode;
  scanner?: ReactNode;
  video: RefObject<HTMLVideoElement | null>;
  position: number;
  duration: number;
  scene?: number;
  cues: Cue[];
  gameId?: string;
  jump: (t: number) => void;
  scrub: (t: number) => void;
  skip: (seconds: number) => void;
  bookmark: () => void;
  loop?: Segment;
  stopLoop: () => void;
  notify: (message: string) => void;
};

const percent = (time: number, duration: number) =>
  duration > 0
    ? Math.min(100, Math.max(0, (time / duration) * 100)) + "%"
    : "0%";

export function Timeline({
  cues,
  gameId,
  duration,
  position,
  jump,
  scrub,
  loop,
}: Pick<
  Props,
  "cues" | "gameId" | "duration" | "position" | "jump" | "scrub" | "loop"
>) {
  const rail = useRef<HTMLDivElement>(null);
  const activeTime = cueAt(cues, position);
  const [width, resize] = useState(0);
  const { positions, lanes } = useMemo(
    () => placeCues(cues, duration, width),
    [cues, duration, width],
  );
  useLayoutEffect(() => {
    const el = rail.current!;
    const measure = () => resize(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="reel-timeline" ref={rail}>
      {lanes > 0 && width > 0 && (
        <div className="reel-rows" role="group" aria-label={msg("时间轴事件")}>
          <div className="reel-points" style={{ height: lanes * iconPitch }}>
            {positions.map(({ point, x, lane }, i) => {
              const label = [
                cueTime(point),
                point.title,
                point.kind === "link" || point.kind === "mark"
                  ? point.evidence
                  : "",
              ]
                .join(" ")
                .trim();
              return (
                <button
                  key={point.kind + "-" + point.time + "-" + i}
                  type="button"
                  aria-current={activeTime === point.time ? "time" : undefined}
                  data-kind={point.kind}
                  data-time={point.time}
                  className="reel-event"
                  aria-label={label}
                  style={{ left: x, bottom: lane * iconPitch + 1 }}
                  onClick={(e) => {
                    if (e.detail)
                      rail.current
                        ?.closest<HTMLElement>(".ml-screen")
                        ?.focus({ preventScroll: true });
                    jump(point.time);
                  }}
                >
                  <CueIcon cue={point} gameId={gameId} />
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="reel-seek">
        <div className="reel-track" aria-hidden>
          {cues
            .filter((c) => c.kind === "link")
            .map((c, i) => (
              <i
                key={i}
                className="reel-span"
                style={{
                  left: percent(c.time, duration),
                  right: percent(duration - (c.end ?? duration), duration),
                }}
              />
            ))}
          <i
            className="reel-elapsed"
            style={{ width: percent(position, duration) }}
          />
          {loop && (
            <i
              className="reel-loop"
              style={{
                left: percent(loop.start, duration),
                right: percent(duration - loop.end, duration),
              }}
            />
          )}
          <i
            className="reel-head"
            style={{ left: percent(position, duration) }}
          />
        </div>
        <input
          type="range"
          min={0}
          max={duration || 1}
          step="any"
          value={Math.min(position, duration)}
          disabled={!duration}
          aria-label={msg("播放进度")}
          aria-valuetext={clock(position) + " / " + clock(duration)}
          onChange={(e) => scrub(e.currentTarget.valueAsNumber)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              scrub(
                Math.max(
                  0,
                  Math.min(
                    duration,
                    position + (e.key === "ArrowLeft" ? -5 : 5),
                  ),
                ),
              );
            }
          }}
        />
      </div>
    </div>
  );
}

export function ReplayPlayer(props: Props) {
  const {
    children,
    video,
    duration,
    position,
    scene,
    jump,
    skip,
    bookmark,
    loop,
    stopLoop,
    notify,
  } = props;
  const root = useRef<HTMLDivElement>(null);
  const [playing, playState] = useState(false);
  const [volume, volumeState] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [full, setFull] = useState(false);
  const [precise, edit] = useState<string>();
  const [waiting, buffer] = useState(false);
  useEffect(() => {
    const v = video.current!;
    const sync = () => {
      playState(!v.paused && !v.ended);
      volumeState(v.muted ? 0 : v.volume);
      setSpeed(v.playbackRate);
    };
    const screen = () => setFull(document.fullscreenElement === root.current);
    const events = ["play", "pause", "ended", "volumechange", "ratechange"];
    sync();
    events.forEach((name) => v.addEventListener(name, sync));
    document.addEventListener("fullscreenchange", screen);
    return () => {
      events.forEach((name) => v.removeEventListener(name, sync));
      document.removeEventListener("fullscreenchange", screen);
    };
  }, [video]);
  function toggle() {
    const v = video.current;
    if (!v) return;
    if (v.paused)
      void v.play().catch((e) => {
        if (e.name !== "AbortError") notify(msg("无法播放，请检查视频"));
      });
    else v.pause();
  }
  function fullscreen() {
    const action = full
      ? document.exitFullscreen()
      : root.current?.requestFullscreen?.();
    if (action) void action.catch(() => notify(msg("当前窗口不支持全屏播放")));
    else notify(msg("当前窗口不支持全屏播放"));
  }
  function mute() {
    const v = video.current!;
    if (v.volume === 0) {
      v.volume = 1;
      v.muted = false;
    } else v.muted = !v.muted;
    volumeState(v.muted ? 0 : v.volume);
  }
  function addBookmark() {
    if (full) void document.exitFullscreen().catch(() => {});
    bookmark();
  }
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const field = e.target as HTMLElement;
    if (field.matches("input,select,textarea")) return;
    const key = e.key.toLowerCase();
    if (key === "[" || key === "]") {
      const target = adjacentTime(
        props.cues,
        video.current?.currentTime ?? position,
        key === "[" ? -1 : 1,
      );
      if (target != null) {
        root.current?.focus({ preventScroll: true });
        jump(target);
        const rows = root.current?.querySelector(".reel-rows");
        const marker = rows?.querySelector('[data-time="' + target + '"]');
        if (rows && marker) {
          const box = marker.getBoundingClientRect();
          const view = rows.getBoundingClientRect();
          if (box.top < view.top) rows.scrollTop += box.top - view.top;
          else if (box.bottom > view.bottom)
            rows.scrollTop += box.bottom - view.bottom;
        }
      }
    } else if (key === "arrowleft") skip(-5);
    else if (key === "arrowright") skip(5);
    else if (key === "k" || (key === " " && !field.closest("button"))) toggle();
    else if (key === "m") addBookmark();
    else if (key === "f") fullscreen();
    else return;
    e.preventDefault();
  }
  return (
    <div
      className="ml-screen"
      ref={root}
      tabIndex={0}
      role="region"
      aria-label={msg("录像播放器")}
      aria-keyshortcuts="[ ] K M F"
      onKeyDown={keys}
    >
      <div
        className="reel-stage"
        onClick={() => {
          root.current?.focus({ preventScroll: true });
          toggle();
        }}
        onWaitingCapture={() => buffer(true)}
        onPlayingCapture={() => buffer(false)}
        onCanPlayCapture={() => buffer(false)}
      >
        {children}
        {!playing && (
          <span aria-hidden className="reel-center">
            <Play fill="currentColor" size={26} />
          </span>
        )}
        {playing && waiting && (
          <span role="status" className="reel-wait">
            {msg("正在缓冲…")}
          </span>
        )}
      </div>
      <div className="reel-console">
        <Timeline {...props} />
        <div className="reel-tools">
          <button
            className="reel-play"
            onClick={toggle}
            aria-label={playing ? msg("暂停") : msg("播放")}
            title={playing ? msg("暂停 (K)") : msg("播放 (K)")}
          >
            {playing ? (
              <Pause size={17} fill="currentColor" />
            ) : (
              <Play size={17} fill="currentColor" />
            )}
          </button>
          {([-5, 5] as const).map((d) => (
            <button
              className="reel-skip"
              key={d}
              onClick={() => skip(d)}
              aria-label={d < 0 ? msg("后退 5 秒") : msg("前进 5 秒")}
              title={d < 0 ? msg("后退 5 秒 (←)") : msg("前进 5 秒 (→)")}
            >
              {d < 0 ? <RotateCcw /> : <RotateCw />}
              <span>5</span>
            </button>
          ))}
          <div className="reel-clock">
            <button
              title={msg("输入时间跳转")}
              aria-label={msg("指定播放时间")}
              onClick={() =>
                edit(precise == null ? clock(position) : undefined)
              }
            >
              {clock(Math.floor(position))}
              <span>/</span>
              {clock(Math.floor(duration))}
            </button>
            {scene != null && <span>{msg("局内 {0}", clock(scene))}</span>}
          </div>
          {precise != null && (
            <form
              className="reel-precise"
              onSubmit={(e) => {
                e.preventDefault();
                const n = parseClock(precise);
                jump(n);
                if (n >= 0 && n < duration) edit(undefined);
              }}
            >
              <input
                type="text"
                aria-label={msg("指定视频时间")}
                autoFocus
                value={precise}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => edit(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    edit(undefined);
                  }
                }}
              />
              <button aria-label={msg("确认跳转")}>
                <Check size={17} />
              </button>
              <button
                type="button"
                aria-label={msg("关闭时间输入")}
                onClick={() => edit(undefined)}
              >
                <X size={16} />
              </button>
            </form>
          )}
          <div className="reel-space" />
          {props.scanner}
          {loop && (
            <button
              className="reel-stop"
              onClick={stopLoop}
              aria-label={msg("停止循环")}
              title={msg("停止循环")}
            >
              <Repeat size={17} />
            </button>
          )}
          <div className="reel-volume">
            <button
              onClick={mute}
              aria-label={volume ? msg("静音") : msg("取消静音")}
              title={volume ? msg("静音") : msg("取消静音")}
            >
              {volume === 0 ? (
                <VolumeX />
              ) : volume < 0.5 ? (
                <Volume1 />
              ) : (
                <Volume2 />
              )}
            </button>
            <input
              type="range"
              aria-label={msg("音量")}
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => {
                const v = video.current!;
                v.volume = e.currentTarget.valueAsNumber;
                v.muted = false;
                volumeState(v.volume);
              }}
            />
          </div>
          <label className="reel-rate" title={msg("播放速度")}>
            {speed}×
            <select
              aria-label={msg("播放速度")}
              value={speed}
              onChange={(e) => {
                video.current!.playbackRate = Number(e.target.value);
                setSpeed(video.current!.playbackRate);
              }}
            >
              {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={addBookmark}
            title={msg("添加书签 (M)")}
            aria-label={msg("标记当前时刻")}
          >
            <BookmarkPlus />
          </button>
          <button
            onClick={fullscreen}
            aria-label={full ? msg("退出全屏") : msg("全屏")}
            title={full ? msg("退出全屏 (F)") : msg("全屏 (F)")}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
    </div>
  );
}

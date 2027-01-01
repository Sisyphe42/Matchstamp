import { msg } from "./i18n";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Download, Play, Pause, Volume2, VolumeX } from "lucide-react";
import { Modal } from "./Modal";
import { clock, localFiles, mediaKey } from "./mediaCore";
import { highlightError, type Clip } from "./highlights";
import { exportHighlights, exportType } from "./highlightExport";

export function ClipPlayer({
  file,
  start,
  end,
  muted,
  videoRef,
  onFinish,
  auto = false,
}: {
  file: File;
  start: number;
  end: number;
  muted?: boolean;
  videoRef?: RefObject<HTMLVideoElement | null>;
  onFinish?: () => void;
  auto?: boolean;
}) {
  const fallback = useRef<HTMLVideoElement>(null);
  const ref = videoRef ?? fallback;
  const [failure, fail] = useState("");
  const [position, seek] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [quiet, mute] = useState(false);
  function toggle() {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => fail(msg("无法播放此片段。")));
    else v.pause();
  }
  const done = useRef(onFinish);
  done.current = onFinish;
  useEffect(() => {
    const v = ref.current!;
    const url = URL.createObjectURL(file);
    fail("");
    seek(start);
    setPlaying(false);
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      v.pause();
      seek(end);
      done.current?.();
    };
    const tick = () => {
      if (v.paused) return;
      seek(Math.max(start, Math.min(end, v.currentTime)));
      if (!v.seeking && v.currentTime >= end) stop();
      else frame = requestAnimationFrame(tick);
    };
    v.onloadedmetadata = () => {
      if (!Number.isFinite(v.duration) || end > v.duration + 0.001) {
        fail(msg("录像时长不符，请重连原文件或调整范围。"));
        return;
      }
      v.currentTime = start;
      if (auto) void v.play().catch(() => fail(msg("请点击播放按钮继续。")));
    };
    v.onplay = () => {
      setPlaying(true);
      if (v.currentTime >= end || v.currentTime < start) v.currentTime = start;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    v.onpause = () => setPlaying(false);
    v.onseeking = () => {
      if (v.currentTime < start - 0.001) v.currentTime = start;
      else if (v.currentTime > end + 0.001) v.currentTime = end;
    };
    v.onended = stop;
    v.onerror = () => fail(msg("无法播放，请重连可解码的原录像。"));
    v.src = url;
    return () => {
      cancelAnimationFrame(frame);
      v.onloadedmetadata =
        v.onpause =
        v.onplay =
        v.onended =
        v.onseeking =
        v.onerror =
          null;
      v.pause();
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
    };
  }, [file, start, end, ref, auto]);
  return (
    <div className="hl-player">
      <video
        className="hl-video"
        ref={ref}
        onClick={toggle}
        muted={muted ?? quiet}
        playsInline
        preload="auto"
        aria-label={msg("片段预览")}
      />
      <div className="hl-controls">
        <button
          type="button"
          aria-label={playing ? msg("暂停片段") : msg("播放片段")}
          onClick={toggle}
        >
          {playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <input
          type="range"
          min={start}
          max={end}
          step={0.001}
          value={position}
          aria-label={msg("片段进度")}
          aria-valuetext={clock(position)}
          onChange={(e) => {
            const time = e.target.valueAsNumber;
            if (ref.current) ref.current.currentTime = time;
            seek(time);
          }}
        />
        <time>
          {clock(Math.floor(position * 10) / 10)} / {clock(end)}
        </time>
        {muted == null && (
          <button
            type="button"
            onClick={() => mute(!quiet)}
            aria-label={quiet ? msg("开启片段声音") : msg("片段静音")}
          >
            {quiet ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        )}
      </div>
      {failure && <p role="alert">{failure}</p>}
    </div>
  );
}

export function ExportDialog({
  profileId,
  clips,
  close,
}: {
  profileId: string;
  clips: Clip[];
  close: () => void;
}) {
  const [sound, setSound] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, play] = useState(false);
  const [progress, report] = useState<number>();
  const [error, fail] = useState("");
  const job = useRef<AbortController>(undefined);
  useEffect(() => () => job.current?.abort(), []);
  const ranges = clips.map(({ media, highlight: h }) => ({
    file: localFiles.get(mediaKey(profileId, media.id)),
    invalid: highlightError(media, h),
    start: h.start,
    end: h.end,
  }));
  const active = ranges[index];
  const unavailable = ranges.some((r) => !r.file || r.invalid);
  const total = ranges.reduce((n, r) => n + r.end - r.start, 0);
  const busy = progress != null;
  async function run() {
    if (job.current || unavailable) return;
    play(false);
    const task = (job.current = new AbortController());
    report(0);
    fail("");
    try {
      const video = await exportHighlights(
        ranges.map((r) => ({ file: r.file!, start: r.start, end: r.end })),
        sound,
        task.signal,
        report,
      );
      task.signal.throwIfAborted();
      const link = document.createElement("a");
      const url = URL.createObjectURL(video);
      link.download =
        "Matchstamp-" +
        (clips.length > 1 ? "highlights" : "highlight") +
        "-" +
        Date.now() +
        ".webm";
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      close();
    } catch (e) {
      if (!task.signal.aborted)
        fail(e instanceof Error ? e.message : msg("导出失败，请重试。"));
    } finally {
      job.current = undefined;
      report(undefined);
    }
  }
  return (
    <Modal title={msg("核对导出")} close={close}>
      <div className="hl-export">
        <b>{msg("{0} 段 · {1} · WebM", clips.length, clock(total))}</b>
        {!busy && active.file && !active.invalid && (
          <ClipPlayer
            key={index}
            file={active.file}
            start={active.start}
            end={active.end}
            muted={!sound}
            auto={playing}
            onFinish={() => {
              if (playing && index < clips.length - 1) setIndex(index + 1);
              else play(false);
            }}
          />
        )}
        <ol>
          {clips.map(({ media, highlight: h }, i) => (
            <li key={h.id}>
              <button
                disabled={busy}
                aria-current={i === index}
                onClick={() => {
                  play(false);
                  setIndex(i);
                }}
              >
                <strong>
                  {i + 1}. {h.title}
                </strong>
                <span>
                  {clock(h.start)} – {clock(h.end)}
                </span>
                <small>
                  {media.name}
                  {!ranges[i].file
                    ? msg(" · 未连接")
                    : ranges[i].invalid
                      ? " · " + ranges[i].invalid
                      : ""}
                </small>
              </button>
            </li>
          ))}
        </ol>
        <div className="row wrap">
          <label>
            <input
              type="checkbox"
              checked={sound}
              disabled={busy}
              onChange={(e) => setSound(e.target.checked)}
            />{" "}
            {msg("保留原声")}
          </label>
          {!busy && (
            <button
              className="btn"
              disabled={unavailable}
              onClick={() => {
                setIndex(0);
                play(!playing);
              }}
            >
              <Play size={15} />
              {playing ? msg("结束连播") : msg("预览全部")}
            </button>
          )}
        </div>
        <small>
          {sound
            ? msg("将包含原片声音，请留意语音和隐私。")
            : msg("导出文件不含音轨。")}
          {msg("按播放时长在本机转码，请保持页面可见。")}
        </small>
        {unavailable && (
          <p role="alert">{msg("请先重连缺失的录像并核对范围。")}</p>
        )}
        {!exportType(sound) && (
          <p role="alert">
            {msg("当前浏览器不支持此格式，请用新版 Edge 或 Chrome。")}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {busy ? (
          <div className="row wrap">
            <progress aria-label={msg("导出进度")} max="100" value={progress} />
            {progress}%
            <button className="btn" onClick={() => job.current?.abort()}>
              {msg("取消导出")}
            </button>
          </div>
        ) : (
          <button
            className="btn primary"
            disabled={unavailable || !exportType(sound)}
            onClick={run}
          >
            <Download size={16} />
            {msg("开始导出")}
          </button>
        )}
      </div>
    </Modal>
  );
}

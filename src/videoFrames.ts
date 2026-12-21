import { hudWidth, hudHeight, readHud, type HudFrame } from "./battleEvents";
import type { Sample } from "./videoSignals";

type Scan = {
  duration: number;
  width: number;
  height: number;
  step: number;
  samples: Sample[];
  hud: HudFrame[];
  thumbs: { time: number; src: string }[];
};

function ready(
  video: HTMLVideoElement,
  signal: AbortSignal,
  event: "loadeddata" | "seeked",
  start: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(
      () => finish(new Error("读取视频帧超时，请检查本地文件或转码后重试。")),
      15000,
    );
    function finish(error?: unknown) {
      clearTimeout(timer);
      video.removeEventListener(event, frame);
      video.removeEventListener("error", failed);
      signal.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve();
    }
    const failed = () =>
      finish(new Error("无法解码录像，请检查原文件或使用 H.264 编码的 MP4。"));
    const cancel = () => finish(new DOMException("已取消解析", "AbortError"));
    const frame = () => {
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) failed();
      else finish();
    };
    if (signal.aborted) return cancel();
    if (video.error) return failed();
    video.addEventListener(event, frame);
    video.addEventListener("error", failed);
    signal.addEventListener("abort", cancel);
    try {
      start();
    } catch {
      failed();
    }
  });
}

function canvas(width: number, height: number) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const ctx = element.getContext("2d", {
    willReadFrequently: true,
    alpha: false,
  });
  if (!ctx) throw new Error("浏览器无法读取视频画面，请关闭其他标签页后重试。");
  return ctx;
}

export async function sampleVideo(
  file: File,
  signal: AbortSignal,
  progress: (done: number, total: number) => void,
  onPreview?: (thumbs: Scan["thumbs"]) => void,
  splatoon = false,
): Promise<Scan> {
  signal.throwIfAborted();
  // A separate decoder keeps playback, audio and the user's playhead untouched.
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  const src = URL.createObjectURL(file);
  try {
    await ready(video, signal, "loadeddata", () => {
      video.src = src;
    });
    const { duration, videoWidth: width, videoHeight: height } = video;
    if (!Number.isFinite(duration) || duration <= 0 || !width || !height)
      throw new Error(
        "无法读取视频时长或画面尺寸，请选择包含视频轨的完整录像。",
      );

    // Limit raw RGBA storage to ~24 MiB even for multi-hour recordings.
    const step = Math.max(1, Math.ceil(duration / 600)) / 2;
    const total = Math.min(1200, Math.ceil(duration / step));
    const count = Math.min(12, total);
    const previews = new Set(
      Array.from({ length: count }, (_, i) =>
        Math.round((i * (total - 1)) / Math.max(1, count - 1)),
      ),
    );
    const hud: HudFrame[] = [];
    const overlay =
      splatoon && Math.abs(width / height - 16 / 9) < 0.035
        ? canvas(hudWidth, hudHeight)
        : null;
    const small = canvas(96, 54);
    const preview = canvas(240, 135);
    const scale = Math.min(240 / width, 135 / height);
    const w = width * scale,
      h = height * scale;
    const samples: Sample[] = [];
    const thumbs: Scan["thumbs"] = [];
    progress(0, total);
    // Decode the overview first. Store samples by time, not by seek order.
    const order = [...previews];
    for (let i = 0; i < total; i++) if (!previews.has(i)) order.push(i);
    for (const [index, i] of order.entries()) {
      signal.throwIfAborted();
      const time = i * step;
      if (i) {
        await ready(video, signal, "seeked", () => {
          video.currentTime = time;
        });
      }
      try {
        if (overlay) {
          overlay.drawImage(video, 0, 0, hudWidth, hudHeight);
          hud[i] = readHud(
            overlay.getImageData(0, 0, hudWidth, hudHeight).data,
            time,
          );
        }
        small.drawImage(video, 0, 0, 96, 54);
        samples[i] = { time, pixels: small.getImageData(0, 0, 96, 54).data };
        if (previews.has(i)) {
          preview.drawImage(video, (240 - w) / 2, (135 - h) / 2, w, h);
          thumbs.push({
            time,
            src: preview.canvas.toDataURL("image/jpeg", 0.8),
          });
        }
      } catch {
        throw new Error("无法读取录像画面，请检查原文件并重新解析。");
      }
      if (index + 1 === count) onPreview?.(thumbs);
      progress(index + 1, total);
    }
    signal.throwIfAborted();
    return { duration, width, height, step, samples, hud, thumbs };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(src);
  }
}

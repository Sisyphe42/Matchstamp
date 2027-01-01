import { msg } from "./i18n";
import type { VideoOverlaySampler } from "../sdk/v3";
import type { Sample } from "./videoSignals";

type Scan = {
  duration: number;
  width: number;
  height: number;
  step: number;
  samples: Sample[];
  hud: unknown[];
};

export function ready(
  video: HTMLVideoElement,
  signal: AbortSignal,
  event: "loadeddata" | "seeked",
  start: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(
      () => finish(new Error(msg("读取视频帧超时，请检查本地文件或转码后重试。"))),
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
      finish(new Error(msg("无法解码录像，请检查原文件或使用 H.264 编码的 MP4。")));
    const cancel = () => finish(new DOMException(msg("已取消解析"), "AbortError"));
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
  if (!ctx) throw new Error(msg("浏览器无法读取视频画面，请关闭其他标签页后重试。"));
  return ctx;
}

export async function withVideo<T>(
  file: File,
  signal: AbortSignal,
  use: (video: HTMLVideoElement) => Promise<T>,
) {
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
        msg("无法读取视频时长或画面尺寸，请选择包含视频轨的完整录像。"),
      );

    return await use(video);
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(src);
  }
}

export function videoDuration(file: File, signal: AbortSignal) {
  return withVideo(file, signal, async (video) => video.duration);
}

export async function sampleVideo(
  file: File,
  signal: AbortSignal,
  progress: (done: number, total: number) => void,
  overlaySampler?: VideoOverlaySampler,
): Promise<Scan> {
  return withVideo(file, signal, async (video) => {
    const { duration, videoWidth: width, videoHeight: height } = video;
    // Limit raw RGBA storage to ~24 MiB even for multi-hour recordings.
    const step = Math.max(1, Math.ceil(duration / 600)) / 2;
    const total = Math.min(1200, Math.ceil(duration / step));
    const hud: unknown[] = [];
    const targetAspect = overlaySampler?.aspectRatio ?? 16 / 9;
    const aspectTolerance = overlaySampler?.aspectTolerance ?? 0.035;
    const overlay =
      overlaySampler && Math.abs(width / height - targetAspect) < aspectTolerance
        ? canvas(overlaySampler.width, overlaySampler.height)
        : null;
    const small = canvas(96, 54);
    const samples: Sample[] = [];
    progress(0, total);
    for (let i = 0; i < total; i++) {
      signal.throwIfAborted();
      const time = i * step;
      if (i) {
        await ready(video, signal, "seeked", () => {
          video.currentTime = time;
        });
      }
      try {
        if (overlay && overlaySampler) {
          overlay.drawImage(
            video,
            0,
            0,
            overlaySampler.width,
            overlaySampler.height,
          );
          hud[i] = overlaySampler.readFrame(
            overlay.getImageData(
              0,
              0,
              overlaySampler.width,
              overlaySampler.height,
            ).data,
            time,
          );
        }
        small.drawImage(video, 0, 0, 96, 54);
        samples[i] = { time, pixels: small.getImageData(0, 0, 96, 54).data };
      } catch {
        throw new Error(msg("无法读取录像画面，请检查原文件并重新解析。"));
      }
      progress(i + 1, total);
    }
    signal.throwIfAborted();
    return { duration, width, height, step, samples, hud };
  });
}

function preview(source: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const out = canvas(
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  );
  out.drawImage(source, 0, 0, out.canvas.width, out.canvas.height);
  const encoded = out.canvas.toDataURL("image/jpeg", 0.82);
  if (!encoded.startsWith("data:image/jpeg;base64,"))
    throw new Error(msg("无法编码预览。"));
  return encoded.slice(encoded.indexOf(",") + 1);
}

export async function imagePreview(file: File, signal: AbortSignal) {
  signal.throwIfAborted();
  const bitmap = await createImageBitmap(file);
  try {
    signal.throwIfAborted();
    return preview(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

export async function videoPreviews(
  file: File,
  times: number[],
  signal: AbortSignal,
) {
  return withVideo(file, signal, async (video) => {
    if (
      !Number.isFinite(video.duration) ||
      times.some((t) => !Number.isFinite(t) || t < 0 || t >= video.duration)
    ) {
      throw new Error(msg("请指定在录像时长内的时间点。"));
    }
    const frames: string[] = [];
    for (const time of times) {
      signal.throwIfAborted();
      if (video.currentTime !== time)
        await ready(video, signal, "seeked", () => {
          video.currentTime = time;
        });
      frames.push(preview(video, video.videoWidth, video.videoHeight));
    }
    return frames;
  });
}

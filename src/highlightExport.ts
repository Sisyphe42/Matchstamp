import { ready, withVideo } from "./videoFrames";
import { spanError } from "./mediaCore";

export type ExportRange = { file: File; start: number; end: number };

export function exportType(sound: boolean) {
  const type = sound ? "video/webm;codecs=vp8,opus" : "video/webm;codecs=vp8";
  if (
    typeof MediaRecorder !== "undefined" &&
    MediaRecorder.isTypeSupported(type) &&
    typeof HTMLCanvasElement.prototype.captureStream === "function" &&
    (!sound || typeof AudioContext !== "undefined")
  )
    return type;
}

function paintUntil(
  video: HTMLVideoElement,
  end: number,
  signal: AbortSignal,
  draw: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    let frame = 0;
    let last = performance.now();
    let position = video.currentTime;
    function finish(error?: unknown) {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      video.pause();
      signal.removeEventListener("abort", cancel);
      error ? reject(error) : resolve();
    }
    function cancel() {
      finish(signal.reason);
    }
    const timer = setInterval(() => {
      if (video.error || performance.now() - last > 15000)
        finish(new Error("录像播放中断，请检查文件并保持此页可见。"));
    }, 500);
    function tick() {
      if (video.currentTime >= end || video.ended) {
        finish(
          video.currentTime + 0.05 < end
            ? new Error("录像提前结束，请核对时间范围。")
            : undefined,
        );
        return;
      }
      if (position !== video.currentTime) {
        last = performance.now();
        position = video.currentTime;
      }
      try {
        draw();
      } catch (error) {
        finish(error);
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) return cancel();
    frame = requestAnimationFrame(tick);
  });
}

// A single pair of output tracks survives changes of source, codec and size.
export async function exportHighlights(
  ranges: ExportRange[],
  sound: boolean,
  cancel: AbortSignal,
  report: (progress: number) => void,
) {
  const mimeType = exportType(sound);
  if (!mimeType || !ranges.length)
    throw new Error("浏览器不支持此导出格式，请用新版 Edge 或 Chrome。");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("无法创建视频画布。");
  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort(cancel.reason);
  const onVisibility = () => {
    if (document.hidden)
      controller.abort(new Error("页面转入后台，已停止导出。请保持窗口可见。"));
  };
  const audio = sound ? new AudioContext() : undefined;
  const out = audio?.createMediaStreamDestination();
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  const parts: Blob[] = [];
  const total = ranges.reduce((n, r) => n + r.end - r.start, 0);
  let elapsed = 0;
  cancel.addEventListener("abort", stop);
  document.addEventListener("visibilitychange", onVisibility);
  try {
    cancel.throwIfAborted();
    if (audio) await audio.resume();
    for (const { file, start, end } of ranges) {
      await withVideo(file, signal, async (video) => {
        const error = spanError({ start, end }, video.duration);
        if (error) throw new Error(error);
        if (start)
          await ready(video, signal, "seeked", () => {
            video.currentTime = start;
          });
        const w = video.videoWidth,
          h = video.videoHeight;
        if (!recorder) {
          const scale = Math.min(
            1,
            1920 / Math.max(w, h),
            1080 / Math.min(w, h),
          );
          canvas.width = Math.max(2, Math.round((w * scale) / 2) * 2);
          canvas.height = Math.max(2, Math.round((h * scale) / 2) * 2);
          stream = canvas.captureStream(30);
          if (out) stream.addTrack(out.stream.getAudioTracks()[0]);
          recorder = new MediaRecorder(stream, {
            mimeType,
            videoBitsPerSecond: 6000000,
          });
          recorder.ondataavailable = (e) => {
            if (e.data.size) parts.push(e.data);
          };
          recorder.onerror = () =>
            controller.abort(new Error("浏览器编码失败，请缩短片段后重试。"));
        }
        const factor = Math.min(canvas.width / w, canvas.height / h);
        const source = audio?.createMediaElementSource(video);
        if (source && out) {
          source.connect(out);
          video.muted = false;
        }
        ctx.fillStyle = "black";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const draw = () => {
          ctx.drawImage(
            video,
            (canvas.width - w * factor) / 2,
            (canvas.height - h * factor) / 2,
            w * factor,
            h * factor,
          );
          report(
            Math.floor(
              (100 * (elapsed + Math.max(0, video.currentTime - start))) /
                total,
            ),
          );
        };
        try {
          signal.throwIfAborted();
          if (recorder.state === "inactive") recorder.start(1000);
          else recorder.resume();
          draw();
          await video.play();
          await paintUntil(video, end, signal, draw);
          recorder.pause();
          elapsed += end - start;
        } finally {
          source?.disconnect();
        }
      });
    }
    signal.throwIfAborted();
    const encoder = recorder as MediaRecorder | undefined;
    if (!encoder) throw new Error("未生成录像。");
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("结束编码超时。")),
        15000,
      );
      encoder.onstop = () => {
        clearTimeout(timeout);
        resolve();
      };
      encoder.stop();
    });
    signal.throwIfAborted();
    if (!parts.length)
      throw new Error("未生成录像，请核对范围或使用更长的片段。");
    report(100);
    return new Blob(parts, { type: "video/webm" });
  } finally {
    document.removeEventListener("visibilitychange", onVisibility);
    cancel.removeEventListener("abort", stop);
    const encoder = recorder as MediaRecorder | undefined;
    if (encoder && encoder.state !== "inactive") encoder.stop();
    (stream as MediaStream | undefined)?.getTracks().forEach((t) => t.stop());
    out?.stream.getTracks().forEach((t) => t.stop());
    await audio?.close();
  }
}

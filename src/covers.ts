import { msg } from "./i18n";
import type { GameCover } from "./model";

const mime = "data:image/webp;base64,";
const maxBytes = 300 * 1024;
const maxSide = 1440;
const decodeError = "无法读取封面。请选择有效的静态 JPEG、PNG 或 WebP 图片。";

function tag(bytes: Uint8Array, offset: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

function staticImage(bytes: Uint8Array, type: string) {
  if (type === "image/jpeg")
    return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (type === "image/webp") {
    return (
      tag(bytes, 0) === "RIFF" &&
      tag(bytes, 8) === "WEBP" &&
      (tag(bytes, 12) !== "VP8X" || !(bytes[20] & 2))
    );
  }
  if (
    type !== "image/png" ||
    tag(bytes, 0) !== "\x89PNG" ||
    tag(bytes, 4) !== "\r\n\x1a\n"
  )
    return false;
  for (let i = 8; i + 12 <= bytes.length; i += 12 + view.getUint32(i)) {
    const key = tag(bytes, i + 4);
    if (key === "acTL") return false;
    if (key === "IDAT") return true;
  }
  return false;
}

// Backups only accept the single opaque frame emitted by our thumbnail encoder.
// Do not interpret arbitrary URLs, animation chunks or embedded file metadata.
export function isCover(value: unknown): value is GameCover {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== 3
  )
    return false;
  const { data, x, y } = value as GameCover;
  if (
    ![x, y].every((v) => Number.isInteger(v) && v >= 0 && v <= 100) ||
    typeof data !== "string" ||
    data.length > mime.length + 4 * Math.ceil(maxBytes / 3) ||
    !data.startsWith(mime)
  )
    return false;
  try {
    const payload = data.slice(mime.length),
      binary = atob(payload);
    if (
      binary.length < 32 ||
      btoa(binary) !== payload ||
      binary.slice(0, 4) !== "RIFF" ||
      binary.slice(8, 16) !== "WEBPVP8 " ||
      binary.slice(23, 26) !== "\x9d\x01\x2a"
    )
      return false;
    const header = new DataView(
      Uint8Array.from(binary.slice(0, 30), (c) => c.charCodeAt(0)).buffer,
    );
    const frame = header.getUint32(16, true);
    return (
      header.getUint32(4, true) + 8 === binary.length &&
      20 + frame + (frame % 2) === binary.length &&
      !(header.getUint8(20) & 1) &&
      [26, 28].every((i) => {
        const n = header.getUint16(i, true);
        return n > 0 && n <= maxSide;
      })
    );
  } catch {
    return false;
  }
}

// Opaque canvas output in Chromium includes an sRGB profile. Store just the
// VP8 frame in a simple WebP container with its exact length.
function singleFrame(url: string) {
  if (!url.startsWith(mime)) throw Error(msg("当前浏览器不支持 WebP 封面。"));
  const image = atob(url.slice(mime.length));
  const word = (i: number) =>
    image.charCodeAt(i) +
    image.charCodeAt(i + 1) * 256 +
    image.charCodeAt(i + 2) * 65536 +
    image.charCodeAt(i + 3) * 16777216;
  for (let i = 12; i + 8 <= image.length;) {
    const size = word(i + 4),
      next = i + 8 + size + (size % 2);
    if (image.slice(i, i + 4) === "VP8 ") {
      const frame = "WEBP" + image.slice(i, next);
      const n = frame.length;
      if (n + 8 > maxBytes) return;
      return (
        mime +
        btoa(
          "RIFF" +
            String.fromCharCode(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, 0) +
            frame,
        )
      );
    }
    i = next;
  }
  throw Error(msg(decodeError));
}

export async function readCover(file: File): Promise<GameCover> {
  if (file.size > 10 * 1024 * 1024)
    throw Error(msg("请选择 10 MB 以内的封面。"));
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!staticImage(bytes, file.type)) throw Error(msg(decodeError));
  const image = await createImageBitmap(file).catch(() => {
    throw Error(msg(decodeError));
  });
  try {
    const { width, height } = image;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw Error(msg(decodeError));
    const ratio = Math.min(1, maxSide / Math.max(width, height));
    for (const scale of [ratio, ratio * 0.72, ratio * 0.48]) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.fillStyle = "#17162e";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = singleFrame(canvas.toDataURL("image/webp", 0.83));
      const cover = { data, x: 50, y: 50 };
      if (data && isCover(cover)) return cover;
    }
    throw Error(msg("封面过大，请选用尺寸更小的图片。"));
  } finally {
    image.close();
  }
}

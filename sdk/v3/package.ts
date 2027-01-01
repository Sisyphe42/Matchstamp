import { sha256 } from "@noble/hashes/sha2.js";
import { deflate, Inflate, type ZStream } from "pako";
import type { GamePlugin } from "../sandbox";
import {
  hasPrototypeKey,
  isPrototypeKey,
  isSafeRelPath,
  parseAnyPluginManifest,
  type GamePluginManifestV3,
} from "./manifest";

export const PACKAGE_MAGIC = new Uint8Array([
  0x4d, 0x53, 0x50, 0x4b, 0x47, 0x31, 0x00,
]);
export const PACKAGE_FORMAT_VERSION = 1 as const;

export const DEFAULT_MAX_COMPRESSED_BYTES = 32 * 1024 * 1024;
export const DEFAULT_MAX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
export const DEFAULT_MAX_FILES = 1024;

export type PackedPluginPackage = {
  bytes: Uint8Array;
  sha256: string;
  integrity: Record<string, string>;
  manifest: GamePlugin | GamePluginManifestV3;
  fileCount: number;
  totalBytes: number;
};

export type UnpackedPluginPackage = {
  manifest: GamePlugin | GamePluginManifestV3;
  files: Record<string, Uint8Array>;
  integrity: Record<string, string>;
  sha256: string;
  fileCount: number;
  totalBytes: number;
};

export type UnpackPluginOptions = {
  maxCompressedBytes?: number;
  maxUncompressedBytes?: number;
  maxFiles?: number;
};

const sha256HexPattern = /^[0-9a-f]{64}$/;
const decodeChunkSize = 32768; // multiple of 4 for chunked atob decoding
const payloadKeys = new Set([
  "formatVersion",
  "manifest",
  "integrity",
  "files",
]);
const encodeChunkSize = 0x7ffe; // 32766 bytes (multiple of 3) so chunked btoa joins cleanly

function check(valid: unknown, message: string): asserts valid {
  if (!valid) throw new Error(message);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function checkSafeKey(path: string, label: string) {
  check(
    !isPrototypeKey(path) &&
      !Object.hasOwn(Object.prototype, path) &&
      isSafeRelPath(path),
    label + " 包含非法路径 " + path,
  );
}

function comparePaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const input = new Uint8Array(bytes.byteLength);
  input.set(bytes);
  const view = globalThis.crypto?.subtle
    ? new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", input))
    : sha256(input);
  let out = "";
  for (let i = 0; i < view.length; i++) {
    out += view[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function base64Encode(bytes: Uint8Array): string {
  if (!bytes.byteLength) return "";
  const native = bytes as Uint8Array & { toBase64?: () => string };
  if (native.toBase64) return native.toBase64();
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += encodeChunkSize) {
    const end = Math.min(offset + encodeChunkSize, bytes.byteLength);
    let binary = "";
    for (let i = offset; i < end; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    parts.push(btoa(binary));
  }
  return parts.length === 1 ? parts[0] : parts.join("");
}

function isBase64DataChar(code: number): boolean {
  return (
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    (code >= 48 && code <= 57) || // 0-9
    code === 43 || // +
    code === 47 // /
  );
}

export function base64Decode(b64: string): Uint8Array {
  check(typeof b64 === "string" && b64.length % 4 === 0, "文件内容不是有效的 Base64 编码");
  if (!b64.length) return new Uint8Array(0);
  const len = b64.length;
  let pad = 0;
  if (b64.charCodeAt(len - 1) === 61) {
    pad = b64.charCodeAt(len - 2) === 61 ? 2 : 1;
  }
  const dataEnd = len - pad;
  for (let i = 0; i < dataEnd; i++) {
    check(isBase64DataChar(b64.charCodeAt(i)), "文件内容不是有效的 Base64 编码");
  }
  const native = Uint8Array as typeof Uint8Array & {
    fromBase64?: (input: string) => Uint8Array;
  };
  if (native.fromBase64) return native.fromBase64(b64);
  const out = new Uint8Array((len / 4) * 3 - pad);
  let outOffset = 0;
  for (let offset = 0; offset < len; offset += decodeChunkSize) {
    const end = Math.min(offset + decodeChunkSize, len);
    const binary = atob(b64.slice(offset, end));
    for (let i = 0; i < binary.length; i++) {
      out[outOffset++] = binary.charCodeAt(i);
    }
  }
  return out;
}

function assertZlibHeader(compressed: Uint8Array) {
  check(compressed.byteLength >= 2, "插件包压缩数据过短");
  const cmf = compressed[0];
  const flg = compressed[1];
  check(
    (cmf & 0x0f) === 8 && (cmf >> 4) <= 7 && ((cmf << 8) + flg) % 31 === 0,
    "插件包压缩格式无效，仅支持标准 zlib 流",
  );
}

function inflateBounded(
  compressed: Uint8Array,
  maxUncompressedBytes: number,
): Uint8Array {
  assertZlibHeader(compressed);
  const inflater = new Inflate();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let endStatus: number | undefined;
  let sizeError: Error | undefined;
  let stream: ZStream | undefined;

  inflater.onStart = (strm: ZStream) => {
    stream = strm;
  };
  inflater.onData = (chunk: Uint8Array<ArrayBuffer>) => {
    total += chunk.byteLength;
    if (total > maxUncompressedBytes) {
      sizeError = new Error(
        `插件包解压后超过上限 ${maxUncompressedBytes} 字节`,
      );
      throw sizeError;
    }
    chunks.push(new Uint8Array(chunk));
  };
  inflater.onEnd = (status: number) => {
    endStatus = status;
  };

  try {
    const ok = inflater.push(compressed, true);
    if (sizeError) throw sizeError;
    if (!ok || inflater.err || endStatus !== 0) {
      throw new Error("插件包压缩数据损坏或不完整");
    }
  } catch (error) {
    if (sizeError) throw sizeError;
    throw new Error(
      error instanceof Error && error.message
        ? error.message
        : "插件包解压失败",
    );
  }

  check(stream !== undefined && stream.avail_in === 0, "插件包压缩流末尾包含多余数据");

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function verifyDeclaredEntries(
  manifest: GamePlugin | GamePluginManifestV3,
  files: Record<string, Uint8Array>,
) {
  if (manifest.apiVersion === 3) {
    check(
      Object.hasOwn(files, manifest.entry),
      "缺少清单声明的入口文件 " + manifest.entry,
    );
    for (const tab of manifest.tabs ?? []) {
      if (tab.entry !== undefined) {
        check(
          Object.hasOwn(files, tab.entry),
          "缺少页面声明的入口文件 " + tab.entry,
        );
      }
    }
    return;
  }
  for (const tab of manifest.tabs ?? []) {
    check(
      Object.hasOwn(files, tab.entry),
      "缺少页面声明的入口文件 " + tab.entry,
    );
  }
}

export async function packPluginPackage(
  manifest: GamePlugin | GamePluginManifestV3,
  files: Record<string, Uint8Array>,
): Promise<PackedPluginPackage> {
  const validated = parseAnyPluginManifest(manifest);
  check(
    isPlainObject(files) && !hasPrototypeKey(files),
    "files 应为不含原型键的对象",
  );

  const paths = Object.keys(files).sort(comparePaths);
  check(
    paths.length <= DEFAULT_MAX_FILES,
    `插件包文件数量超过上限 ${DEFAULT_MAX_FILES}`,
  );
  const integrity: Record<string, string> = {};
  const encodedFiles: Record<string, string> = {};
  let totalBytes = 0;

  for (const path of paths) {
    checkSafeKey(path, "files");
    check(path !== "plugin.json", "files 不得包含保留文件名 plugin.json");
    const content = files[path];
    check(content instanceof Uint8Array, "文件内容必须是 Uint8Array: " + path);
    totalBytes += content.byteLength;
    check(
      totalBytes <= DEFAULT_MAX_UNCOMPRESSED_BYTES,
      `插件包文件合计超过上限 ${DEFAULT_MAX_UNCOMPRESSED_BYTES} 字节`,
    );
    integrity[path] = await sha256Hex(content);
    encodedFiles[path] = base64Encode(content);
  }

  const payload = JSON.stringify({
    formatVersion: PACKAGE_FORMAT_VERSION,
    manifest: validated,
    integrity,
    files: encodedFiles,
  });
  const utf8 = new TextEncoder().encode(payload);
  const compressed = deflate(utf8);
  const bytes = new Uint8Array(PACKAGE_MAGIC.byteLength + compressed.byteLength);
  bytes.set(PACKAGE_MAGIC, 0);
  bytes.set(compressed, PACKAGE_MAGIC.byteLength);
  const sha256 = await sha256Hex(bytes);

  return {
    bytes,
    sha256,
    integrity,
    manifest: validated,
    fileCount: paths.length,
    totalBytes,
  };
}

export async function unpackPluginPackage(
  bytes: Uint8Array,
  options: UnpackPluginOptions = {},
): Promise<UnpackedPluginPackage> {
  const maxCompressedBytes =
    options.maxCompressedBytes ?? DEFAULT_MAX_COMPRESSED_BYTES;
  const maxUncompressedBytes =
    options.maxUncompressedBytes ?? DEFAULT_MAX_UNCOMPRESSED_BYTES;
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;

  check(bytes instanceof Uint8Array, "插件包数据必须是 Uint8Array");
  check(
    bytes.byteLength <= maxCompressedBytes,
    `插件包大小超过上限 ${maxCompressedBytes} 字节`,
  );
  check(bytes.byteLength > PACKAGE_MAGIC.byteLength, "插件包魔数无效或内容为空");
  for (let i = 0; i < PACKAGE_MAGIC.byteLength; i++) {
    check(bytes[i] === PACKAGE_MAGIC[i], "插件包魔数不匹配");
  }

  const sha256 = await sha256Hex(bytes);
  const compressed = bytes.subarray(PACKAGE_MAGIC.byteLength);
  const uncompressed = inflateBounded(compressed, maxUncompressedBytes);

  let jsonText: string;
  try {
    jsonText = new TextDecoder("utf-8", { fatal: true }).decode(uncompressed);
  } catch {
    throw new Error("插件包载荷不是有效的 UTF-8 文本");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("插件包载荷不是有效的 JSON");
  }

  check(isPlainObject(parsed), "插件包载荷应为对象");
  check(!hasPrototypeKey(parsed), "插件包载荷包含禁止的原型键");
  const keys = Object.keys(parsed);
  check(
    keys.length === payloadKeys.size && keys.every((k) => payloadKeys.has(k)),
    "插件包载荷字段集合无效",
  );
  check(
    parsed.formatVersion === PACKAGE_FORMAT_VERSION,
    "不支持的插件包格式版本",
  );

  const manifest = parseAnyPluginManifest(parsed.manifest);
  check(
    isPlainObject(parsed.integrity) && !hasPrototypeKey(parsed.integrity),
    "插件包 integrity 字段无效",
  );
  check(
    isPlainObject(parsed.files) && !hasPrototypeKey(parsed.files),
    "插件包 files 字段无效",
  );

  const integrityMap = parsed.integrity;
  const fileMap = parsed.files;
  const filePaths = Object.keys(fileMap);
  const integrityPaths = Object.keys(integrityMap);
  check(
    filePaths.length <= maxFiles && integrityPaths.length <= maxFiles,
    `插件包文件数量超过上限 ${maxFiles}`,
  );
  check(
    filePaths.length === integrityPaths.length,
    "插件包文件列表与完整性清单数量不一致",
  );

  filePaths.sort(comparePaths);
  const files: Record<string, Uint8Array> = {};
  const integrity: Record<string, string> = {};
  let totalBytes = 0;

  for (const path of filePaths) {
    checkSafeKey(path, "插件包");
    check(path !== "plugin.json", "插件包不得包含保留文件名 plugin.json");
    check(
      Object.hasOwn(integrityMap, path),
      "插件包缺少文件完整性记录 " + path,
    );
    const expectedHash = integrityMap[path];
    check(
      typeof expectedHash === "string" && sha256HexPattern.test(expectedHash),
      "插件包完整性哈希格式无效 " + path,
    );
    const encoded = fileMap[path];
    check(typeof encoded === "string", "插件包文件内容格式无效 " + path);
    const decoded = base64Decode(encoded);
    totalBytes += decoded.byteLength;
    check(
      totalBytes <= maxUncompressedBytes,
      `插件包解码文件合计超过上限 ${maxUncompressedBytes} 字节`,
    );
    const actualHash = await sha256Hex(decoded);
    check(actualHash === expectedHash, "插件包文件完整性校验失败 " + path);
    files[path] = decoded;
    integrity[path] = expectedHash;
  }

  verifyDeclaredEntries(manifest, files);

  return {
    manifest,
    files,
    integrity,
    sha256,
    fileCount: filePaths.length,
    totalBytes,
  };
}

export function formatSha256Sums(
  entries: readonly { name: string; sha256: string }[],
): string {
  return entries
    .map(({ name, sha256 }) => {
      check(sha256HexPattern.test(sha256), "SHA-256 哈希格式无效");
      check(
        typeof name === "string" && name.length > 0 && !/[\r\n\0]/.test(name),
        "校验清单文件名无效",
      );
      return `${sha256}  ${name}\n`;
    })
    .join("");
}

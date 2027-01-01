import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import type { Connect } from "vite";
import { localRequest } from "../mcp/endpoint";
import { catalogPath } from "../src/host/registry/catalog";
import { catalogUpdates } from "./catalogUpdates";
import { UpdateError } from "./releaseAssets";
import {
  downloadCatalogPackage,
  InvalidPackage,
  type CatalogSource,
} from "./catalogDownload";
import {
  DEFAULT_MAX_COMPRESSED_BYTES,
  DEFAULT_MAX_FILES,
  DEFAULT_MAX_UNCOMPRESSED_BYTES,
  base64Decode,
  base64Encode,
  hasPrototypeKey,
  isSafeRelPath,
  packPluginPackage,
  parseAnyPluginManifest,
  sha256Hex,
  unpackPluginPackage,
} from "../sdk/v3";

const MAX_JSON_BODY = 96 * 1024 * 1024;
const MAX_STAGED_BYTES = 64 * 1024 * 1024;
const ALLOWED_FETCH_DESTS = new Set(["script", "empty", "style", "image", "font"]);
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname === "[::1]"
  );
}

function mimeFor(relPath: string): string {
  const lower = relPath.toLowerCase();
  if (lower.endsWith(".js") || lower.endsWith(".mjs"))
    return "text/javascript; charset=utf-8";
  if (lower.endsWith(".css")) return "text/css; charset=utf-8";
  if (lower.endsWith(".json")) return "application/json; charset=utf-8";
  if (lower.endsWith(".wasm")) return "application/wasm";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".woff2")) return "font/woff2";
  if (lower.endsWith(".html")) return "text/html; charset=utf-8";
  return "application/octet-stream";
}

async function readRequestJson(
  req: Connect.IncomingMessage,
  maxBytes: number,
): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > maxBytes) throw new Error("请求体过大");
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return JSON.parse(text);
}

function collectLocalDir(
  root: string,
  current: string,
  files: Record<string, Uint8Array>,
  stamp: string[],
  state: { count: number; totalBytes: number },
) {
  for (const entry of readdirSync(current)) {
    if (entry.startsWith(".") || entry === "node_modules") continue;
    const full = join(current, entry);
    const stat = lstatSync(full);
    if (stat.isSymbolicLink()) {
      throw new Error("插件目录不得包含符号链接 " + entry);
    }
    const rel = relative(root, full).replaceAll("\\", "/");
    if (!isSafeRelPath(rel)) {
      throw new Error("插件目录包含非法路径 " + rel);
    }
    if (stat.isDirectory()) {
      collectLocalDir(root, full, files, stamp, state);
    } else if (stat.isFile()) {
      state.count++;
      if (state.count > DEFAULT_MAX_FILES) {
        throw new Error("插件目录文件数超过上限");
      }
      state.totalBytes += stat.size;
      if (state.totalBytes > DEFAULT_MAX_COMPRESSED_BYTES) {
        throw new Error("插件目录总大小超过 32 MiB 上限");
      }
      stamp.push(`${rel}:${stat.size}:${Math.floor(stat.mtimeMs)}`);
      files[rel] = new Uint8Array(readFileSync(full));
    }
  }
}

async function readBoundedFetch(response: Response): Promise<Uint8Array> {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > DEFAULT_MAX_COMPRESSED_BYTES) {
    await response.body?.cancel();
    throw new Error("远端插件包超过 32 MiB 上限");
  }
  if (!response.body) {
    throw new Error("远端未返回响应内容");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > DEFAULT_MAX_COMPRESSED_BYTES) {
      await reader.cancel();
      throw new Error("远端插件包超过 32 MiB 上限");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function pluginServer(
  fetcher = fetch,
  vite = false,
  source?: CatalogSource,
  active = new Set<string>(),
) {
  let generation = 0;
  const serveCatalog = catalogHandler(source, fetcher);
  const staged = new Map<
    string,
    { sha256: string; totalBytes: number; files: Map<string, Uint8Array> }
  >();
  const totalStagedBytes = () => {
    let sum = 0;
    for (const item of staged.values()) sum += item.totalBytes;
    return sum;
  };

  const handle: Connect.NextHandleFunction = async (req, res, next) => {
    const reqUrl = (req.url || "").split("?")[0];
    if (!reqUrl.startsWith("/__matchstamp/plugins/")) return next();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const json = (code: number, payload: unknown) => {
      res.statusCode = code;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(payload));
    };

    const isReadBundle =
      req.method === "GET" && reqUrl.startsWith("/__matchstamp/plugins/bundle/");
    if (!localRequest(req, vite, !isReadBundle)) {
      return json(403, { ok: false, error: "仅允许本机同源请求" });
    }
    if (isReadBundle) {
      const dest = req.headers["sec-fetch-dest"];
      if (typeof dest === "string" && !ALLOWED_FETCH_DESTS.has(dest)) {
        return json(403, { ok: false, error: "不支持的请求目标类型" });
      }
    }

    if (isCatalogRequest(reqUrl)) return serveCatalog(req, res);

    if (reqUrl === "/__matchstamp/plugins/dev-sync") {
      if (req.method !== "POST") return json(405, { ok: false, error: "仅支持 POST" });
      try {
        const body = (await readRequestJson(req, 16 * 1024)) as { dir?: unknown };
        if (typeof body?.dir !== "string" || !body.dir.trim()) {
          return json(400, { ok: false, error: "请提供插件目录路径" });
        }
        const dir = resolve(body.dir.trim());
        if (!existsSync(dir) || !lstatSync(dir).isDirectory()) {
          return json(404, { ok: false, error: "找不到指定的插件目录" });
        }
        const files: Record<string, Uint8Array> = {};
        const stamp: string[] = [];
        collectLocalDir(dir, dir, files, stamp, { count: 0, totalBytes: 0 });
        const manifestBytes = files["plugin.json"];
        if (!manifestBytes) {
          return json(400, { ok: false, error: "目录缺少 plugin.json" });
        }
        delete files["plugin.json"];
        const manifest = parseAnyPluginManifest(
          JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(manifestBytes)),
        );
        const packed = await packPluginPackage(manifest, files);
        const mtimeHash = await sha256Hex(
          new TextEncoder().encode(stamp.sort().join("|")),
        );
        return json(200, {
          ok: true,
          id: manifest.id,
          version: manifest.apiVersion === 3 ? manifest.version : `0.0.0-v${manifest.apiVersion}`,
          sha256: packed.sha256,
          mtimeHash,
          fileCount: packed.fileCount,
          totalBytes: packed.totalBytes,
          packageBase64: base64Encode(packed.bytes),
        });
      } catch (error) {
        return json(400, {
          ok: false,
          error: error instanceof Error ? error.message : "目录同步失败",
        });
      }
    }

    if (reqUrl === "/__matchstamp/plugins/fetch") {
      if (req.method !== "POST") return json(405, { ok: false, error: "仅支持 POST" });
      try {
        const body = (await readRequestJson(req, 16 * 1024)) as { url?: unknown };
        if (typeof body?.url !== "string" || !body.url.trim()) {
          return json(400, { ok: false, error: "请提供插件包 URL" });
        }
        const target = new URL(body.url.trim());
        if (target.username || target.password) {
          return json(400, { ok: false, error: "URL 不得包含账号或密码" });
        }
        const allowed =
          target.protocol === "https:" ||
          (target.protocol === "http:" && isLoopbackHost(target.hostname));
        if (!allowed) {
          return json(400, { ok: false, error: "仅允许 HTTPS 或本机回环地址" });
        }
        const controller = new AbortController();
        res.once("close", () => controller.abort());
        const response = await fetcher(target.href, {
          method: "GET",
          headers: { Accept: "application/octet-stream" },
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
        });
        if (!response.ok) {
          await response.body?.cancel();
          return json(
            [400, 401, 403, 404, 429].includes(response.status)
              ? response.status
              : 502,
            { ok: false, error: `远端返回状态 ${response.status}` },
          );
        }
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType.includes("text/html")) {
          await response.body?.cancel();
          return json(422, { ok: false, error: "远端返回了 HTML 页面，不是插件包" });
        }
        const bytes = await readBoundedFetch(response);
        const unpacked = await unpackPluginPackage(bytes);
        return json(200, {
          ok: true,
          sha256: unpacked.sha256,
          packageBase64: base64Encode(bytes),
        });
      } catch (error) {
        return json(400, {
          ok: false,
          error: error instanceof Error ? error.message : "下载插件包失败",
        });
      }
    }

    if (reqUrl.startsWith("/__matchstamp/plugins/bundle/")) {
      const rest = reqUrl.slice("/__matchstamp/plugins/bundle/".length);
      const slash = rest.indexOf("/");
      const rawId = slash === -1 ? rest : rest.slice(0, slash);
      const rawFile = slash === -1 ? "" : rest.slice(slash + 1);
      let id: string;
      try {
        id = decodeURIComponent(rawId);
      } catch {
        return json(400, { ok: false, error: "插件 ID 无效" });
      }
      if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)) {
        return json(400, { ok: false, error: "插件 ID 格式无效" });
      }

      if (req.method === "DELETE" && slash === -1) {
        staged.delete(id);
        active.delete(id);
        return json(200, { ok: true });
      }

      if (req.method === "PUT" && slash === -1) {
        const requestGeneration = generation;
        try {
          const body = (await readRequestJson(req, MAX_JSON_BODY)) as {
            sha256?: unknown;
            files?: Record<string, unknown>;
          };
          if (requestGeneration !== generation) return json(409, { ok: false });
          if (
            typeof body?.sha256 !== "string" ||
            !SHA256_PATTERN.test(body.sha256) ||
            !body.files ||
            typeof body.files !== "object" ||
            Array.isArray(body.files) ||
            hasPrototypeKey(body.files)
          ) {
            return json(400, { ok: false, error: "插件暂存数据无效" });
          }
          const entries = Object.entries(body.files);
          if (entries.length > DEFAULT_MAX_FILES) {
            return json(413, { ok: false, error: "插件文件数量超出暂存上限" });
          }
          const files = new Map<string, Uint8Array>();
          let size = 0;
          for (const [path, b64] of entries) {
            if (!isSafeRelPath(path) || path === "plugin.json" || typeof b64 !== "string") {
              return json(400, { ok: false, error: "插件暂存文件无效" });
            }
            const decoded = base64Decode(b64);
            size += decoded.byteLength;
            if (size > DEFAULT_MAX_UNCOMPRESSED_BYTES || size > MAX_STAGED_BYTES) {
              return json(413, { ok: false, error: "插件体积超出暂存上限" });
            }
            files.set(path, decoded);
          }
          const existingSize = staged.get(id)?.totalBytes ?? 0;
          if (totalStagedBytes() - existingSize + size > MAX_STAGED_BYTES) {
            return json(413, { ok: false, error: "暂存插件总体积超出上限" });
          }
          staged.set(id, { sha256: body.sha256, totalBytes: size, files });
          active.add(id);
          return json(200, { ok: true });
        } catch (error) {
          return json(400, {
            ok: false,
            error: error instanceof Error ? error.message : "暂存失败",
          });
        }
      }

      if (req.method === "GET" && rawFile) {
        const versionSlash = rawFile.indexOf("/");
        if (versionSlash === -1) {
          return json(400, { ok: false, error: "缺少插件版本摘要" });
        }
        const reqSha = rawFile.slice(0, versionSlash);
        const rawRel = rawFile.slice(versionSlash + 1);
        if (!SHA256_PATTERN.test(reqSha) || !rawRel) {
          return json(400, { ok: false, error: "插件版本摘要无效" });
        }
        let relPath: string;
        try {
          relPath = rawRel
            .split("/")
            .map((part) => decodeURIComponent(part))
            .join("/");
        } catch {
          return json(400, { ok: false, error: "文件路径无效" });
        }
        if (!isSafeRelPath(relPath)) {
          return json(400, { ok: false, error: "文件路径不安全" });
        }
        const bundle = staged.get(id);
        if (!bundle || bundle.sha256 !== reqSha) {
          return json(404, { ok: false, error: "找不到对应版本的插件资源" });
        }
        const entry = bundle.files.get(relPath);
        if (!entry) return json(404, { ok: false, error: "找不到插件资源" });
        res.statusCode = 200;
        res.setHeader("Content-Type", mimeFor(relPath));
        res.end(Buffer.from(entry));
        return;
      }
      return json(405, { ok: false, error: "不支持的请求方式" });
    }

    return next();
  };
  return Object.assign(handle, {
    releaseBundles() {
      generation++;
      staged.clear();
      active.clear();
    },
  });
}

export function isCatalogRequest(path: string) {
  return [
    catalogPath,
    catalogPath + "/check",
    catalogPath + "/update",
  ].includes(path);
}

export function catalogHandler(source?: CatalogSource, fetcher = fetch) {
  const updates =
    source && !source.directory ? catalogUpdates(fetcher) : undefined;
  return async (
    req: Connect.IncomingMessage,
    res: import("node:http").ServerResponse,
  ) => {
    const reqUrl = req.url ?? "";
    const json = (code: number, payload: unknown) => {
      res.writeHead(code, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(payload));
    };
    if (!isCatalogRequest(reqUrl)) return json(404, { ok: false });
    const check = reqUrl === catalogPath + "/check";
    const download = reqUrl === catalogPath + "/update";
    if (!source || (!check && download !== Boolean(updates)))
      return json(404, { ok: false });
    if (req.method !== "POST") return json(405, { ok: false });
    let id: unknown;
    let digest = "";
    try {
      const body = await readRequestJson(req, 1024);
      if (
        !body ||
        typeof body !== "object" ||
        Object.keys(body).length !== (download ? 2 : 1) ||
        !("id" in body) ||
        typeof body.id !== "string"
      )
        throw new Error();
      id = body.id;
      if (download) {
        if (
          !("sha256" in body) ||
          typeof body.sha256 !== "string" ||
          !SHA256_PATTERN.test(body.sha256)
        )
          throw new Error();
        digest = body.sha256;
      }
    } catch {
      return json(400, { ok: false });
    }
    const entry = source.entries.find((item) => item.id === id);
    if (!entry) return json(404, { ok: false });
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    try {
      if (check) {
        const latest = updates
          ? await updates.check(entry, controller.signal)
          : entry;
        return json(200, { entry: latest, published: !!updates });
      }
      const bytes =
        download && updates
          ? await updates.download(entry.id, digest, controller.signal)
          : await downloadCatalogPackage(
              entry,
              fetcher,
              source.directory,
              controller.signal,
            );
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Length", bytes.byteLength);
      res.end(bytes);
    } catch (error) {
      if (error instanceof UpdateError)
        return json(422, { ok: false, error: error.message });
      return json(error instanceof InvalidPackage ? 422 : 502, { ok: false });
    }
    return;
  };
}

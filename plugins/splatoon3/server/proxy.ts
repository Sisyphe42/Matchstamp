import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { splashRequest } from "../import/splashcatRequest";
import { isPublicStatPath, uploadKind } from "../import/statPath";
import { isLoopback, isSendouPath } from "../network";
import { scheduleSite, schedulePath } from "../rotations/transport";
import { createScheduleRelay } from "./scheduleRelay";
import { isScheduleSource } from "./scheduleSources";
import type { Connect } from "vite";

// Read only for loopback requests. Never pass server credentials to Vite define.
export function localStatSettings() {
  try {
    return statSettings(
      readFileSync(".env", "utf8"),
      process.env.STAT_INK_USERNAME,
    );
  } catch {
    return statSettings("");
  }
}

// A local, read-only bridge. Never accept a URL, forward cookies or follow redirects.
export function destination(site: string, path: string, auth: string) {
  if (site === "stat.ink" && !auth && isPublicStatPath(path))
    return ["https:", "", site].join("/") + path;
  if (
    site === "splatoon3.ink" &&
    !auth &&
    /^\/data\/(?:schedules|festivals|coop|xrank\/xrank\.(?:tentatek|takoroka))\.json$/.test(
      path,
    )
  )
    return ["https:", "", site].join("/") + path;
  if (!/^Bearer [!-~]{1,2048}$/.test(auth)) return;
  if (
    (site === "stat.ink" && uploadKind(path)) ||
    (site === "sendou.ink" && isSendouPath(path))
  )
    return ["https:", "", site].join("/") + path;
}

async function readJson(response: Response) {
  if (
    !response.body ||
    !response.headers.get("content-type")?.includes("application/json")
  )
    throw Error();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 32 * 1024 * 1024) {
      await reader.cancel();
      throw Error();
    }
    chunks.push(value);
  }
  const body = Buffer.concat(chunks);
  JSON.parse(body.toString());
  return body;
}

export function statSettings(source: string, defaultUsername = "") {
  const env = parseEnv(source);
  const key = env["stat-ink-api-key"] || env.STAT_INK_API_KEY || "";
  const user =
    env["stat-ink-username"] || env.STAT_INK_USERNAME || defaultUsername;
  return {
    key: /^[!-~]{1,2048}$/.test(key) ? key : "",
    username:
      /^@?\w{1,64}$/.test(user) && user.replace(/^@/, "") !== key
        ? user.replace(/^@/, "")
        : "",
  };
}

export function communityServer(
  fetcher = fetch,
  settings = () => statSettings(""),
): Connect.NextHandleFunction {
  const publicCache = new Map<string, { until: number; body: Buffer }>();
  const schedules = createScheduleRelay(fetcher);
  let readingSplash = false;
  let nextSplash = 0;
  let readingStat = false;
  let nextStat = 0;
  return async (req, res, next) => {
    const reqUrl = (req.url || "").split("?")[0];
    if (reqUrl.startsWith("/__matchstamp/splat-assets/")) {
      const rel = reqUrl.slice("/__matchstamp/splat-assets/".length);
      const { host } = req.headers;
      if (
        req.method !== "GET" ||
        !host ||
        !isLoopback(host) ||
        !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
          req.socket.remoteAddress ?? "",
        )
      ) {
        res.statusCode = 403;
        return res.end();
      }
      const isIndex = rel === "index.json";
      const isPng =
        /^(gear|npl|badge|brand|weapon|subspe|skill|medal)\/[A-Za-z0-9_.-]+\.png$/.test(
          rel,
        );
      if ((!isIndex && !isPng) || rel.includes("..")) {
        res.statusCode = 400;
        return res.end();
      }
      const root = resolve("splat-assets");
      const full = resolve(root, rel);
      if (!full.startsWith(root) || !existsSync(full)) {
        res.statusCode = 404;
        return res.end();
      }
      res.setHeader(
        "Content-Type",
        isIndex ? "application/json; charset=utf-8" : "image/png",
      );
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.end(readFileSync(full));
    }
    const config = req.url === "/__matchstamp/stat-config";
    if (!config && req.url !== "/__matchstamp/read") return next();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    const fail = (code: number) => {
      res.statusCode = code;
      res.end("null");
    };
    const { host, origin, authorization = "" } = req.headers;
    if (
      req.method !== "POST" ||
      !host ||
      !isLoopback(host) ||
      origin !== ["http:", "", host].join("/") ||
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress ?? "",
      )
    )
      return fail(403);
    if (config) {
      const { key, username } = settings();
      return res.end(JSON.stringify({ configured: !!key, username }));
    }
    const site = String(req.headers["x-matchstamp-site"] ?? "");
    const path = String(req.headers["x-matchstamp-path"] ?? "");
    const local = req.headers["x-matchstamp-local-key"];
    let auth = authorization;
    if (local !== undefined) {
      if (
        local !== "stat.ink" ||
        site !== "stat.ink" ||
        !uploadKind(path) ||
        authorization
      )
        return fail(400);
      const { key } = settings();
      if (!key) return fail(409);
      auth = "Bearer " + key;
    }
    const splash = site === "splashcat.ink";
    const payload = splash && !auth ? splashRequest(path) : undefined;
    const url = payload
      ? ["https:", "", site, "graphql"].join("/")
      : destination(site, path, auth);
    if (!url) return fail(400);
    if (site === scheduleSite && path === schedulePath) {
      const source = String(req.headers["x-matchstamp-schedule"] ?? "primary");
      if (!isScheduleSource(source)) return fail(400);
      const reply = await schedules(source);
      if (reply.after && reply.after > Date.now())
        res.setHeader("Retry-After", Math.ceil((reply.after - Date.now()) / 1000));
      res.statusCode = reply.status;
      return res.end(reply.body);
    }
    const cached = publicCache.get(url);
    if (cached && cached.until > Date.now()) return res.end(cached.body);
    const stat = site === "stat.ink";
    if ((stat && readingStat) || (splash && readingSplash)) return fail(429);
    if (splash) readingSplash = true;
    if (stat) readingStat = true;
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(splash ? 60000 : 30000),
    ]);
    try {
      const ready = splash ? nextSplash : stat ? nextStat : 0;
      if (Date.now() < ready)
        await new Promise((resolve) => setTimeout(resolve, ready - Date.now()));
      signal.throwIfAborted();
      const response = await fetcher(url, {
        ...(payload ? { method: "POST", body: payload } : {}),
        headers: {
          ...(payload ? { "Content-Type": "application/json" } : {}),
          Accept: "application/json",
          "User-Agent": "Matchstamp/0.5 (user-initiated read)",
          ...(auth ? { Authorization: auth } : {}),
        },
        redirect: "error",
        signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        return fail(
          [400, 401, 403, 404, 429].includes(response.status)
            ? response.status
            : 502,
        );
      }
      const body = await readJson(response);
      if (site === "splatoon3.ink")
        publicCache.set(url, { until: Date.now() + 3600000, body });
      if (local) {
        const ids: unknown = JSON.parse(body.toString());
        if (
          !Array.isArray(ids) ||
          ids.some(
            (id) =>
              typeof id !== "string" ||
              !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
              id === auth.slice(7),
          )
        )
          return fail(502);
        return res.end(JSON.stringify(ids));
      }
      res.end(body);
    } catch {
      if (!res.destroyed) fail(signal.aborted ? 504 : 502);
    } finally {
      if (splash) {
        readingSplash = false;
        nextSplash = Date.now() + 2000;
      }
      if (stat) {
        readingStat = false;
        nextStat = Date.now() + 2000;
      }
    }
  };
}

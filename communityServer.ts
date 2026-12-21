import { isLoopback } from "./src/communityHost";
import type { Connect } from "vite";

// A local, read-only bridge. Never accept a URL, forward cookies or follow redirects.
export function destination(site: string, path: string, auth: string) {
  if (
    site === "stat.ink" &&
    !auth &&
    /^\/@\w{1,64}\/spl3\/index\.json\?page=[1-9]\d{0,4}$/.test(path)
  )
    return "https://stat.ink" + path;
  if (!/^Bearer [!-~]{1,2048}$/.test(auth)) return;
  if (site === "stat.ink" && path === "/api/v3/s3s/uuid-list")
    return "https://stat.ink" + path;
  if (
    site === "sendou.ink" &&
    /^\/api\/(?:user\/[1-9]\d{0,15}(?:\/active-match)?|(?:sendouq\/match|tournament-match)\/[1-9]\d{0,15})$/.test(
      path,
    )
  )
    return "https://sendou.ink" + path;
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

export function communityServer(fetcher = fetch): Connect.NextHandleFunction {
  let readingStat = false;
  let nextStat = 0;
  return async (req, res, next) => {
    if (req.url !== "/__matchreel/read") return next();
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
      origin !== "http://" + host ||
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress ?? "",
      )
    )
      return fail(403);
    const site = String(req.headers["x-matchreel-site"] ?? "");
    const url = destination(
      site,
      String(req.headers["x-matchreel-path"] ?? ""),
      authorization,
    );
    if (!url) return fail(400);
    const stat = site === "stat.ink";
    if (stat && readingStat) return fail(429);
    if (stat) readingStat = true;
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(30000),
    ]);
    try {
      if (stat && Date.now() < nextStat)
        await new Promise((resolve) =>
          setTimeout(resolve, nextStat - Date.now()),
        );
      signal.throwIfAborted();
      const response = await fetcher(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "MatchReel/0.5 (user-initiated read)",
          ...(authorization ? { Authorization: authorization } : {}),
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
      res.end(await readJson(response));
    } catch {
      if (!res.destroyed) fail(signal.aborted ? 504 : 502);
    } finally {
      if (stat) {
        readingStat = false;
        nextStat = Date.now() + 2000;
      }
    }
  };
}

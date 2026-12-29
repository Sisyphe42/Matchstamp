import { createServer, type IncomingMessage } from "node:http";
import { WebSocketServer } from "ws";
import { runtimePath } from "../src/runtime/protocol";
import { communityServer, localStatSettings } from "../communityServer";
import { pair, type Sessions } from "./bridge";

export const host = "127.0.0.1";
export const originFor = (port: number) =>
  ["http:", "", host + ":" + port].join("/");

function allowed(req: IncomingMessage, upgrade = false) {
  const port = req.socket.localPort;
  if (!port || req.headers.host !== host + ":" + port) return false;
  const { origin } = req.headers;
  if (origin !== undefined ? origin !== originFor(port) : upgrade) return false;
  return (
    !req.headers["sec-fetch-site"] ||
    ["same-origin", "none"].includes(req.headers["sec-fetch-site"])
  );
}

export function createRuntimeServer(html: Buffer) {
  const community = communityServer(fetch, localStatSettings);
  const sessions: Sessions = new Map();
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 6 * 1024 * 1024,
    perMessageDeflate: false,
  });
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    const end = (code: number) => {
      res.writeHead(code);
      res.end();
    };
    if (!allowed(req)) return end(403);
    if (req.url === "/mcp") {
      const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(
        req.headers.authorization ?? "",
      )?.[1];
      const handle = token && sessions.get(token);
      if (!handle) {
        res.setHeader("WWW-Authenticate", 'Bearer realm="Matchstamp"');
        return end(401);
      }
      try {
        await handle(req, res);
      } catch {
        if (!res.headersSent) end(500);
        else res.destroy();
      }
      return;
    }
    if (req.url !== "/" && req.url !== "/index.html") {
      try {
        await community(req, res, () => end(404));
      } catch {
        end(500);
      }
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") return end(405);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    res.end(html);
  });
  server.on("upgrade", (req, socket, head) => {
    if (
      req.url !== runtimePath ||
      !allowed(req, true) ||
      sockets.clients.size >= 16
    ) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => pair(ws, sessions));
  });
  function stop() {
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    server.closeAllConnections();
    server.close();
  }
  return { server, stop };
}

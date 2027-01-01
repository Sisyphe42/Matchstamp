import type { IncomingMessage, Server } from "node:http";
import type { Connect } from "vite";
import { WebSocketServer } from "ws";
import { aiPath } from "../src/ai/protocol";
import { isLoopback } from "../src/communityHost";
import { host, mcpPath, runtimePath } from "../src/runtime/address";
import { pair, type Sessions } from "./bridge";
import { createAi } from "./ai";

export function localRequest(
  req: IncomingMessage,
  vite = false,
  requireOrigin = false,
) {
  const { localPort, remoteAddress } = req.socket;
  const authority = req.headers.host;
  if (
    !localPort ||
    !authority ||
    !isLoopback(authority) ||
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remoteAddress ?? "")
  )
    return false;
  const hostname = authority.replace(/:\d+$/, "");
  if (!vite && hostname !== host) return false;
  if (authority !== hostname + (localPort === 80 ? "" : ":" + localPort))
    return false;
  const { origin } = req.headers;
  const expected = ["http:", "", authority].join("/");
  if (origin !== undefined ? origin !== expected : requireOrigin) return false;
  const site = req.headers["sec-fetch-site"];
  if (
    !requireOrigin &&
    req.method === "GET" &&
    req.url === "/" &&
    req.headers["sec-fetch-mode"] === "navigate" &&
    req.headers["sec-fetch-dest"] === "document"
  )
    return true;
  return !site || site === "same-origin" || site === "none";
}

export function attachRuntime(server: Server, vite = false, authorized?: (req: IncomingMessage) => boolean) {
  const ai = createAi();
  const sessions: Sessions = new Map();
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 6 * 1024 * 1024,
    perMessageDeflate: false,
  });
  server.on("upgrade", (req, socket, head) => {
    if (req.url !== runtimePath) {
      if (!vite || req.url?.startsWith(runtimePath)) socket.destroy();
      return;
    }
    if (!localRequest(req, vite, true) || (authorized && !authorized(req)) || sockets.clients.size >= 16) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => pair(ws, sessions));
  });
  server.once("close", () => {
    ai.close();
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
  });

  const middleware: Connect.NextHandleFunction = async (req, res, next) => {
    const path = req.url?.split("?")[0];
    if (path !== mcpPath && path !== runtimePath && path !== aiPath)
      return next();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const end = (code: number) => {
      res.writeHead(code);
      res.end();
    };
    if (!localRequest(req, vite, path === aiPath)) return end(403);
    if (req.url === aiPath) return ai.handle(req, res);
    if (req.url !== mcpPath || !sessions.size) return end(404);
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
  };
  return {
    middleware,
    disconnect() {
      ai.close();
      for (const socket of sockets.clients) socket.terminate();
    },
  };
}

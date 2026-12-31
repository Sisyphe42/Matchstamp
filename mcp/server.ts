import { createServer } from "node:http";
import { localServices } from "../server/localServices";
import type { CatalogSource } from "../server/catalogDownload";
import { pluginServer } from "../server/pluginServer";
import { attachRuntime, localRequest } from "./endpoint";
export { host, originFor } from "../src/runtime/address";

export function createRuntimeServer(html: Buffer, catalog?: CatalogSource) {
  const active = new Set<string>();
  const services = localServices(catalog ? active : undefined);
  const plugins = pluginServer(fetch, false, catalog, active);
  const server = createServer();
  const { middleware, disconnect } = attachRuntime(server);
  server.on("request", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    const end = (code: number) => {
      res.writeHead(code);
      res.end();
    };
    if (!localRequest(req)) return end(403);
    middleware(req, res, async () => {
      if (req.url !== "/" && req.url !== "/index.html") {
        try {
          await plugins(req, res, () => {
            void services(req, res, () => end(404));
          });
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
  });
  function stop() {
    disconnect();
    server.closeAllConnections();
    server.close();
  }
  return { server, stop };
}

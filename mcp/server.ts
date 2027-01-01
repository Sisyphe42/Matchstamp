import type { BrowserAccess } from "./browser-access";
import { createServer, type Server } from "node:http";
import { once } from "node:events";
import { localServices } from "../server/localServices";
import type { CatalogSource } from "../server/catalogDownload";
import { pluginServer } from "../server/pluginServer";
import { attachRuntime, localRequest } from "./endpoint";
import { updatePath, type UpdateHandler } from "./update-server";
import { host } from "../src/runtime/address";
export { host, originFor } from "../src/runtime/address";

type RuntimeServer = {
  server: Server;
  stop: () => void;
  releaseBundles: () => void;
  suspend: () => void;
  resume: (port: number) => Promise<RuntimeServer>;
};

export function createRuntimeServer(
  html: Buffer,
  catalog?: CatalogSource,
  updates?: UpdateHandler,
  fetcher = fetch,
  access?: BrowserAccess,
) {
  const active = new Set<string>();
  const services = localServices(catalog ? active : undefined);
  const plugins = pluginServer(fetcher, false, catalog, active);
  return createListener(html, updates, services, plugins, access);
}

function createListener(
  html: Buffer,
  updates: UpdateHandler | undefined,
  services: ReturnType<typeof localServices>,
  plugins: ReturnType<typeof pluginServer>,
  access?: BrowserAccess,
): RuntimeServer {
  const server = createServer();
  const { middleware, disconnect } = attachRuntime(
    server,
    false,
    access && ((req) => access.authorized(req)),
  );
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
    if (access?.handle(req, res)) return;
    if (updates && req.url?.startsWith(updatePath)) {
      void updates(req, res);
      return;
    }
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
  function suspend() {
    access?.stop();
    disconnect();
    server.close();
  }
  function stop() {
    suspend();
    server.closeAllConnections();
  }
  async function resume(port: number) {
    const next = createListener(html, updates, services, plugins, access);
    next.server.listen(port, host);
    await once(next.server, "listening");
    await access?.restore();
    return next;
  }
  return { server, stop, suspend, resume, releaseBundles: plugins.releaseBundles };
}

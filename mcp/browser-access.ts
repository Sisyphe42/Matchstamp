import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  browserAccessPath,
  browserModes,
  type BrowserPreferences,
  type BrowserStatus,
} from "../src/browserProtocol";
import { host, mcpPath, originFor } from "../src/runtime/address";
import type { CatalogSource } from "../server/catalogDownload";
import { catalogHandler, isCatalogRequest } from "../server/pluginServer";
import { localRequest } from "./endpoint";

const preferences = z.strictObject({
  mode: z.enum(browserModes),
  port: z.int().min(1).max(65535),
});
const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("read") }),
  z.strictObject({ action: z.literal("rotate") }),
  preferences.extend({ action: z.literal("apply") }),
]);
const secret = () => randomBytes(32).toString("base64url");
const authority = (ip: string, port: number) =>
  ip + (port === 80 ? "" : ":" + port);
const origin = (address: string) => ["http:", "", address].join("/");

export function privateAddress(ip: string) {
  if (!isIPv4(ip)) return false;
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254)
  );
}

function lanAddresses() {
  return [
    ...new Set(
      Object.values(networkInterfaces()).flatMap((items) =>
        (items ?? [])
          .filter((i) => !i.internal && privateAddress(i.address))
          .map((i) => i.address),
      ),
    ),
  ];
}

function cookie(req: IncomingMessage, value: string) {
  return (
    req.headers.cookie?.split(";").some((c) => c.trim() === value) === true
  );
}

function close(server: Server) {
  server.close();
  server.closeAllConnections();
}

function redirect(res: ServerResponse, value: string) {
  res.writeHead(303, {
    Location: "/",
    "Set-Cookie": value + "; Path=/; HttpOnly; SameSite=Strict",
  });
  res.end();
}

export class BrowserAccess {
  private readonly windowKey = secret();
  private readonly windowCookie: string;
  private key = secret();
  private readonly listeners = new Map<string, Server>();
  private readonly sessions = new Map<string, string>();
  private readonly pending = new Set<ServerResponse>();
  private readonly catalog: ReturnType<typeof catalogHandler>;
  private readonly path: string;
  private config: BrowserPreferences;
  private busy = false;
  private failed = false;
  private generation = 0;

  constructor(
    private readonly runtimePort: number,
    private readonly directory: string,
    private readonly html: Buffer,
    source: CatalogSource,
    private readonly addresses = lanAddresses,
  ) {
    this.windowCookie = "ms-window-" + runtimePort + "=" + secret();
    this.config = { mode: "off", port: runtimePort };
    this.path = join(directory, "browser-access.json");
    this.catalog = catalogHandler(source);
  }

  windowURL() {
    return originFor(this.runtimePort) + "/?window=" + this.windowKey;
  }
  authorized(req: IncomingMessage) {
    return (
      req.socket.localAddress === host &&
      req.socket.localPort === this.runtimePort &&
      localRequest(req) &&
      cookie(req, this.windowCookie)
    );
  }

  async restore() {
    this.busy = true;
    try {
      const saved = await readFile(this.path, "utf8");
      const next = preferences.parse(JSON.parse(saved));
      this.config = { mode: "off", port: next.port };
      await this.configure(next, false);
    } catch (error) {
      this.failed = (error as NodeJS.ErrnoException).code !== "ENOENT";
    } finally {
      this.busy = false;
    }
  }

  stop() {
    this.generation++;
    this.revoke();
    for (const server of this.listeners.values()) close(server);
    this.listeners.clear();
    this.sessions.clear();
  }

  private revoke() {
    this.key = secret();
    for (const address of this.sessions.keys())
      this.sessions.set(
        address,
        "ms-browser-" + this.config.port + "=" + secret(),
      );
    for (const response of this.pending) response.destroy();
    this.pending.clear();
  }

  private status(): BrowserStatus {
    return {
      ...this.config,
      failed: this.failed,
      links: [...this.sessions.keys()].map(
        (address) => origin(address) + "/?k=" + this.key,
      ),
    };
  }

  private async configure(next: BrowserPreferences, persist: boolean) {
    const generation = this.generation;
    const added = new Map<string, Server>();
    const ips =
      next.mode === "off"
        ? []
        : [host, ...(next.mode === "lan" ? this.addresses() : [])];
    const selected = new Set(ips.map((ip) => authority(ip, next.port)));
    try {
      for (const ip of ips) {
        const address = authority(ip, next.port);
        if (
          address === authority(host, this.runtimePort) ||
          this.listeners.has(address)
        )
          continue;
        const server = createServer((req, res) => this.browser(req, res));
        added.set(address, server);
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(next.port, ip, () => {
            server.off("error", reject);
            resolve();
          });
        });
        server.on("error", () => {
          if (this.listeners.get(address) === server) {
            this.failed = true;
            this.stop();
            this.config.mode = "off";
          }
        });
      }
      if (persist) {
        await mkdir(this.directory, { recursive: true, mode: 0o700 });
        const tmp = this.path + "." + secret();
        try {
          await writeFile(tmp, JSON.stringify(next), {
            flag: "wx",
            mode: 0o600,
          });
          await rename(tmp, this.path);
        } finally {
          await unlink(tmp).catch(() => {});
        }
      }
      if (this.generation !== generation) throw new Error("Closed");
    } catch (error) {
      for (const server of added.values()) close(server);
      throw error;
    }
    for (const [address, server] of this.listeners) {
      if (!selected.has(address)) {
        close(server);
        this.listeners.delete(address);
      }
    }
    for (const [address, server] of added) this.listeners.set(address, server);
    this.config = next;
    this.failed = false;
    this.sessions.clear();
    for (const address of selected) this.sessions.set(address, "");
    this.revoke();
  }

  private async manage(req: IncomingMessage, res: ServerResponse) {
    if (
      req.method !== "POST" ||
      !localRequest(req, false, true) ||
      req.headers["content-type"] !== "application/json" ||
      req.headers["transfer-encoding"] ||
      !(Number(req.headers["content-length"]) <= 256)
    ) {
      res.writeHead(403).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = command.parse(JSON.parse(Buffer.concat(chunks).toString()));
    if (this.busy) {
      res.writeHead(409).end();
      return;
    }
    this.busy = true;
    try {
      if (request.action === "rotate") this.revoke();
      if (request.action === "apply")
        await this.configure({ mode: request.mode, port: request.port }, true);
      res
        .writeHead(200, { "Content-Type": "application/json; charset=utf-8" })
        .end(JSON.stringify(this.status()));
    } catch {
      res.writeHead(503).end();
    } finally {
      this.busy = false;
    }
  }

  handle(req: IncomingMessage, res: ServerResponse) {
    if (req.url === mcpPath) return false;
    if (
      req.url === "/?window=" + this.windowKey &&
      req.method === "GET" &&
      localRequest(req)
    ) {
      redirect(res, this.windowCookie);
      return true;
    }
    if (!this.authorized(req)) {
      this.browser(req, res);
      return true;
    }
    if (req.url !== browserAccessPath) return false;
    void this.manage(req, res).catch(() => res.writeHead(400).end());
    return true;
  }

  private browser(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    const forbidden = () => {
      if (
        req.method === "GET" &&
        (req.url === "/" || req.url?.startsWith("/?k="))
      ) {
        res
          .writeHead(403, { "Content-Type": "text/plain; charset=utf-8" })
          .end(
            "访问已关闭或链接已失效。请在 Matchstamp 桌面窗口的「浏览器访问」中复制新链接。\nAccess is off or this link has expired. Copy a new link from Browser access in Matchstamp.",
          );
      } else res.writeHead(403).end();
    };
    const address = authority(
      req.socket.localAddress ?? "",
      req.socket.localPort ?? 0,
    );
    const token = this.sessions.get(address);
    const remote = req.socket.remoteAddress ?? "";
    const from = req.headers.origin;
    if (
      !token ||
      req.headers.host !== address ||
      (remote !== host && !privateAddress(remote)) ||
      (from !== undefined && from !== origin(address)) ||
      ![undefined, "same-origin", "none"].includes(
        req.headers["sec-fetch-site"] as string | undefined,
      )
    )
      return forbidden();
    if (req.method === "GET" && req.url === "/?k=" + this.key) {
      redirect(res, token);
      return;
    }
    if (!cookie(req, token)) return forbidden();
    if (
      (req.url === "/" || req.url === "/index.html") &&
      ["GET", "HEAD"].includes(req.method ?? "")
    ) {
      res
        .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        .end(this.html);
      return;
    }
    if (
      req.method === "POST" &&
      from === origin(address) &&
      isCatalogRequest(req.url ?? "")
    ) {
      this.pending.add(res);
      res.once("close", () => this.pending.delete(res));
      void this.catalog(req, res).catch(() => res.destroy());
      return;
    }
    res.writeHead(404).end();
  }
}

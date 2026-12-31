import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { localRequest } from "./endpoint";
import type { DesktopTarget } from "../distribution/platform";
import {
  checkRelease,
  downloadRelease,
  UpdateError,
  type DesktopRelease,
} from "./update-release";

export const updatePath = "/__matchstamp/updates/";

export function desktopUpdates(
  target: DesktopTarget,
  install:
    | ((bytes: Buffer, version: string, signal: AbortSignal) => Promise<void>)
    | undefined,
  fetcher = fetch,
  background?: { token: string; stop: () => void },
) {
  let offer:
    { release: DesktopRelease; token: string; expires: number } | undefined;
  let busy = false;
  let transfer:
    | {
        token: string;
        received: number;
        cancel?: () => void;
      }
    | undefined;

  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => {
      if (res.destroyed) return;
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        Connection: "close",
      });
      res.end(JSON.stringify(body));
    };
    const checking = req.url === updatePath + "check";
    const quitting = background && req.url === updatePath + "quit";
    const progress = req.url === updatePath + "progress";
    const cancel = req.url === updatePath + "cancel";
    if (
      !checking &&
      !quitting &&
      !progress &&
      !cancel &&
      req.url !== updatePath + "install"
    )
      return send(404, {});
    if (req.method !== "POST") return send(405, {});
    if (!localRequest(req, false, true)) return send(403, {});
    if (
      req.headers["transfer-encoding"] ||
      (req.headers["content-length"] ?? "0") !== "0"
    )
      return send(400, {});
    const token = req.headers["x-matchstamp-update"];
    if (!checking && !install)
      return send(403, { error: "请使用 Scoop 升级 Matchstamp。" });
    if (progress || cancel) {
      if (!transfer || token !== transfer.token) return send(403, {});
      if (cancel) transfer.cancel?.();
      return send(200, {
        received: transfer.received,
        downloading: !!transfer.cancel,
      });
    }
    if (busy) return send(409, { error: "正在处理其他更新请求，请稍后再试。" });
    if (quitting) {
      if (token !== background.token) return send(403, {});
      res.once("finish", () => setImmediate(background.stop));
      return send(200, { stopped: true });
    }
    if (checking && token !== "check") return send(403, {});

    busy = true;
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    const { signal } = controller;
    try {
      if (checking) {
        offer = undefined;
        const release = await checkRelease(target, signal, fetcher);
        if (!release) return send(200, { version: null });
        if (!install)
          return send(200, { version: release.version, manager: "scoop" });
        offer = {
          release,
          token: randomUUID(),
          expires: Date.now() + 15 * 60_000,
        };
        return send(200, {
          version: release.version,
          bytes: release.archive.bytes,
          token: offer.token,
        });
      }
      if (
        !install ||
        !offer ||
        offer.expires <= Date.now() ||
        token !== offer.token
      )
        return send(409, { error: "更新确认已失效，请重新检查。" });
      const { release } = offer;
      const task = {
        token: offer.token,
        received: 0,
        cancel: () => controller.abort(),
      };
      transfer = task;
      offer = undefined;
      const bytes = await downloadRelease(
        release,
        signal,
        fetcher,
        (received) => {
          task.received = received;
        },
      );
      signal.throwIfAborted();
      transfer.cancel = undefined;
      await install(bytes, release.version, signal);
      send(200, { version: release.version });
    } catch (error) {
      if (transfer?.cancel && signal.aborted)
        return send(200, { cancelled: true });
      send(502, {
        error:
          error instanceof UpdateError
            ? error.message
            : checking
              ? "无法连接 GitHub，请检查网络后重试。"
              : "更新未完成，请重新检查。",
      });
    } finally {
      transfer = undefined;
      busy = false;
    }
  };
}

export type UpdateHandler = ReturnType<typeof desktopUpdates>;

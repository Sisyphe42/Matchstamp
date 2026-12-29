import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { connection, request } from "../src/ai/protocol";
import { isLoopback } from "../src/communityHost";
import { sessionMs } from "../src/runtime/protocol";
import { ModelPreferences } from "./preferences";
import {
  generate,
  ModelError,
  listModels,
  testModel,
  type Provider,
} from "./model";

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  const limit = 7 * 1024 * 1024;
  let size = 0;
  if (Number(req.headers["content-length"]) > limit)
    throw new ModelError("资料过大，请减少画面。", 413);
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    if ((size += chunk.length) > limit)
      throw new ModelError("资料过大，请减少画面。", 413);
    chunks.push(chunk);
  }
  try {
    return request.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch {
    throw new ModelError("复盘资料格式不正确，请检查输入。", 400);
  }
}

type Session = {
  config: Provider;
  revision: string | null;
  expiresAt: number;
  timer: NodeJS.Timeout;
  active?: AbortController;
};

export function createAi() {
  const preferences = new ModelPreferences();
  const sessions = new Map<string, Session>();
  const stopping = new AbortController();
  let busy = 0;
  function revoke(id: string) {
    const entry = sessions.get(id);
    if (entry) {
      sessions.delete(id);
      clearTimeout(entry.timer);
      entry.active?.abort();
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const send = (code: number, data: unknown) => {
      if (res.destroyed) return;
      res.writeHead(code, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(data));
    };
    if (req.method !== "POST") return send(405, {});
    if (req.headers["x-matchstamp-ai"] !== "1" || req.headers.authorization)
      return send(403, {});
    if (
      req.headers["content-type"]?.split(";")[0].trim() !== "application/json"
    )
      return send(415, {});
    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.once("close", cancel);
    try {
      const body = await readBody(req);
      if (body.action === "disconnect") {
        revoke(body.session);
        return send(200, {});
      }
      if (busy >= 4)
        throw new ModelError("正在处理其他复盘，请稍后再试。", 429);
      const timeout = AbortSignal.timeout(
        body.action === "draft" || body.action === "test_model"
          ? 120000
          : 15000,
      );
      const signal = AbortSignal.any([
        controller.signal,
        stopping.signal,
        timeout,
      ]);
      busy++;
      try {
        if (body.action === "get_settings")
          return send(200, (await preferences.snapshot()).view);
        if (body.action === "export_settings")
          return send(200, await preferences.exportFile(body, signal));
        if (body.action === "preview_settings")
          return send(200, await preferences.preview(body));
        if (
          body.action === "save_settings" ||
          body.action === "import_settings" ||
          body.action === "reset_settings"
        ) {
          const data = await preferences.change(body, signal);
          for (const id of sessions.keys()) revoke(id);
          return send(200, data);
        }
        if (body.action === "list_models" || body.action === "test_model") {
          const current = await preferences.snapshot(body.revision);
          if (body.action === "list_models") {
            const key = await preferences.key(current, body.choice);
            const models = await listModels(
              body.choice.base,
              body.choice.kind,
              signal,
              key,
            );
            return send(200, { models });
          }
          const config = await preferences.resolve(
            current,
            signal,
            body.choice,
          );
          return send(200, await testModel(config, signal));
        }
        if (body.action === "connect") {
          if (sessions.size >= 16)
            throw new ModelError("已连接的窗口过多。", 429);
          const current = await preferences.snapshot();
          const config = await preferences.resolve(current, signal);
          const { revision } = current.view;
          if ((await preferences.revision()) !== revision)
            throw new ModelError("模型配置已更改，请重新连接。", 409);
          signal.throwIfAborted();
          const session = randomUUID();
          const expiresAt = Date.now() + sessionMs;
          const { endpoint, model, vision } = config;
          const info = connection.parse({
            mode: config.kind,
            session,
            expiresAt,
            host: endpoint.host,
            model,
            vision,
            local: isLoopback(endpoint.host),
          });
          const timer = setTimeout(() => revoke(session), sessionMs).unref();
          sessions.set(session, { config, expiresAt, timer, revision });
          return send(200, info);
        }
        const revision = await preferences.revision();
        const entry = sessions.get(body.session);
        if (
          !entry ||
          entry.expiresAt <= Date.now() ||
          entry.revision !== revision
        ) {
          revoke(body.session);
          throw new ModelError("连接已结束，请重新连接内置 AI。", 409);
        }
        if (entry.active)
          throw new ModelError("请等待上一条建议生成完毕。", 429);
        entry.active = controller;
        try {
          const result = await generate(entry.config, body.evidence, signal);
          signal.throwIfAborted();
          send(200, result);
        } finally {
          entry.active = undefined;
        }
      } catch (e) {
        if (timeout.aborted)
          throw new ModelError("模型响应超时，请稍后重试。", 504);
        if (signal.aborted) throw new ModelError("生成已取消。", 409);
        throw e;
      } finally {
        busy--;
      }
    } catch (e) {
      const err =
        e instanceof ModelError
          ? e
          : new ModelError("无法连接模型服务，请检查本机配置。");
      send(err.status, { error: err.message });
    } finally {
      res.off("close", cancel);
    }
  }
  return {
    handle,
    close() {
      stopping.abort();
      for (const session of sessions.keys()) revoke(session);
    },
  };
}

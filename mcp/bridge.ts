import { randomBytes } from "node:crypto";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { WebSocket } from "ws";
import { z } from "zod";
import { sessionMs, type Result } from "../src/runtime/protocol";
import { createTools, type Forward } from "./tools";

const reply = z.union([
  z.strictObject({ id: z.int().positive(), error: z.string().max(500) }),
  z.strictObject({
    id: z.int().positive(),
    data: z.record(z.string(), z.unknown()),
    images: z
      .array(z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/))
      .max(4)
      .optional(),
  }),
]);
type Settlement = (result: Result | Error) => void;
export type Sessions = Map<string, ReturnType<typeof toNodeHandler>>;

export function pair(socket: WebSocket, sessions: Sessions) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + sessionMs;
  const pending = new Map<number, Settlement>();
  let sequence = 0;
  const forward: Forward = (action, args, signal) =>
    new Promise((resolve, reject) => {
      if (
        signal.aborted ||
        Date.now() >= expiresAt ||
        socket.readyState !== WebSocket.OPEN
      ) {
        reject(new Error("连接已关闭，请从 Matchstamp 重新授权。"));
        return;
      }
      if (pending.size >= 8) {
        reject(new Error("Matchstamp 正在处理多条请求，请稍后重试。"));
        return;
      }
      const id = ++sequence;
      const cancel = () =>
        settle(new Error("请求已取消。写入如需重试，请复用原 key。"));
      const timer = setTimeout(
        () => settle(new Error("Matchstamp 窗口未响应。写入如需重试，请复用原 key。")),
        45000,
      );
      function settle(result: Result | Error) {
        if (!pending.delete(id)) return;
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        if (result instanceof Error) reject(result);
        else resolve(result);
      }
      signal.addEventListener("abort", cancel, { once: true });
      pending.set(id, settle);
      socket.send(JSON.stringify({ id, action, args }), (error) => {
        if (error) settle(new Error("无法连接 Matchstamp 窗口。"));
      });
    });
  const handler = createMcpHandler(() => createTools(forward), {
    legacy: "stateless",
    maxRequestBodySize: 384 * 1024,
  });
  sessions.set(token, toNodeHandler(handler));
  const expire = setTimeout(() => socket.terminate(), sessionMs);
  socket.on("message", (message, isBinary) => {
    try {
      if (isBinary) throw new Error();
      const value = reply.parse(JSON.parse(message.toString()));
      pending.get(value.id)?.(
        "error" in value ? new Error(value.error) : value,
      );
    } catch {
      socket.terminate();
    }
  });
  socket.once("error", () => socket.terminate());
  socket.once("close", () => {
    sessions.delete(token);
    clearTimeout(expire);
    for (const finish of pending.values()) finish(new Error("授权已结束。"));
    void handler.close();
  });
  socket.send(JSON.stringify({ kind: "ready", token, expiresAt }));
}

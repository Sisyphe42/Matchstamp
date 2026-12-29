import { OperationError } from "./access";
import {
  parseRequest,
  runtimePath,
  type Action,
  type Grants,
} from "./protocol";
import { RuntimeSession, type RuntimeHost } from "./session";

export type Connection = {
  token: string;
  expiresAt: number;
};
type Events = {
  ready: (info: Connection) => void;
  finished: (action: Action, ok: boolean) => void;
  ended: (reason: string) => void;
};

export function connect(host: RuntimeHost, grants: Grants, events: Events) {
  const endpoint = new URL(runtimePath, location.origin);
  endpoint.protocol = "ws:";
  const socket = new WebSocket(endpoint);
  let session: RuntimeSession | undefined;
  let closed = false;
  const timer = window.setTimeout(
    () => stop("连接超时，请检查本机服务。"),
    10000,
  );
  function leave() {
    stop("共享已停止。");
  }
  function stop(reason: string) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    window.removeEventListener("pagehide", leave);
    session?.close();
    socket.close();
    events.ended(reason);
  }
  window.addEventListener("pagehide", leave);
  socket.onerror = () => stop("无法连接，请检查本机服务。");
  socket.onclose = () =>
    stop(session ? "连接已断开或授权到期。" : "未能连接本机服务。");
  socket.onmessage = async (event) => {
    if (closed) return;
    try {
      const raw = JSON.parse(event.data);
      if (!session) {
        if (
          raw.kind !== "ready" ||
          typeof raw.token !== "string" ||
          !Number.isSafeInteger(raw.expiresAt)
        )
          throw new Error();
        clearTimeout(timer);
        session = new RuntimeSession(host, grants, raw.expiresAt);
        events.ready({ token: raw.token, expiresAt: raw.expiresAt });
        return;
      }
      const { id, command } = parseRequest(raw);
      let response: string;
      let ok = false;
      try {
        const result = await session.invoke(command);
        response = JSON.stringify({ id, ...result });
        if (new Blob([response]).size > 5 * 1024 * 1024)
          throw new OperationError("结果较大，请减少每次读取的条数或画面数。");
        ok = true;
      } catch (err) {
        response = JSON.stringify({
          id,
          error:
            err instanceof OperationError
              ? err.message
              : "调用失败，请检查局刻窗口和保存状态。",
        });
      }
      if (!closed && socket.readyState === WebSocket.OPEN) {
        socket.send(response);
        events.finished(command.action, ok);
      }
    } catch {
      stop("收到无效消息，已停止共享。");
    }
  };
  return leave;
}

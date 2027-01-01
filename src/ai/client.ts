import { msg, serviceError } from "../i18n";
import { OperationError } from "../runtime/access";
import { aiPath, request, type RequestBody } from "./protocol";

export class Ended extends OperationError {}

export async function send(body: RequestBody, signal?: AbortSignal) {
  const response = await fetch(aiPath, {
    method: "POST",
    mode: "same-origin",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    keepalive: body.action === "disconnect",
    headers: { "Content-Type": "application/json", "X-Matchstamp-AI": "1" },
    body: JSON.stringify(request.parse(body)),
    signal,
  });
  const data: unknown = await response.json();
  if (response.ok) return data;
  const message =
    data &&
    typeof data === "object" &&
    "error" in data &&
    typeof data.error === "string"
      ? serviceError(data.error.slice(0, 160))
      : msg("请求未成功，请检查 Matchstamp 本机服务。");
  if (response.status === 409) throw new Ended(message);
  throw new OperationError(message);
}

export const failure = (e: unknown) =>
  e instanceof OperationError
    ? serviceError(e.message)
    : msg("无法连接 Matchstamp 本机服务，请确认服务正在运行。");

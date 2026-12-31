export const hour = 3_600_000;
export const scheduleSite = "splatoon3.ink";
export const schedulePath = "/data/schedules.json";
export const sharedPath = "/api/schedules";
export type Reason = "timeout" | "limit" | "invalid" | "network";
export const validTime = (time: number) =>
  Number.isSafeInteger(time) && time > 0 && time < 8.64e15;

export class ReadFailure extends Error {
  constructor(
    readonly reason: Reason,
    readonly after = 0,
  ) {
    super(reason);
  }
}
export function retryAfter(header: string | null, now: number) {
  if (!header) return 0;
  const time = /^\d+$/.test(header)
    ? now + Number(header) * 1000
    : Date.parse(header);
  return validTime(time) ? time : 0;
}

export async function readJson(response: Response): Promise<unknown> {
  const now = Date.now();
  if (response.status !== 200) {
    await response.body?.cancel();
    const reason =
      response.status === 429
        ? "limit"
        : response.status === 504
          ? "timeout"
          : response.status === 422
            ? "invalid"
            : "network";
    throw new ReadFailure(
      reason,
      Math.max(
        reason === "limit" ? now + hour : 0,
        retryAfter(response.headers.get("retry-after"), now),
      ),
    );
  }
  const modified = Date.parse(response.headers.get("last-modified") ?? "");
  if (
    !response.body ||
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json" ||
    Number(response.headers.get("age")) * 1000 >= hour ||
    modified <= now - 2 * hour
  ) {
    await response.body?.cancel();
    throw new ReadFailure("invalid");
  }
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let bytes = 0,
    body = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 1024 * 1024) {
      await reader.cancel();
      throw new ReadFailure("invalid");
    }
    body += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(body + decoder.decode());
  } catch {
    throw new ReadFailure("invalid");
  }
}

export type ScheduleSource =
  "shared" | "primary" | "matches" | "shifts" | "contest";
export type ScheduleRequest = (
  source: ScheduleSource,
  signal: AbortSignal,
) => Promise<Response>;

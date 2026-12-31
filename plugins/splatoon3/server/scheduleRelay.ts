import {
  ReadFailure,
  readJson,
  type ScheduleSource,
} from "../rotations/transport";
import { publicGet } from "./scheduleSources";

type Reply = { status: number; body: string; after?: number };

function fields(raw: unknown, keys: string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new ReadFailure("invalid");
  return Object.fromEntries(
    Object.entries(raw).filter(([key]) => keys.includes(key)),
  );
}

function publicFields(source: ScheduleSource, raw: unknown) {
  switch (source) {
    case "shared":
      return fields(raw, ["updated", "slots", "known", "festival", "provider"]);
    case "primary": {
      const { data, errors } = fields(raw, ["data", "errors"]);
      if (errors != null && (!Array.isArray(errors) || errors.length))
        throw new ReadFailure("invalid");
      return {
        data: fields(data, [
          "regularSchedules",
          "xSchedules",
          "bankaraSchedules",
          "festSchedules",
          "eventSchedules",
          "currentFest",
          "coopGroupingSchedule",
        ]),
      };
    }
    case "matches":
      return fields(raw, ["result"]);
    default:
      return fields(raw, ["results"]);
  }
}

export function createScheduleRelay(fetcher: typeof fetch) {
  const pending = new Map<ScheduleSource, Promise<Reply>>();
  const blocked = new Map<ScheduleSource, Reply>();
  async function read(source: ScheduleSource): Promise<Reply> {
    const signal = AbortSignal.timeout(source === "shared" ? 12_500 : 5500);
    try {
      const raw = await readJson(await publicGet(fetcher, source, signal));
      return { status: 200, body: JSON.stringify(publicFields(source, raw)) };
    } catch (error) {
      const failure =
        error instanceof ReadFailure
          ? error
          : new ReadFailure(signal.aborted ? "timeout" : "network");
      const reply = {
        status: { invalid: 422, limit: 429, network: 502, timeout: 504 }[
          failure.reason
        ],
        body: "null",
        after: failure.after,
      };
      if (reply.after > Date.now()) blocked.set(source, reply);
      return reply;
    }
  }
  return (source: ScheduleSource) => {
    const backoff = blocked.get(source);
    if (backoff?.after && backoff.after > Date.now())
      return Promise.resolve(backoff);
    const request = pending.get(source) ?? read(source).finally(() => pending.delete(source));
    pending.set(source, request);
    return request;
  };
}

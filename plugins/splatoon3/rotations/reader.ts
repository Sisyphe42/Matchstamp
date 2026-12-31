import {
  ensureCoverage,
  ReadFailure,
  readJson,
  readShared,
  readResponse,
  readSnapshot,
  type Snapshot,
} from "./cache.js";
import { parseSpla3 } from "./schedule.js";

import type { ScheduleRequest, ScheduleSource } from "./transport";

async function readSource<T>(read: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    return await read(controller.signal);
  } catch (error) {
    if (controller.signal.aborted && !(error instanceof ReadFailure))
      throw new ReadFailure("timeout");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function backup(request: ScheduleRequest, signal: AbortSignal) {
  const get = (source: ScheduleSource) =>
    request(source, signal).then(readJson);
  const [battles, coop, contest] = await Promise.allSettled([
    get("matches"),
    get("shifts"),
    get("contest"),
  ]);
  for (const result of [battles, coop, contest]) {
    if (
      result.status === "rejected" &&
      result.reason instanceof ReadFailure &&
      result.reason.after > Date.now()
    )
      throw result.reason;
  }
  if (battles.status === "rejected") throw battles.reason;
  if (coop.status === "rejected") throw coop.reason;
  try {
    const now = Date.now();
    const schedule = parseSpla3(
      battles.value,
      coop.value,
      contest.status === "fulfilled" ? contest.value : undefined,
    );
    return readSnapshot({ ...schedule, updated: now, provider: "spla3" }, now);
  } catch {
    throw new ReadFailure("invalid");
  }
}

export function createScheduleReader(
  request: ScheduleRequest,
  shared: boolean,
) {
  let blocked: ReadFailure | undefined;
  async function upstream(previous?: Snapshot): Promise<Snapshot> {
    try {
      if (blocked && blocked.after > Date.now()) throw blocked;
      const primary = await readSource(async (signal) =>
        readResponse(await request("primary", signal)),
      );
      ensureCoverage(primary, previous, Date.now());
      return primary;
    } catch (error) {
      if (error instanceof ReadFailure && error.after > Date.now())
        blocked = error;
      try {
        const next = await readSource((signal) => backup(request, signal));
        ensureCoverage(next, previous, Date.now());
        return next;
      } catch (failure) {
        if (
          failure instanceof ReadFailure &&
          failure.after > (error instanceof ReadFailure ? error.after : 0)
        )
          throw failure;
        throw error;
      }
    }
  }
  return (previous?: Snapshot) =>
    shared
      ? readShared(
          () => request("shared", AbortSignal.timeout(12_500)),
          () => upstream(previous),
          previous,
        )
      : upstream(previous);
}

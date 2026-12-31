import {
  battles,
  groups,
  parseSchedule,
  rules,
  type Schedule,
  type Slot,
} from "./schedule";

export const hour = 3_600_000;
export const scheduleSite = "splatoon3.ink";
export const schedulePath = "/data/schedules.json";
export const sharedPath = "/api/schedules";
export const cacheKey = "matchstamp:schedules:v1";
export type Snapshot = Schedule & { updated: number; provider?: "spla3" };
type Reason = "timeout" | "limit" | "invalid" | "network";
export type State = {
  snapshot?: Snapshot;
  error?: Reason;
  retry: number;
  failures: number;
};

const validTime = (time: number) =>
  Number.isSafeInteger(time) && time > 0 && time < 8.64e15;
const name = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 160;
function validSlot(s: Slot) {
  if (
    !s ||
    typeof s.group !== "string" ||
    typeof s.rule !== "string" ||
    !Object.hasOwn(groups, s.group) ||
    !validTime(s.start) ||
    !validTime(s.end) ||
    s.start >= s.end ||
    !Array.isArray(s.stages) ||
    s.stages.length > 100 ||
    !s.stages.every(name)
  )
    return false;
  if (s.kind === "battle")
    return (
      Object.hasOwn(battles, s.group) &&
      Object.hasOwn(rules, s.rule) &&
      (s.group === "tricolor" ||
        (s.stages.length > 0 && s.stages.length <= 2)) &&
      (s.event === undefined || name(s.event)) &&
      (s.eventGroup === undefined ||
        (s.group === "event" &&
          Number.isInteger(s.eventGroup) &&
          s.eventGroup >= 0 &&
          s.eventGroup < 100))
    );
  return (
    s.kind === "coop" &&
    !Object.hasOwn(battles, s.group) &&
    s.rule === (s.group === "coop" ? "regular" : s.group) &&
    s.stages.length <= 1 &&
    Array.isArray(s.weapons) &&
    (s.weapons.length === 4 ||
      (s.group === "eggstra_work" && s.weapons.length === 5)) &&
    s.weapons.every(name) &&
    (s.boss === undefined || name(s.boss))
  );
}
export function readSnapshot(input: unknown, now: number): Snapshot {
  const s = input as Snapshot;
  if (
    !s ||
    !validTime(s.updated) ||
    s.updated > now + 60_000 ||
    !Array.isArray(s.known) ||
    s.known.length > Object.keys(groups).length ||
    !s.known.every((k) => typeof k === "string" && Object.hasOwn(groups, k)) ||
    (s.festival !== undefined &&
      (!validTime(s.festival.start) ||
        !validTime(s.festival.end) ||
        s.festival.start >= s.festival.end)) ||
    !Array.isArray(s.slots) ||
    !s.slots.length ||
    s.slots.length > 500 ||
    !s.slots.every((slot) => validSlot(slot) && s.known.includes(slot.group))
  )
    throw Error();
  const slots = s.slots.map((slot): Slot => {
    const { start, end, stages } = slot;
    const period = { start, end, stages };
    return slot.kind === "battle"
      ? {
          ...period,
          kind: "battle",
          group: slot.group,
          rule: slot.rule,
          event: slot.event,
          eventGroup: slot.eventGroup,
        }
      : {
          ...period,
          kind: "coop",
          group: slot.group,
          rule: slot.rule,
          weapons: slot.weapons,
          boss: slot.boss,
        };
  });
  return {
    known: s.known,
    updated: s.updated,
    ...(s.provider === "spla3" ? { provider: s.provider } : {}),
    festival: s.festival && { start: s.festival.start, end: s.festival.end },
    slots: slots.sort((a, b) => a.start - b.start),
  };
}
export function fresh(s: Snapshot, now: number) {
  return (
    s.updated <= now + 60_000 &&
    now < s.updated + hour &&
    s.slots.some((x) => x.end > now)
  );
}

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

export async function readResponse(
  response: Response,
  local = false,
): Promise<Snapshot> {
  const data = await readJson(response);
  const now = Date.now();
  try {
    const snapshot = local
      ? readSnapshot(data, now)
      : { ...parseSchedule(data), updated: now };
    ensureCoverage(snapshot, undefined, now);
    return snapshot;
  } catch {
    throw new ReadFailure("invalid");
  }
}

export function ensureCoverage(
  next: Snapshot,
  prev: Snapshot | undefined,
  now: number,
) {
  if (!fresh(next, now)) throw new ReadFailure("invalid");
  // Future events alone cannot establish a current battle or shift rotation.
  for (const kind of ["battle", "coop"] as const) {
    const relevant = (s: Slot) =>
      s.kind === kind &&
      s.group !== "event" &&
      s.group !== "eggstra_work" &&
      s.group !== "tricolor" &&
      s.end > now;
    if (!next.slots.some(relevant)) throw new ReadFailure("invalid");
  }
  if (!prev) return;
  if (
    next.updated < prev.updated ||
    prev.slots.some((s) => s.end > now && !next.known.includes(s.group))
  )
    throw new ReadFailure("invalid");
  for (const group of [
    "regular",
    "xmatch",
    "bankara_open",
    "bankara_challenge",
    "coop",
  ] as const) {
    const active = (s: Slot) => s.start <= now && now < s.end;
    if (
      prev.slots.some((s) => s.group === group && active(s)) &&
      !next.slots.some(
        (s) =>
          active(s) &&
          (s.group === group ||
            (group === "coop"
              ? s.group === "big_run"
              : s.group.startsWith("splatfest_"))),
      )
    )
      throw new ReadFailure("invalid");
  }
}

export async function readShared(
  request: () => Promise<Response>,
  direct: () => Promise<Snapshot>,
  previous?: Snapshot,
) {
  try {
    const snapshot = await readResponse(await request(), true);
    ensureCoverage(snapshot, previous, Date.now());
    return snapshot;
  } catch (failure) {
    // Respect upstream backoff even if a direct connection is available.
    if (
      failure instanceof ReadFailure &&
      (failure.reason === "limit" || failure.after > Date.now())
    )
      throw failure;
    return direct();
  }
}

type StoragePort = Pick<Storage, "getItem" | "setItem">;
export function createScheduleCache(
  load: (previous?: Snapshot) => Promise<Snapshot>,
  storage?: StoragePort,
  now = Date.now,
  locks?: LockManager,
) {
  let memory: State = { retry: 0, failures: 0 };
  let pending: Promise<State> | undefined;
  let persistent = !!storage;
  function current() {
    try {
      const text = storage?.getItem(cacheKey);
      if (text && text.length < 1024 * 1024) {
        const state: State = JSON.parse(text);
        if (state.snapshot)
          state.snapshot = readSnapshot(state.snapshot, now());
        if (
          validTime(state.retry) &&
          (state.error ||
            (state.snapshot &&
              state.retry === state.snapshot.updated + hour)) &&
          state.retry >= memory.retry &&
          Number.isInteger(state.failures) &&
          state.failures >= 0 &&
          state.failures <= 8 &&
          (!state.error ||
            ["timeout", "limit", "invalid", "network"].includes(state.error))
        )
          memory = state;
      }
    } catch {
      /* Keep this window's last verified response. */
    }
    return memory;
  }
  function save(state: State) {
    memory = state;
    try {
      storage?.setItem(cacheKey, JSON.stringify(state));
    } catch {
      persistent = false;
    }
    return state;
  }
  async function update() {
    const state = current();
    if (state.retry > now()) return state;
    try {
      const snapshot = await load(state.snapshot);
      ensureCoverage(snapshot, state.snapshot, now());
      return save({ snapshot, retry: snapshot.updated + hour, failures: 0 });
    } catch (error) {
      const failure =
        error instanceof ReadFailure
          ? error
          : new ReadFailure(
              error !== null &&
                typeof error === "object" &&
                "name" in error &&
                error.name === "TimeoutError"
                ? "timeout"
                : "network",
            );
      const failures = Math.min(8, state.failures + 1);
      const delay =
        failure.reason === "limit" || failure.reason === "invalid"
          ? hour
          : Math.min(hour, 60_000 * 2 ** (failures - 1));
      return save({
        ...state,
        error: failure.reason,
        failures,
        retry: Math.max(now() + delay, failure.after),
      });
    }
  }
  async function locked(): Promise<State> {
    if (!locks) return update();
    try {
      return await locks.request(cacheKey, update);
    } catch {
      return update();
    }
  }
  function refresh(): Promise<State> {
    pending ??= locked().finally(() => {
      pending = undefined;
    });
    return pending;
  }
  function restore(input: unknown) {
    const snapshot = readSnapshot(input, now());
    if (snapshot.updated < (current().snapshot?.updated ?? 0)) throw Error();
    return save({ snapshot, retry: snapshot.updated + hour, failures: 0 });
  }
  return { current, refresh, restore, persistent: () => persistent };
}

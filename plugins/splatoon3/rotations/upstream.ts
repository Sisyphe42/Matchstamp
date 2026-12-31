import {
  createScheduleCache,
  ensureCoverage,
  ReadFailure,
  readJson,
  readShared,
  readResponse,
  readSnapshot,
  schedulePath,
  scheduleSite,
  sharedPath,
  type Snapshot,
} from "./cache";
import { parseSpla3 } from "./schedule";

function publicGet(
  fetcher: typeof fetch,
  site: string,
  path: string,
  signal: AbortSignal,
) {
  return fetcher(["https:", "", site].join("/") + path, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Matchstamp (contact: GitHub @Sisyphe42)",
    },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    signal,
  });
}

async function backup(fetcher: typeof fetch) {
  const signal = AbortSignal.timeout(5500);
  const get = (path: string) =>
    publicGet(fetcher, "spla3.yuu26.com", path, signal).then(readJson);
  const [battles, coop, contest] = await Promise.allSettled([
    get("/api/schedule"),
    get("/api/coop-grouping/schedule"),
    get("/api/coop-grouping-team-contest/schedule"),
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

export function publicScheduleCache(fetcher: typeof fetch, shared = false) {
  let blocked: ReadFailure | undefined;
  async function upstream(previous?: Snapshot): Promise<Snapshot> {
    try {
      if (blocked && blocked.after > Date.now()) throw blocked;
      const primary = await readResponse(
        await publicGet(
          fetcher,
          scheduleSite,
          schedulePath,
          AbortSignal.timeout(5500),
        ),
      );
      ensureCoverage(primary, previous, Date.now());
      return primary;
    } catch (error) {
      if (error instanceof ReadFailure && error.after > Date.now())
        blocked = error;
      try {
        const next = await backup(fetcher);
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
  return createScheduleCache((previous) =>
    shared
      ? readShared(
          () =>
            publicGet(
              fetcher,
              "matchstamp.vercel.app",
              sharedPath,
              AbortSignal.timeout(12500),
            ),
          () => upstream(previous),
          previous,
        )
      : upstream(previous),
  );
}

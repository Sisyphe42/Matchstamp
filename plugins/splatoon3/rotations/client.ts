import { createScheduleReader } from "./reader";
import { isLoopback, webSyncAvailable } from "../network";
import {
  createScheduleCache,
  readResponse,
  readShared,
  sharedPath,
  type Snapshot,
  schedulePath,
  scheduleSite,
} from "./cache";

export const canReadSchedule =
  webSyncAvailable() ||
  (import.meta.env.LOCAL_SYNC &&
    location.protocol === "http:" &&
    isLoopback(location.host));

let localReader: ReturnType<typeof createScheduleReader> | undefined;

async function request(previous?: Snapshot) {
  if (!canReadSchedule) throw Error();
  const options: RequestInit = {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(26_000),
  };
  if (import.meta.env.MODE === "web") {
    const url = ["https:", "", scheduleSite].join("/") + schedulePath;
    return readShared(
      () =>
        fetch(sharedPath, {
          ...options,
          cache: "default",
          signal: AbortSignal.timeout(13_000),
        }),
      async () => readResponse(await fetch(url, options)),
      previous,
    );
  }
  localReader ??= createScheduleReader(
    (source, signal) =>
      fetch("/__matchstamp/read", {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal,
        headers: {
          "X-Matchstamp-Site": scheduleSite,
          "X-Matchstamp-Path": schedulePath,
          "X-Matchstamp-Schedule": source,
        },
      }),
    true,
  );
  return localReader(previous);
}

function storage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export const scheduleCache = createScheduleCache(
  request,
  storage(),
  () => Date.now(),
  navigator.locks,
);

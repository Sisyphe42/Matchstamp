import { isLoopback, webSyncAvailable } from "../communityHost";
import {
  createScheduleCache,
  readResponse,
  schedulePath,
  scheduleSite,
} from "./cache";

export const canReadSchedule =
  webSyncAvailable() ||
  (import.meta.env.LOCAL_SYNC &&
    location.protocol === "http:" &&
    isLoopback(location.host));

async function request() {
  if (!canReadSchedule) throw Error();
  const options: RequestInit = {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  };
  if (import.meta.env.MODE === "web") {
    const url = ["https:", "", scheduleSite].join("/") + schedulePath;
    return readResponse(await fetch(url, options));
  }
  return readResponse(
    await fetch("/__matchstamp/read", {
      ...options,
      method: "POST",
      headers: {
        "X-Matchstamp-Site": scheduleSite,
        "X-Matchstamp-Path": schedulePath,
      },
    }),
    true,
  );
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

import { createScheduleCache } from "./cache.js";
import { createScheduleReader } from "./reader.js";
import { publicGet } from "../server/scheduleSources.js";

export function publicScheduleCache(
  fetcher: typeof fetch,
  shared = false,
  options?: { omitCredentials?: boolean },
) {
  const request = createScheduleReader(
    (source, signal) => publicGet(fetcher, source, signal, options?.omitCredentials),
    shared,
  );
  return createScheduleCache(request);
}

import { createScheduleCache } from "./cache";
import { createScheduleReader } from "./reader";
import { publicGet } from "../server/scheduleSources";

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

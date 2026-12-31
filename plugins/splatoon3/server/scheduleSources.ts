import {
  schedulePath,
  scheduleSite,
  sharedPath,
  type ScheduleSource,
} from "../rotations/transport.js";

const backup = "spla3.yuu26.com";
const destinations: Record<ScheduleSource, [string, string]> = {
  shared: ["matchstamp.forsisyphe.xyz", sharedPath],
  primary: [scheduleSite, schedulePath],
  matches: [backup, "/api/schedule"],
  shifts: [backup, "/api/coop-grouping/schedule"],
  contest: [backup, "/api/coop-grouping-team-contest/schedule"],
};

export function isScheduleSource(value: string): value is ScheduleSource {
  return Object.hasOwn(destinations, value);
}

export function publicGet(
  fetcher: typeof fetch,
  source: ScheduleSource,
  signal: AbortSignal,
  omitCredentials = false,
) {
  const [site, path] = destinations[source];
  const init: RequestInit = {
    headers: {
      Accept: "application/json",
      "User-Agent": "Matchstamp (contact: GitHub @Sisyphe42)",
    },
    redirect: "error",
    signal,
  };
  if (!omitCredentials) {
    init.credentials = "omit";
    init.referrerPolicy = "no-referrer";
  }
  return fetcher(["https:", "", site].join("/") + path, init);
}

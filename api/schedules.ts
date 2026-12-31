import { hour } from "../plugins/splatoon3/rotations/cache";
import { publicScheduleCache } from "../plugins/splatoon3/rotations/upstream";

export const config = { runtime: "edge" };

function error(status: number, retry?: number) {
  return Response.json(null, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(retry
        ? {
            "Retry-After": String(
              Math.max(1, Math.ceil((retry - Date.now()) / 1000)),
            ),
          }
        : {}),
    },
  });
}

export function createSchedulesHandler(
  fetcher: typeof fetch = (...args) => fetch(...args),
  options?: { omitCredentials?: boolean; cacheHeader?: "vercel" | "cdn" },
) {
  const schedules = publicScheduleCache(fetcher, false, {
    omitCredentials: options?.omitCredentials,
  });
  const cacheHeaderName =
    options?.cacheHeader === "cdn"
      ? "CDN-Cache-Control"
      : "Vercel-CDN-Cache-Control";

  return async function handleSchedules(request: Request) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/schedules") return error(404);
    if (request.method !== "GET") return error(405);
    if (
      url.protocol !== "https:" ||
      url.search ||
      request.body ||
      request.headers.has("authorization") ||
      request.headers.has("cookie")
    )
      return error(400);

    const { snapshot, error: reason, retry } = await schedules.refresh();
    if (reason)
      return error(
        { limit: 429, invalid: 422, timeout: 504, network: 502 }[reason],
        retry,
      );
    if (!snapshot) return error(502);
    const ttl = Math.max(
      0,
      Math.floor((snapshot.updated + hour - Date.now()) / 1000),
    );
    return Response.json(snapshot, {
      headers: {
        "Cache-Control": "public, max-age=0, must-revalidate",
        [cacheHeaderName]: "public, s-maxage=" + ttl,
        "X-Content-Type-Options": "nosniff",
      },
    });
  };
}

const defaultHandler = createSchedulesHandler();

export default function handler(request: Request) {
  return defaultHandler(request);
}

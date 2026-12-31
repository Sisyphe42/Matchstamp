import { createSchedulesHandler } from "./splatoon3/server/schedules";
import { handleStatUploads } from "./splatoon3/server/stat-uploads";
import web from "./splatoon3/server/web.json" with { type: "json" };

type Handler = (request: Request) => Promise<Response>;

export const webServices = new Map<string, Handler>([
  [web.routes.schedules, createSchedulesHandler(
    (...args) => fetch(...args),
    { omitCredentials: true, cacheHeader: "cdn" },
  )],
  [web.routes.uploads, (request) => handleStatUploads(request, { omitCredentials: true })],
]);

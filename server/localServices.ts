import type { Connect } from "vite";
import {
  communityServer,
  localStatSettings,
} from "../plugins/splatoon3/server/proxy";
import manifest from "../plugins/splatoon3/plugin.json" with { type: "json" };

// Only reviewed server adapters may run in Node. Downloaded modules run in the browser.
export function localServices(
  active?: ReadonlySet<string>,
): Connect.NextHandleFunction {
  const community = communityServer(fetch, localStatSettings);
  return (req, res, next) => {
    if (active && !active.has(manifest.id)) return next();
    return community(req, res, next);
  };
}

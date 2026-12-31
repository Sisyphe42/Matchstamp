import { communityServer, localStatSettings } from "./splatoon3/server/proxy";
import manifest from "./splatoon3/plugin.json" with { type: "json" };

// This source list is reviewed at build time. Never import Node code from installed packages.
export const approvedServices = [
  { id: manifest.id, create: () => communityServer(fetch, localStatSettings) },
];

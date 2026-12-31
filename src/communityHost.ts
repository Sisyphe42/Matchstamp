export { isCommunityToken, isLoopback } from "../sdk/network";

export function webSyncAvailable() {
  return import.meta.env.MODE === "web" && location.protocol === "https:";
}

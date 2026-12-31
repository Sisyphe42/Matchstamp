export { isCommunityToken, isLoopback } from "../../sdk/compat";

export function webSyncAvailable() {
  return import.meta.env.MODE === "web" && location.protocol === "https:";
}

export type CredentialSite = "stat.ink" | "sendou.ink";

export function isSendouPath(path: string) {
  return /^\/api\/(?:user\/[1-9]\d{0,15}(?:\/active-match)?|(?:sendouq\/match|tournament-match)\/[1-9]\d{0,15})$/.test(
    path,
  );
}

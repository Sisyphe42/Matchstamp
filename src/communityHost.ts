export function webSyncAvailable() {
  return import.meta.env.MODE === "web" && location.protocol === "https:";
}

export function isLoopback(host: string) {
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host);
}

export type CredentialSite = "stat.ink" | "sendou.ink";

export function isCommunityToken(token: string) {
  return /^[!-~]{1,2048}$/.test(token);
}

export function isSendouPath(path: string) {
  return /^\/api\/(?:user\/[1-9]\d{0,15}(?:\/active-match)?|(?:sendouq\/match|tournament-match)\/[1-9]\d{0,15})$/.test(
    path,
  );
}

export function webSyncAvailable() {
  return import.meta.env.MODE === "web" && location.protocol === "https:";
}

export function isLoopback(host: string) {
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host);
}

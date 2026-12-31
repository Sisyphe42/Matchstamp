export function isLoopback(host: string) {
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host);
}

export function isCommunityToken(token: string) {
  return /^[!-~]{1,2048}$/.test(token);
}

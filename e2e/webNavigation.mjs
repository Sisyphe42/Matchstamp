export function webNavigation(hosted, localTimeout = 60_000) {
  return { timeout: hosted ? 180_000 : localTimeout };
}

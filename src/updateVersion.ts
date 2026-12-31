const versionPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*)?(?:\+[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*)?$/;

export function hasNewerRelease(current: string, latest: string) {
  const from = versionPattern.exec(current);
  const to = versionPattern.exec(latest);
  if (!from || !to || to[4] || latest.length > 100)
    throw new Error("版本号无效");
  for (let i = 1; i <= 3; i++) {
    if (from[i].length !== to[i].length) return from[i].length < to[i].length;
    if (from[i] !== to[i]) return from[i] < to[i];
  }
  return Boolean(from[4]);
}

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

export function newerSitePlugins(
  current: string,
  latest: string,
  excluded?: ReadonlySet<string>,
) {
  const parse = (value: string) => {
    const versions = new Map<string, string>();
    for (const item of value.split(",")) {
      const parts = item.split("@");
      const [id, version] = parts;
      if (
        parts.length !== 2 ||
        !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) ||
        versions.has(id) ||
        !versionPattern.test(version)
      ) {
        throw new Error("站点插件标识无效");
      }
      versions.set(id, version);
    }
    return versions;
  };
  const previous = parse(current);
  const next = parse(latest);
  const changes = [];
  for (const [id, version] of previous) {
    if (excluded?.has(id)) continue;
    const candidate = next.get(id);
    if (candidate?.split("+")[0] === version.split("+")[0]) continue;
    if (!candidate || !hasNewerRelease(version, candidate))
      throw new Error("同一软件版本的预装插件缺失或版本较低");
    changes.push(id + " v" + version + " → v" + candidate);
  }
  for (const [id, version] of next) {
    if (previous.has(id) || excluded?.has(id)) continue;
    hasNewerRelease("0.0.0", version);
    changes.push(id + " v" + version);
  }
  return changes;
}

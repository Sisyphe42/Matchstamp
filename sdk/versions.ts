export const versionPattern =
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

export const stableVersionPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export type PluginCompatibility = {
  minHost: string;
  beforeHost?: string;
  vaultVersions: number[];
  stateVersion?: number;
};

const compatibilityKeys = new Set([
  "minHost",
  "beforeHost",
  "vaultVersions",
  "stateVersion",
]);

export function validateCompatibility(
  raw: unknown,
): asserts raw is PluginCompatibility {
  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    Object.keys(raw).some((key) => !compatibilityKeys.has(key))
  )
    throw new Error("compatibility 应为只包含版本声明的对象");
  const { minHost, beforeHost, vaultVersions, stateVersion } = raw as Record<
    string,
    unknown
  >;
  const stable = (value: unknown): value is string =>
    typeof value === "string" &&
    value.length <= 100 &&
    stableVersionPattern.test(value);
  const positive = (value: unknown) =>
    typeof value === "number" && Number.isSafeInteger(value) && value > 0;
  if (!stable(minHost)) throw new Error("compatibility.minHost 需要正式版号");
  if (beforeHost !== undefined) {
    if (!stable(beforeHost))
      throw new Error("compatibility.beforeHost 需要正式版号");
    if (!hasNewerRelease(minHost, beforeHost))
      throw new Error("compatibility.beforeHost 必须高于 minHost");
  }
  if (
    !Array.isArray(vaultVersions) ||
    !vaultVersions.length ||
    !vaultVersions.every(positive) ||
    new Set(vaultVersions).size !== vaultVersions.length
  )
    throw new Error("compatibility.vaultVersions 需要不重复的正整数版本");
  if (stateVersion !== undefined && !positive(stateVersion))
    throw new Error("compatibility.stateVersion 需要正整数版本");
}

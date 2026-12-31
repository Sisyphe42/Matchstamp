import { gameId, profilesFor } from "../games";
import type { Profile } from "../model";
import type { Vault } from "../storage";

export type CanonicalRoute = {
  kind: "canonical";
  gameId: string;
  profileId: string;
  page: string;
  subpath: string[];
  query: Record<string, string>;
};

export type LegacyRoute = {
  kind: "legacy";
  name: "mcp" | "ai" | "watch" | "demo-media";
};

export type EmptyRoute = {
  kind: "empty";
};

export type InvalidRoute = {
  kind: "invalid";
  raw: string;
};

export type ParsedHash =
  | CanonicalRoute
  | LegacyRoute
  | EmptyRoute
  | InvalidRoute;

export type ResolvedRoute =
  | { status: "ok"; route: CanonicalRoute; profile: Profile }
  | {
      status: "missing-plugin";
      route: CanonicalRoute;
      gameId: string;
      profiles: Profile[];
    }
  | { status: "missing-profile"; route: CanonicalRoute; fallbackProfile?: Profile };

const LEGACY_SHORTCUTS = new Set<LegacyRoute["name"]>([
  "mcp",
  "ai",
  "watch",
  "demo-media",
]);

function isCleanKey(key: string): boolean {
  return (
    key !== "__proto__" &&
    key !== "prototype" &&
    key !== "constructor" &&
    !Object.hasOwn(Object.prototype, key)
  );
}

function isSafeSegment(segment: string): boolean {
  if (!segment || segment === "." || segment === "..") return false;
  if (/[\u0000-\u001f\u007f]/.test(segment)) return false;
  if (segment.includes("/")) return false;
  return isCleanKey(segment);
}

function safeDecode(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export function parseHash(hash: string): ParsedHash {
  const body = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!body) return { kind: "empty" };
  if (LEGACY_SHORTCUTS.has(body as LegacyRoute["name"])) {
    return { kind: "legacy", name: body as LegacyRoute["name"] };
  }
  if (!body.startsWith("/g/")) return { kind: "invalid", raw: hash };

  const qIndex = body.indexOf("?");
  const rawPath = qIndex === -1 ? body : body.slice(0, qIndex);
  const rawQuery = qIndex === -1 ? "" : body.slice(qIndex + 1);
  const trimmedPath = rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;
  const parts = trimmedPath.split("/");
  if (parts.length < 6 || parts[0] !== "" || parts[1] !== "g" || parts[3] !== "p") {
    return { kind: "invalid", raw: hash };
  }

  const decodedGameId = safeDecode(parts[2]);
  const decodedProfileId = safeDecode(parts[4]);
  const decodedPage = safeDecode(parts[5]);
  if (
    decodedGameId === null ||
    decodedProfileId === null ||
    decodedPage === null ||
    !isSafeSegment(decodedGameId) ||
    !isSafeSegment(decodedProfileId) ||
    !isSafeSegment(decodedPage)
  ) {
    return { kind: "invalid", raw: hash };
  }

  const subpath: string[] = [];
  for (let i = 6; i < parts.length; i++) {
    const decoded = safeDecode(parts[i]);
    if (decoded === null || !isSafeSegment(decoded)) {
      return { kind: "invalid", raw: hash };
    }
    subpath.push(decoded);
  }

  const query: Record<string, string> = {};
  if (rawQuery) {
    for (const pair of rawQuery.split("&")) {
      if (!pair) continue;
      const eq = pair.indexOf("=");
      const rawKey = eq === -1 ? pair : pair.slice(0, eq);
      const rawValue = eq === -1 ? "" : pair.slice(eq + 1);
      const decodedKey = safeDecode(rawKey);
      const decodedValue = safeDecode(rawValue);
      if (decodedKey === null || decodedValue === null) {
        return { kind: "invalid", raw: hash };
      }
      if (!decodedKey) continue;
      if (!isCleanKey(decodedKey)) return { kind: "invalid", raw: hash };
      query[decodedKey] = decodedValue;
    }
  }

  return {
    kind: "canonical",
    gameId: decodedGameId,
    profileId: decodedProfileId,
    page: decodedPage,
    subpath,
    query,
  };
}

export function formatHash(
  route: Pick<CanonicalRoute, "gameId" | "profileId" | "page"> & {
    subpath?: readonly string[];
    query?: Record<string, string | undefined>;
  },
): string {
  if (
    !isSafeSegment(route.gameId) ||
    !isSafeSegment(route.profileId) ||
    !isSafeSegment(route.page)
  ) {
    throw Error("路由参数无效，无法生成链接。");
  }
  const subpath = route.subpath ?? [];
  for (const segment of subpath) {
    if (!isSafeSegment(segment)) {
      throw Error("路由子路径无效，无法生成链接。");
    }
  }

  let hash =
    "#/g/" +
    encodeURIComponent(route.gameId) +
    "/p/" +
    encodeURIComponent(route.profileId) +
    "/" +
    encodeURIComponent(route.page);
  if (subpath.length) {
    hash += "/" + subpath.map(encodeURIComponent).join("/");
  }

  if (route.query) {
    const keys = Object.keys(route.query)
      .filter((k) => {
        if (!k || !isCleanKey(k)) return false;
        const value = route.query![k];
        return value !== undefined && value !== "";
      })
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (keys.length) {
      hash +=
        "?" +
        keys
          .map(
            (k) =>
              encodeURIComponent(k) +
              "=" +
              encodeURIComponent(route.query![k] as string),
          )
          .join("&");
    }
  }
  return hash;
}

export function resolveRoute(
  route: CanonicalRoute,
  vault: Vault,
  options: {
    availableGameIds: ReadonlySet<string>;
    removedBuiltins?: ReadonlySet<string>;
  },
): ResolvedRoute {
  if (
    options.removedBuiltins?.has(route.gameId) &&
    !options.availableGameIds.has(route.gameId)
  ) {
    return {
      status: "missing-plugin",
      route,
      gameId: route.gameId,
      profiles: profilesFor(vault, route.gameId),
    };
  }
  const profile = vault.profiles.find(
    (p) => p.id === route.profileId && gameId(p) === route.gameId,
  );
  if (profile && options.availableGameIds.has(route.gameId)) {
    return { status: "ok", route, profile };
  }
  const fallbackProfile =
    vault.profiles.find((p) => p.id === vault.current) ?? vault.profiles[0];
  return { status: "missing-profile", route, fallbackProfile };
}

export function defaultRouteFor(
  profile: Profile,
  page = "home",
  subpath: string[] = [],
  query: Record<string, string> = {},
): CanonicalRoute {
  return {
    kind: "canonical",
    gameId: gameId(profile),
    profileId: profile.id,
    page,
    subpath: [...subpath],
    query: { ...query },
  };
}

import type { Page } from "./model";

export type RouteState = {
  gameId: string;
  profileId: string;
  page: Page | string;
  subpath: string[];
  query: Record<string, string>;
};

export type RouteTarget = string | readonly string[];

export type PluginRouterApi = {
  current: RouteState;
  navigate: (subpathOrPage: RouteTarget, query?: Record<string, string>) => void;
  replace: (subpathOrPage: RouteTarget, query?: Record<string, string>) => void;
  href: (subpathOrPage: RouteTarget, query?: Record<string, string>) => string;
};

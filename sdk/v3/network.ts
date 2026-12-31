export type NetworkRequestOptions = {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string | Uint8Array;
  signal?: AbortSignal;
  timeoutMs?: number;
  credentials?: "omit";
  routeId?: string;
};

export type NetworkClient = {
  fetch: (url: string, options?: NetworkRequestOptions) => Promise<Response>;
  fetchJson: <T = unknown>(
    url: string,
    options?: NetworkRequestOptions,
  ) => Promise<T>;
  proxy: (routeId: string, options?: NetworkRequestOptions) => Promise<Response>;
};

export type CredentialStoreAdapter = {
  get: (siteId: string) => Promise<string | null>;
  set: (siteId: string, secret: string, persist?: boolean) => Promise<void>;
  remove: (siteId: string) => Promise<void>;
  has: (siteId: string) => Promise<boolean>;
  isPersisted: (siteId: string) => Promise<boolean>;
};

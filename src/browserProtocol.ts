export const browserAccessPath = "/__matchstamp/browser-access";
export const browserModes = ["off", "local", "lan"] as const;
export type BrowserMode = (typeof browserModes)[number];
export type BrowserPreferences = { mode: BrowserMode; port: number };
export type BrowserStatus = BrowserPreferences & {
  links: string[];
  failed?: boolean;
};
export type BrowserAction =
  { action: "read" | "rotate" } | ({ action: "apply" } & BrowserPreferences);

import { msg } from "../i18n";
import type { MatchSummary, PluginContext } from "../../sdk/matchstamp";
import { summary } from "../../sdk/analysis";
import type { Page, Profile } from "../model";
import type { Vault } from "../storage";
import { pages, tabRoute, type GamePlugin, type TabRoute } from "./api";
import {
  defaults,
  preferences,
  readState,
  recordAccess,
  binding,
} from "./settings";

export function snapshot(
  db: Vault,
  p: Profile,
  plugin: GamePlugin,
  tab: string,
  ui: Pick<PluginContext, "theme" | "practice" | "reducedMotion">,
): PluginContext {
  if (
    !p.game ||
    db.current !== p.id ||
    binding(db, p) !== plugin.id ||
    !plugin.tabs?.some((t) => t.id === tab)
  )
    throw new Error(msg("当前档案未启用此页面"));
  const readable = recordAccess(db, p, plugin);
  return {
    ...ui,
    tab,
    preferences: preferences(db, p, plugin),
    defaults: defaults(db, p, plugin),
    summary: readable ? summary(p.battles) : null,
    records: readable
      ? p.battles.map(
          ({
            id,
            time,
            duration,
            mode,
            stage,
            weapon,
            result,
            ours,
            theirs,
          }): MatchSummary => ({
            id,
            time,
            duration,
            mode,
            stage,
            weapon,
            result,
            ours,
            theirs,
          }),
        )
      : null,
    canSave: !!plugin.permissions?.includes("state:write"),
    state: readState(db, p, plugin),
  };
}

export type PluginAction =
  | { type: "navigate"; page: Page | TabRoute; pluginSettings?: boolean }
  | { type: "open"; id: string }
  | { type: "create" }
  | { type: "save"; json: string };

export function resolveAction(
  message: unknown,
  plugin: GamePlugin,
  context: PluginContext,
): PluginAction | undefined {
  if (!message || typeof message !== "object") return;
  const { type, value } = message as Record<string, unknown>;
  if (type === "save" && context.canSave && typeof value === "string")
    return { type, json: value };
  if (context.practice) return;
  if (type === "create") return { type };
  if (typeof value !== "string") return;
  if (type === "open" && context.records?.some((b) => b.id === value))
    return { type, id: value };
  if (type === "navigate") {
    if (value === "settings.plugin")
      return { type, page: "settings", pluginSettings: true };
    const page = pages.find((name) => name === value);
    if (page) return { type, page };
    const tab = plugin.tabs?.find((t) => value === "tab." + t.id);
    if (tab) return { type, page: tabRoute(tab) };
  }
}

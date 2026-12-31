import type { GameAiAdapter } from "./ai";
import type { GamePluginManifestV3 } from "./manifest";
import type { GameMediaAdapter } from "./media";
import type { CredentialStoreAdapter, NetworkClient } from "./network";
import type { GameOnboardingAdapter, GamePageHelpAdapter } from "./onboarding";
import type { PluginRouterApi } from "./router";
import type {
  GameAppearanceAdapter,
  GameDataAdapter,
  GameSettingsAdapter,
  GameWorkspaceAdapter,
} from "./workspace";

export type HostServices = {
  router: PluginRouterApi;
  network?: NetworkClient;
  credentials?: CredentialStoreAdapter;
  notify: (message: string) => void;
  openMedia: (id?: string, time?: number) => void;
};

export type GamePluginModule = {
  manifest: GamePluginManifestV3;
  workspace?: GameWorkspaceAdapter;
  settings?: GameSettingsAdapter;
  data?: GameDataAdapter;
  appearance?: GameAppearanceAdapter;
  media?: GameMediaAdapter;
  onboarding?: GameOnboardingAdapter;
  pageHelp?: GamePageHelpAdapter;
  ai?: GameAiAdapter;
  mount?: (
    services: HostServices,
  ) => void | (() => void) | Promise<void | (() => void)>;
  dispose?: () => void | Promise<void>;
};

export function defineGamePlugin(plugin: GamePluginModule): GamePluginModule {
  return plugin;
}

import { compileSteps, type BundledPlugin } from "../../plugins/api";
import type { GamePluginManifestV3, GamePluginModule } from "../../../sdk/v3";

export function adaptV2Plugin(plugin: BundledPlugin): GamePluginModule {
  const version = plugin.apiVersion === 2 ? "2.0.0" : "1.0.0";
  const entry = plugin.tabs?.[0]?.entry ?? "index.html";
  const manifest: GamePluginManifestV3 = {
    apiVersion: 3,
    id: plugin.id,
    name: plugin.name,
    version,
    ...(plugin.compatibility ? { compatibility: plugin.compatibility } : {}),
    runtime: "sandbox",
    entry,
    ...(plugin.permissions ? { permissions: [...plugin.permissions] } : {}),
    ...(plugin.tabs ? { tabs: plugin.tabs.map((tab) => ({ ...tab })) } : {}),
    ...(plugin.settings
      ? { settings: plugin.settings.map((item) => ({ ...item })) }
      : {}),
    ...(plugin.preferences
      ? { preferences: plugin.preferences.map((item) => ({ ...item })) }
      : {}),
    ...(plugin.guide
      ? {
          guide: {
            title: plugin.guide.title,
            summary: plugin.guide.summary,
            steps: plugin.guide.steps.map((step) => ({ ...step })),
          },
        }
      : {}),
  };
  return {
    manifest,
    onboarding: plugin.guide
      ? {
          courses: [
            {
              id: `plugin:${plugin.id}`,
              title: plugin.guide.title,
              summary: plugin.guide.summary,
              lessons: compileSteps(plugin),
            },
          ],
        }
      : undefined,
  };
}

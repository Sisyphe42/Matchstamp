import { useLayoutEffect } from "react";
import type { ColorMode } from "./colorMode";
import type { Language } from "./i18n";

type Channel = { postMessage: (status: string) => void };
type DesktopView = Window & {
  chrome?: { webview?: Channel };
  webkit?: { messageHandlers?: { matchstampTray?: Channel } };
};

export function useTrayStatus(
  installed: number | null,
  language: Language,
  { mode, light }: { mode: ColorMode; light: boolean },
) {
  useLayoutEffect(() => {
    if (import.meta.env.MODE !== "client" || installed === null) return;
    const view = window as DesktopView;
    const tray =
      view.chrome?.webview ?? view.webkit?.messageHandlers?.matchstampTray;
    tray?.postMessage(
      ["tray", installed, language, mode, light ? "light" : "dark"].join("|"),
    );
  }, [installed, language, mode, light]);
}

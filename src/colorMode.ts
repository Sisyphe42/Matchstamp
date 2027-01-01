import { msg } from "./i18n";
import { useEffect, useLayoutEffect, useState } from "react";

export type ColorMode = "dark" | "light" | "system";

const key = "matchreel-color";
const lightQuery = "(prefers-color-scheme: light)";

export function parseColorMode(value: string | null): ColorMode {
  return value === "light" || value === "dark" ? value : "system";
}

function readMode() {
  try {
    return parseColorMode(localStorage.getItem(key));
  } catch {
    return "system";
  }
}

export function useColorMode(notify: (message: string) => void) {
  const [mode, setMode] = useState<ColorMode>(readMode);
  const [systemLight, setSystemLight] = useState(
    () => window.matchMedia(lightQuery).matches,
  );
  const light = mode === "light" || (mode === "system" && systemLight);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.color = light ? "light" : "dark";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        getComputedStyle(root).getPropertyValue("--canvas").trim(),
      );
  }, [light]);

  useEffect(() => {
    const media = window.matchMedia(lightQuery);
    const update = () => setSystemLight(media.matches);
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) setMode(readMode());
    }
    update();
    media.addEventListener("change", update);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", update);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function change(next: ColorMode) {
    setMode(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      notify(msg("颜色模式仅在当前窗口生效"));
    }
  }

  return { mode, light, change };
}

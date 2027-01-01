import { useCallback, useLayoutEffect, useReducer, useSyncExternalStore } from "react";
import { Languages } from "lucide-react";
import {
  getLanguage,
  msg,
  setLanguage,
  subscribeLanguage,
  type Language,
} from "./index";

const names = { "zh-CN": "简体中文", en: "English" } satisfies Record<
  Language,
  string
>;
type Props = { notify: (text: string) => void };

function choose(language: Language, notify: Props["notify"]) {
  if (!setLanguage(language)) notify(msg("语言设置仅在当前窗口生效"));
}

function useLanguageValue() {
  return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
}

export function useAppLanguage() {
  const language = useLanguageValue();
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return language;
}

export function useWorkspaceLanguage() {
  const language = useAppLanguage();
  const [revision, refresh] = useReducer((value: number) => value + 1, 0);
  const watchLanguage = useCallback((shell: HTMLDivElement | null) => {
    if (!shell) return;
    // Installed modules render their own language into the shared workspace.
    const observer = new MutationObserver((changes) => {
      if (changes.some(({ target, oldValue }) =>
        target instanceof HTMLElement && target.lang !== oldValue,
      )) refresh();
    });
    observer.observe(shell, {
      subtree: true,
      attributeFilter: ["lang"],
      attributeOldValue: true,
    });
    return () => observer.disconnect();
  }, []);
  return { language, watchLanguage, languageRevision: language + ":" + revision };
}

export function LanguageShortcut({ notify }: Props) {
  const next = useLanguageValue() === "en" ? "zh-CN" : "en";
  return (
    <button
      className="languageShortcut"
      type="button"
      title={msg("软件语言")}
      onClick={() => choose(next, notify)}
    >
      <Languages size={16} aria-hidden="true" />
      <span lang={next}>{names[next]}</span>
    </button>
  );
}

export function LanguageSelect({ notify }: Props) {
  const language = useLanguageValue();
  return (
    <label className="appLanguage">
      <Languages size={17} aria-hidden="true" />
      <span>{msg("软件语言")}</span>
      <select
        id="app-language"
        aria-label={msg("软件语言")}
        value={language}
        onChange={(event) =>
          choose(event.target.value === "en" ? "en" : "zh-CN", notify)
        }
      >
        {Object.entries(names).map(([value, label]) => (
          <option key={value} lang={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

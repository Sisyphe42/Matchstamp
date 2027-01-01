import { useLayoutEffect, useSyncExternalStore } from "react";
import { Languages } from "lucide-react";
import { getLanguage, msg, setLanguage, subscribeLanguage } from "./index";

export function useAppLanguage() {
  const language = useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return language;
}

export function LanguageSelect({ notify }: { notify: (text: string) => void }) {
  return (
    <label className="appLanguage">
      <Languages size={17} aria-hidden="true" />
      <span>{msg("软件语言")}</span>
      <select
        id="app-language"
        aria-label={msg("软件语言")}
        value={getLanguage()}
        onChange={(event) => {
          if (!setLanguage(event.target.value === "en" ? "en" : "zh-CN"))
            notify(msg("语言设置仅在当前窗口生效"));
        }}
      >
        <option lang="zh-CN" value="zh-CN">简体中文</option>
        <option lang="en" value="en">English</option>
      </select>
    </label>
  );
}

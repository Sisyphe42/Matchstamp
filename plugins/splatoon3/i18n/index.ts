import ui from "./messages.json" with { type: "json" };
import guide from "./guide.json" with { type: "json" };

const messages = { ...ui, ...guide };

export type Language = "zh-CN" | "ja" | "en";
const preference = "matchstamp:splatoon3:language";
function languageOf(value: unknown): Language {
  return value === "en" || value === "ja" ? value : "zh-CN";
}

function readLanguage() {
  try {
    return languageOf(globalThis.window?.localStorage.getItem(preference));
  } catch {
    return "zh-CN";
  }
}

let language = readLanguage();
export const getLanguage = () => language;
const listeners = new Set<() => void>();
function update(next: Language) {
  if (next === language) return;
  language = next;
  listeners.forEach((listener) => listener());
}
function onStorage(event: StorageEvent) {
  if (event.key === preference || event.key === null) update(readLanguage());
}
export function subscribeLanguage(listener: () => void) {
  if (!listeners.size) globalThis.addEventListener?.("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) globalThis.removeEventListener?.("storage", onStorage);
  };
}

export function setLanguage(value: string) {
  update(languageOf(value));
  try {
    window.localStorage.setItem(preference, language);
    return true;
  } catch {
    return false;
  }
}

type Message = keyof typeof messages;
export function msg(
  key: Message,
  ...args: (string | number | null | undefined)[]
): string {
  const format =
    language === "zh-CN" ? key : messages[key][language === "en" ? 0 : 1];
  return args.length
    ? format.replace(/\{(\d+)(?::(e?s))?\}/g, (_, i, suffix) => {
        const value = args[i];
        if (suffix) return Number(value) === 1 ? "" : suffix;
        return String(value ?? "");
      })
    : format;
}

export function uiLabel(key: string, ...args: (string | number)[]): string {
  return Object.hasOwn(messages, key) ? msg(key as Message, ...args) : key;
}

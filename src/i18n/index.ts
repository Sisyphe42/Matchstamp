import app from "./app.json" with { type: "json" };
import games from "./games.json" with { type: "json" };
import guide from "./guide.json" with { type: "json" };
import media from "./media.json" with { type: "json" };
import clips from "./clips.json" with { type: "json" };

const messages = { ...app, ...games, ...guide, ...media, ...clips };
export type Message = keyof typeof messages;
export type Language = "zh-CN" | "en";

const preference = "matchstamp:language";
function readLanguage(): Language {
  try {
    return globalThis.window?.localStorage.getItem(preference) === "en"
      ? "en"
      : "zh-CN";
  } catch {
    return "zh-CN";
  }
}

let language = readLanguage();
export const getLanguage = () => language;
const listeners = new Set<() => void>();

function update(next: Language) {
  if (language === next) return;
  language = next;
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === preference || event.key === null) update(readLanguage());
}

export function subscribeLanguage(listener: () => void) {
  if (!listeners.size) globalThis.window?.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size)
      globalThis.window?.removeEventListener("storage", onStorage);
  };
}

export function setLanguage(next: Language): boolean {
  update(next);
  try {
    window.localStorage.setItem(preference, next);
    return true;
  } catch {
    return false;
  }
}

export function msg(
  key: Message,
  ...values: (string | number | null | undefined)[]
): string {
  const format = language === "en" ? messages[key] : key.replace(/\|\w+$/, "");
  if (!values.length) return format;
  return format.replace(/\{(\d+)(?::(e?s))?\}/g, (_, index, suffix) => {
    const value = values[index];
    if (suffix) return Number(value) === 1 ? "" : suffix;
    return String(value ?? "");
  });
}

export function hostLabel(key: string) {
  return Object.hasOwn(messages, key) ? msg(key as Message) : key;
}

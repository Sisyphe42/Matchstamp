import app from "./app.json" with { type: "json" };
import games from "./games.json" with { type: "json" };
import guide from "./guide.json" with { type: "json" };
import media from "./media.json" with { type: "json" };
import clips from "./clips.json" with { type: "json" };
import plugins from "./plugins.json" with { type: "json" };
import ai from "./ai.json" with { type: "json" };
import desktop from "./desktop.json" with { type: "json" };
import aiErrors from "./aiErrors.json" with { type: "json" };
import sharedErrors from "./errors.json" with { type: "json" };

declare const __MATCHSTAMP_UPDATES__: boolean;
const updates =
  typeof __MATCHSTAMP_UPDATES__ === "undefined" || __MATCHSTAMP_UPDATES__;
const runtime = import.meta.env?.RUNTIME_MCP !== false;
const errors = { ...sharedErrors, ...(runtime && aiErrors) };
const messages = {
  ...app,
  ...games,
  ...guide,
  ...media,
  ...clips,
  ...plugins,
  ...(updates && desktop),
  ...(runtime && ai),
  ...errors,
};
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
export const listSeparator = () => (language === "en" ? ", " : "、");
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
  if (!listeners.size)
    globalThis.window?.addEventListener("storage", onStorage);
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

type MessageValue = string | number | null | undefined;

export function msg(key: Message, ...values: MessageValue[]): string {
  const format = (language === "en" && messages[key]) || key.replace(/\|\w+$/, "");
  return formatMessage(format, values);
}

// Store diagnostics in the service language until the UI renders them.
export function diagnostic(key: Message, ...values: MessageValue[]): string {
  return formatMessage(key, values);
}

function formatMessage(format: string, values: MessageValue[]) {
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

// SDK and desktop services return messages over an existing text protocol.
// Match only known diagnostics and keep filenames, versions and IDs intact.
const diagnostics = (Object.keys(errors) as (keyof typeof errors)[])
  .filter((key) => key.includes("{0}"))
  .map((key) => ({ key, parts: key.split(/\{\d+\}/) }));

export function serviceError(text: string): string {
  if (language !== "en") return text;
  if (Object.hasOwn(messages, text)) return hostLabel(text);
  for (const { key, parts } of diagnostics) {
    if (!text.startsWith(parts[0]) || !text.endsWith(parts.at(-1)!)) continue;
    const args: string[] = [];
    let start = parts[0].length;
    for (let i = 1; i < parts.length; i++) {
      const end =
        i === parts.length - 1
          ? text.length - parts[i].length
          : text.indexOf(parts[i], start);
      if (end <= start) break;
      const value = text.slice(start, end);
      const field = i === 1 && !parts[0];
      args.push(
        field && (value === "插件 ID" || value === "插件包")
          ? msg(value)
          : value,
      );
      start = end + parts[i].length;
    }
    if (args.length === parts.length - 1) return msg(key, ...args);
  }
  return text;
}

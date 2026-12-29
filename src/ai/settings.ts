import { z } from "zod";
import { isLoopback } from "../communityHost";
import { originFor } from "../runtime/address";

export const defaultOllama = originFor(11434);
// Preserve the on-disk identifier used for Chat Completions.
export const apiKind = z.enum(["compatible", "responses", "anthropic"]);
export type ApiKind = z.infer<typeof apiKind>;
export const sourceKind = z.enum(["ollama", ...apiKind.options]);
export const modeLabel = {
  compatible: "OpenAI",
  responses: "Responses",
  anthropic: "Anthropic",
  ollama: "OpenAI · Ollama",
} as const;
export const operationPath = {
  compatible: "/chat/completions",
  responses: "/responses",
  anthropic: "/messages",
} as const;
export const modelName = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[^\s\p{C}]+$/u);
export const apiKey = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .regex(/^[\x21-\x7e]+$/);

export function normalizeBase(raw: string, ollama = false) {
  const text = raw.trim();
  if (
    !/^https?:\/\//i.test(text) ||
    /[?#\\\s]/.test(text) ||
    text.length > 1024 ||
    !URL.canParse(text)
  )
    return;
  const url = new URL(text);
  if (url.username || url.password || url.host.length > 260) return;
  if (!isLoopback(url.host) && (ollama || url.protocol !== "https:")) return;
  const path = url.pathname.replace(/\/+$/, "");
  if (ollama && path) return;
  return url.origin + path;
}
export const localBase = z
  .string()
  .transform((s) => normalizeBase(s, true))
  .pipe(z.string());
export const apiBase = z
  .string()
  .transform((s) => normalizeBase(s))
  .pipe(z.string());
const optionalModel = z.union([modelName, z.literal("")]);
export const localConfig = z.strictObject({
  base: localBase,
  model: optionalModel,
});
export const apiConfig = z.strictObject({
  base: apiBase,
  model: modelName,
  vision: z.boolean(),
});
const keyAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("keep") }),
  z.strictObject({ action: z.literal("clear") }),
  z.strictObject({
    action: z.literal("replace"),
    value: apiKey,
    remember: z.boolean(),
  }),
]);
export const modelChoice = z.discriminatedUnion("kind", [
  localConfig.extend({ kind: z.literal("ollama") }),
  apiConfig.extend({ kind: apiKind, key: keyAction }),
]);
export type ModelChoice = z.infer<typeof modelChoice>;
export const revision = z.uuid().nullable();
const apiView = apiConfig.extend({
  base: z.union([apiBase, z.literal("")]),
  model: optionalModel,
  key: z.enum(["none", "environment", "protected", "temporary", "missing"]),
});
export const preferences = z.strictObject({
  revision,
  kind: sourceKind,
  environment: z.boolean(),
  canRemember: z.boolean(),
  ollama: localConfig,
  compatible: apiView,
  responses: apiView,
  anthropic: apiView,
});
export type Preferences = z.infer<typeof preferences>;
export const modelList = z.strictObject({
  models: z.array(modelName).max(1000),
});
export const modelTest = z.strictObject({
  model: modelName,
  vision: z.boolean(),
});
export const settingsRequests = [
  z.strictObject({ action: z.literal("get_settings") }),
  z.strictObject({ action: z.literal("reset_settings"), revision }),
  z.strictObject({
    action: z.literal("save_settings"),
    revision,
    choice: modelChoice,
  }),
  z.strictObject({
    action: z.literal("test_model"),
    revision,
    choice: modelChoice,
  }),
  z.strictObject({
    action: z.literal("list_models"),
    revision,
    choice: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("ollama"), base: localBase }),
      z.strictObject({
        kind: apiKind,
        base: apiBase,
        key: keyAction,
      }),
    ]),
  }),
] as const;

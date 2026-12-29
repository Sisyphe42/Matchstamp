import { z } from "zod";
import {
  apiConfig,
  apiKind,
  localConfig,
  revision,
  sourceKind,
} from "./settings";

export const fileLimit = 64 * 1024;
export const fileType = "matchstamp-model-settings";
export const passphrase = z
  .string()
  .max(256)
  .refine((s) => s.trim().length >= 12);
export const sharedSettings = z
  .strictObject({
    kind: sourceKind,
    ollama: localConfig,
    compatible: apiConfig.optional(),
    responses: apiConfig.optional(),
    anthropic: apiConfig.optional(),
  })
  .refine((data) => !!data[data.kind]);
export type SharedSettings = z.infer<typeof sharedSettings>;

const header = {
  format: z.literal(fileType),
  version: z.literal(1),
};
export const settingsFile = z.discriminatedUnion("encrypted", [
  z.strictObject({
    ...header,
    encrypted: z.literal(false),
    settings: sharedSettings,
  }),
  z.strictObject({
    ...header,
    encrypted: z.literal(true),
    salt: z.string().length(24).base64(),
    iv: z.string().length(16).base64(),
    tag: z.string().length(24).base64(),
    ciphertext: z
      .string()
      .min(4)
      .max(fileLimit - 1024)
      .base64(),
  }),
]);
export type SettingsFile = z.infer<typeof settingsFile>;
export const previewSettings = z.strictObject({
  settings: sharedSettings,
  included: z.array(apiKind),
  retained: z.array(apiKind),
  removed: z.array(apiKind),
});
export type PreviewSettings = z.infer<typeof previewSettings>;
const incoming = {
  revision,
  file: settingsFile,
  password: passphrase.optional(),
};
export const transferRequests = [
  z.strictObject({
    action: z.literal("export_settings"),
    revision,
    options: z.discriminatedUnion("includeKeys", [
      z.strictObject({ includeKeys: z.literal(false) }),
      z.strictObject({ includeKeys: z.literal(true), password: passphrase }),
    ]),
  }),
  z.strictObject({ action: z.literal("preview_settings"), ...incoming }),
  z.strictObject({ action: z.literal("import_settings"), ...incoming }),
] as const;

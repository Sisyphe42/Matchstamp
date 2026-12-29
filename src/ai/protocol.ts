import { z } from "zod";
import { apiKind, modelName, settingsRequests } from "./settings";
import { transferRequests } from "./transfer";

export const aiPath = "/__matchstamp/ai";
export const connection = z.strictObject({
  mode: apiKind,
  session: z.uuid(),
  expiresAt: z.int().positive(),
  model: modelName,
  host: z.string().min(1).max(260),
  local: z.boolean(),
  vision: z.boolean(),
});
export type Connection = z.infer<typeof connection>;

const preview = z
  .string()
  .max(2 * 1024 * 1024)
  .startsWith("/9j/")
  .base64();
export const evidence = z
  .strictObject({
    kind: z.enum(["battle", "coop", "image", "video"]),
    game: z.string().trim().min(1).max(100),
    facts: z.array(z.string().min(1).max(300)).min(1).max(40),
    notes: z.string().trim().min(1).max(2000).optional(),
    focus: z.string().trim().min(1).max(500),
    images: z.array(preview).max(3),
  })
  .refine(
    ({ kind, images }) =>
      kind === "video" || images.length <= (kind === "image" ? 1 : 0),
  );
export type Evidence = z.infer<typeof evidence>;
export const request = z.discriminatedUnion("action", [
  ...settingsRequests,
  ...transferRequests,
  z.strictObject({ action: z.literal("connect") }),
  z.strictObject({ action: z.literal("disconnect"), session: z.uuid() }),
  z.strictObject({ action: z.literal("draft"), session: z.uuid(), evidence }),
]);
export const draft = z.strictObject({
  text: z.string().trim().min(1).max(4000),
});
export type RequestBody = z.infer<typeof request>;

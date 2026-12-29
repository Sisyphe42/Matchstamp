import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { RequestBody } from "../src/ai/protocol";
import {
  apiConfig,
  defaultOllama,
  localConfig,
  modelName,
  normalizeBase,
  preferences,
  type ModelChoice,
  type Preferences,
} from "../src/ai/settings";
import { canRemember, protectKey } from "./credentials";
import { compatible, ModelError, ollama, provider, settings } from "./model";

const credential = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("protected"),
    sealed: z.string().max(32768).base64(),
  }),
  z.strictObject({ kind: z.literal("temporary"), id: z.uuid() }),
  z.strictObject({ kind: z.literal("environment") }),
]);
const saved = z
  .strictObject({
    revision: z.uuid(),
    kind: z.enum(["ollama", "compatible"]),
    ollama: localConfig,
    compatible: apiConfig
      .extend({ credential: credential.optional() })
      .optional(),
  })
  .refine((s) => s.kind === "ollama" || s.compatible);
type Saved = z.infer<typeof saved>;
type Choice =
  ModelChoice | Extract<RequestBody, { action: "list_models" }>["choice"];
type Change = Extract<
  RequestBody,
  { action: "save_settings" | "reset_settings" }
>;
type Snapshot = {
  stored?: Saved;
  env: NodeJS.ProcessEnv;
  view: Preferences;
};

function directory() {
  if (process.env.MATCHSTAMP_AI_SETTINGS_DIR)
    return process.env.MATCHSTAMP_AI_SETTINGS_DIR;
  if (process.platform === "win32" && process.env.LOCALAPPDATA)
    return join(process.env.LOCALAPPDATA, "Matchstamp");
  return join(homedir(), ".config", "matchstamp");
}
const stale = () =>
  new ModelError("配置已在其他窗口更改，请重新打开模型设置。", 409);
const missing = () =>
  new ModelError("密钥已失效，请在模型设置中重新输入或移除。", 400);

export class ModelPreferences {
  private dir = directory();
  private file = join(this.dir, "ai.json");
  private temporary?: { id: string; value: string };
  private writing = false;

  private async read() {
    try {
      return saved.parse(JSON.parse(await readFile(this.file, "utf8")));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
      throw new ModelError("无法读取本机的 ai.json，请检查文件格式和权限。");
    }
  }
  async revision() {
    return (await this.read())?.revision ?? null;
  }
  async snapshot(expected?: string | null): Promise<Snapshot> {
    const [stored, env] = await Promise.all([this.read(), settings()]);
    const revision = stored?.revision ?? null;
    if (expected !== undefined && revision !== expected) throw stale();
    const raw = env.MATCHSTAMP_AI_BASE_URL?.trim();
    const secret = env.MATCHSTAMP_AI_API_KEY?.trim();
    const address =
      raw && (!secret || !raw.includes(secret))
        ? normalizeBase(raw)
        : undefined;
    const candidate = modelName.safeParse(env.MATCHSTAMP_AI_MODEL);
    const name =
      candidate.success && (!secret || !candidate.data.includes(secret))
        ? candidate.data
        : "";
    const configured = stored?.compatible;
    const token = configured?.credential;
    const fromEnv = !!(address && secret);
    let key: Preferences["compatible"]["key"] = "none";
    if (token?.kind === "protected") key = "protected";
    if (token?.kind === "temporary")
      key = token.id === this.temporary?.id ? "temporary" : "missing";
    if (token?.kind === "environment")
      key = fromEnv && configured?.base === address ? "environment" : "missing";
    if (!configured && fromEnv) key = "environment";
    const view = preferences.parse({
      revision,
      environment: !!(raw || secret || name),
      canRemember,
      kind: stored?.kind ?? (raw || secret ? "compatible" : "ollama"),
      ollama: stored?.ollama ?? { base: defaultOllama, model: raw ? "" : name },
      compatible: {
        base: configured?.base ?? address ?? "",
        model: configured?.model ?? (raw ? name : ""),
        vision: configured?.vision ?? env.MATCHSTAMP_AI_VISION === "1",
        key,
      },
    });
    return { stored, env, view };
  }
  async key(state: Snapshot, choice: Choice) {
    if (choice.kind === "ollama" || choice.key.action === "clear") return;
    if (choice.key.action === "replace") return choice.key.value;
    const prior = state.view.compatible;
    if (choice.base !== prior.base)
      throw new ModelError("接口地址已变化，请重新填写密钥。", 400);
    const token = state.stored?.compatible?.credential;
    if (prior.key === "environment")
      return state.env.MATCHSTAMP_AI_API_KEY!.trim();
    if (token?.kind === "protected")
      return protectKey("Unprotect", token.sealed, choice.base);
    if (token?.kind === "temporary" && this.temporary?.id === token.id)
      return this.temporary.value;
    throw missing();
  }
  async resolve(state: Snapshot, signal: AbortSignal, choice?: ModelChoice) {
    if (!choice && !state.stored) return provider(state.env, signal);
    if (
      choice?.kind === "ollama" ||
      (!choice && state.view.kind === "ollama")
    ) {
      const { base, model } = choice ?? state.view.ollama;
      return ollama(signal, model, base);
    }
    const api = choice ?? {
      ...state.view.compatible,
      kind: "compatible" as const,
      key: {
        action:
          state.view.compatible.key === "none"
            ? ("clear" as const)
            : ("keep" as const),
      },
    };
    const key = await this.key(state, api);
    signal.throwIfAborted();
    return compatible(api.base, api.model, api.vision, key);
  }
  async change(body: Change, signal: AbortSignal) {
    if (this.writing) throw stale();
    this.writing = true;
    try {
      const state = await this.snapshot(body.revision);
      if (body.action === "reset_settings") {
        signal.throwIfAborted();
        await rm(this.file, { force: true });
        this.temporary = undefined;
      } else {
        const { choice } = body;
        const next: Saved = {
          revision: randomUUID(),
          kind: choice.kind,
          ollama: state.view.ollama,
          compatible: state.stored?.compatible,
        };
        let temporary = this.temporary;
        if (choice.kind === "ollama") {
          next.ollama = { base: choice.base, model: choice.model };
        } else {
          const { base, model, vision, key } = choice;
          let token: z.infer<typeof credential> | undefined;
          temporary = undefined;
          if (key.action === "keep") {
            const previous = state.view.compatible;
            if (
              base !== previous.base ||
              previous.key === "missing" ||
              previous.key === "none"
            )
              throw missing();
            token = state.stored?.compatible?.credential ?? {
              kind: "environment",
            };
            if (token.kind === "temporary") temporary = this.temporary;
          } else if (key.action === "replace") {
            if (base.includes(key.value) || model.includes(key.value))
              throw new ModelError(
                "请将密钥和模型地址、模型 ID 分开填写。",
                400,
              );
            if (key.remember)
              token = {
                kind: "protected",
                sealed: await protectKey("Protect", key.value, base),
              };
            else {
              temporary = { id: randomUUID(), value: key.value };
              token = { kind: "temporary", id: temporary.id };
            }
          }
          next.compatible = { base, model, vision, credential: token };
        }
        if ((await this.revision()) !== body.revision) throw stale();
        await this.store(saved.parse(next), signal);
        this.temporary = temporary;
      }
      return (await this.snapshot()).view;
    } finally {
      this.writing = false;
    }
  }
  private async store(value: Saved, signal: AbortSignal) {
    const tmp = this.file + "." + randomUUID() + ".tmp";
    try {
      await mkdir(this.dir, { recursive: true, mode: 0o700 });
      await writeFile(tmp, JSON.stringify(value), {
        flag: "wx",
        mode: 0o600,
        signal,
      });
      signal.throwIfAborted();
      await rename(tmp, this.file);
    } catch {
      throw new ModelError("无法保存模型设置，请检查本机用户目录的写入权限。");
    } finally {
      await rm(tmp, { force: true }).catch(() => {});
    }
  }
}

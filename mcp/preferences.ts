import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { RequestBody } from "../src/ai/protocol";
import {
  fileType,
  settingsFile,
  type SharedSettings,
  type PreviewSettings,
} from "../src/ai/transfer";
import {
  apiConfig,
  apiKind,
  sourceKind,
  type ApiKind,
  defaultOllama,
  localConfig,
  modelName,
  normalizeBase,
  preferences,
  type ModelChoice,
  type Preferences,
} from "../src/ai/settings";
import { canRemember, protectKey } from "./credentials";
import { openSettings, sealSettings, type FileContents } from "./settings-file";
import {
  compatible,
  environmentKind,
  ModelError,
  ollama,
  provider,
  settings,
} from "./model";

const credential = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("protected"),
    sealed: z.string().max(32768).base64(),
  }),
  z.strictObject({ kind: z.literal("temporary"), id: z.uuid() }),
  z.strictObject({ kind: z.literal("environment") }),
]);
const storedApi = apiConfig.extend({ credential: credential.optional() });
const saved = z
  .strictObject({
    revision: z.uuid(),
    kind: sourceKind,
    ollama: localConfig,
    compatible: storedApi.optional(),
    responses: storedApi.optional(),
    anthropic: storedApi.optional(),
  })
  .refine((s) => !!s[s.kind]);

function scope(kind: ApiKind, base: string) {
  return kind === "compatible" ? base : kind + "\n" + base;
}
type Saved = z.infer<typeof saved>;
type Choice =
  ModelChoice | Extract<RequestBody, { action: "list_models" }>["choice"];
type Change = Extract<
  RequestBody,
  { action: "save_settings" | "reset_settings" | "import_settings" }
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

function summarize(state: Snapshot, { settings, keys }: FileContents) {
  const summary: PreviewSettings = {
    settings,
    included: [],
    retained: [],
    removed: [],
  };
  for (const kind of apiKind.options) {
    const next = settings[kind];
    if (!next) continue;
    const prior = state.stored?.[kind];
    if (keys[kind]) summary.included.push(kind);
    else if (prior?.credential) {
      if (prior.base === next.base) summary.retained.push(kind);
      else summary.removed.push(kind);
    }
  }
  return summary;
}

export class ModelPreferences {
  private dir = directory();
  private file = join(this.dir, "ai.json");
  private temporary: Partial<Record<ApiKind, { id: string; value: string }>> =
    {};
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
    const envKind = environmentKind(env);
    const apiView = (kind: ApiKind): Preferences[ApiKind] => {
      const configured = stored?.[kind];
      const token = configured?.credential;
      const useEnvironment = kind === envKind && !!raw;
      const fromEnv = useEnvironment && !!address && !!secret;
      let key: Preferences[ApiKind]["key"] = "none";
      if (token?.kind === "protected") key = "protected";
      if (token?.kind === "temporary")
        key = token.id === this.temporary[kind]?.id ? "temporary" : "missing";
      if (token?.kind === "environment")
        key =
          fromEnv && configured?.base === address ? "environment" : "missing";
      if (!configured && fromEnv) key = "environment";
      return {
        base: configured?.base ?? (useEnvironment ? (address ?? "") : ""),
        model: configured?.model ?? (useEnvironment ? name : ""),
        vision:
          configured?.vision ??
          (useEnvironment && env.MATCHSTAMP_AI_VISION === "1"),
        key,
      };
    };
    const view = preferences.parse({
      revision,
      environment: !!(raw || secret || name),
      canRemember,
      kind:
        stored?.kind ??
        (!raw && !secret && name && envKind === "compatible"
          ? "ollama"
          : envKind),
      ollama: stored?.ollama ?? { base: defaultOllama, model: raw ? "" : name },
      compatible: apiView("compatible"),
      responses: apiView("responses"),
      anthropic: apiView("anthropic"),
    });
    return { stored, env, view };
  }
  async key(state: Snapshot, choice: Choice) {
    if (choice.kind === "ollama" || choice.key.action === "clear") return;
    if (choice.key.action === "replace") return choice.key.value;
    const prior = state.view[choice.kind];
    if (choice.base !== prior.base)
      throw new ModelError("接口地址已变化，请重新填写密钥。", 400);
    const token = state.stored?.[choice.kind]?.credential;
    if (prior.key === "environment")
      return state.env.MATCHSTAMP_AI_API_KEY!.trim();
    if (token?.kind === "protected")
      return protectKey(
        "Unprotect",
        token.sealed,
        scope(choice.kind, choice.base),
      );
    const temporary = this.temporary[choice.kind];
    if (token?.kind === "temporary" && temporary?.id === token.id)
      return temporary.value;
    throw missing();
  }
  async resolve(state: Snapshot, signal: AbortSignal, choice?: ModelChoice) {
    if (!choice && !state.stored) return provider(state.env, signal);
    if (choice?.kind === "ollama")
      return ollama(signal, choice.model, choice.base);
    const { kind, ollama: local } = state.view;
    if (!choice && kind === "ollama")
      return ollama(signal, local.model, local.base);
    const api = choice ?? this.activeApi(state.view);
    const key = await this.key(state, api);
    signal.throwIfAborted();
    return compatible(api.base, api.model, api.vision, key, api.kind);
  }
  private activeApi(view: Preferences) {
    const { kind } = view;
    if (kind === "ollama") throw new ModelError("请选择 API 接口。", 400);
    const { base, model, vision, key } = view[kind];
    const action = key === "none" ? ("clear" as const) : ("keep" as const);
    return { kind, base, model, vision, key: { action } };
  }
  async exportFile(
    body: Extract<RequestBody, { action: "export_settings" }>,
    signal: AbortSignal,
  ) {
    const { stored } = await this.snapshot(body.revision);
    if (!stored) throw new ModelError("请先保存模型配置。", 400);
    const settings: SharedSettings = {
      kind: stored.kind,
      ollama: stored.ollama,
    };
    const keys: FileContents["keys"] = {};
    for (const kind of apiKind.options) {
      const entry = stored[kind];
      if (!entry) continue;
      const { base, model, vision, credential } = entry;
      settings[kind] = { base, model, vision };
      if (body.options.includeKeys && credential?.kind === "protected") {
        signal.throwIfAborted();
        keys[kind] = await protectKey(
          "Unprotect",
          credential.sealed,
          scope(kind, base),
        );
      }
    }
    if (!body.options.includeKeys)
      return settingsFile.parse({
        format: fileType,
        version: 1,
        encrypted: false,
        settings,
      });
    if (!Object.keys(keys).length)
      throw new ModelError("没有已加密保存的密钥。", 400);
    const file = await sealSettings({ settings, keys }, body.options.password);
    signal.throwIfAborted();
    if ((await this.revision()) !== body.revision) throw stale();
    return file;
  }
  async preview(body: Extract<RequestBody, { action: "preview_settings" }>) {
    const state = await this.snapshot(body.revision);
    return summarize(state, await openSettings(body.file, body.password));
  }
  private async restore(
    state: Snapshot,
    contents: FileContents,
    signal: AbortSignal,
  ) {
    const { settings, keys } = contents;
    const { retained } = summarize(state, contents);
    const next: Saved = {
      ...state.stored,
      kind: settings.kind,
      ollama: settings.ollama,
      revision: randomUUID(),
    };
    const temporary = { ...this.temporary };
    for (const kind of apiKind.options) {
      const entry = settings[kind];
      if (!entry) continue;
      signal.throwIfAborted();
      const key = keys[kind];
      const record: z.infer<typeof storedApi> = { ...entry };
      if (!retained.includes(kind)) delete temporary[kind];
      if (key) {
        if (!canRemember)
          throw new ModelError(
            "本机无法加密保存密钥，请导入不含密钥的配置。",
            400,
          );
        record.credential = {
          kind: "protected",
          sealed: await protectKey("Protect", key, scope(kind, entry.base)),
        };
      } else if (retained.includes(kind))
        record.credential = state.stored?.[kind]?.credential;
      next[kind] = record;
    }
    if ((await this.revision()) !== state.view.revision) throw stale();
    await this.store(saved.parse(next), signal);
    this.temporary = temporary;
  }
  async change(body: Change, signal: AbortSignal) {
    if (this.writing) throw stale();
    this.writing = true;
    try {
      const state = await this.snapshot(body.revision);
      if (body.action === "reset_settings") {
        signal.throwIfAborted();
        await rm(this.file, { force: true });
        this.temporary = {};
      } else if (body.action === "import_settings") {
        await this.restore(
          state,
          await openSettings(body.file, body.password),
          signal,
        );
      } else {
        const { choice } = body;
        const next: Saved = {
          revision: randomUUID(),
          kind: choice.kind,
          ollama: state.view.ollama,
          compatible: state.stored?.compatible,
          responses: state.stored?.responses,
          anthropic: state.stored?.anthropic,
        };
        const temporary = { ...this.temporary };
        if (choice.kind === "ollama") {
          next.ollama = { base: choice.base, model: choice.model };
        } else {
          const { kind, base, model, vision, key } = choice;
          let token: z.infer<typeof credential> | undefined;
          delete temporary[kind];
          if (key.action === "keep") {
            const previous = state.view[kind];
            if (
              base !== previous.base ||
              previous.key === "missing" ||
              previous.key === "none"
            )
              throw missing();
            token = state.stored?.[kind]?.credential ?? {
              kind: "environment",
            };
            if (token.kind === "temporary")
              temporary[kind] = this.temporary[kind];
          } else if (key.action === "replace") {
            if (base.includes(key.value) || model.includes(key.value))
              throw new ModelError(
                "请将密钥和模型地址、模型 ID 分开填写。",
                400,
              );
            if (key.remember)
              token = {
                kind: "protected",
                sealed: await protectKey(
                  "Protect",
                  key.value,
                  scope(kind, base),
                ),
              };
            else {
              const id = randomUUID();
              temporary[kind] = { id, value: key.value };
              token = { kind: "temporary", id };
            }
          }
          next[kind] = { base, model, vision, credential: token };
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

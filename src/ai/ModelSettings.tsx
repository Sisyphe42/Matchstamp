import { getLanguage, msg } from "../i18n";
import { useEffect, useRef, useState } from "react";
import {
  CircleCheck,
  Download,
  Monitor,
  RefreshCw,
  RotateCcw,
  Upload,
} from "lucide-react";
import { Modal } from "../Modal";
import { ModelTransfer } from "./ModelTransfer";
import { Ended, failure, send } from "./client";
import {
  apiKey,
  apiKind,
  modeLabel,
  operationPath,
  type ApiKind,
  modelList,
  modelName,
  modelTest,
  normalizeBase,
  preferences,
  type ModelChoice,
  type Preferences,
} from "./settings";

type Props = {
  close: () => void;
  saved: (config: Preferences, imported?: boolean) => void;
};
type Action = "list_models" | "test_model" | "save_settings" | "reset_settings";
type Key = Exclude<ModelChoice, { kind: "ollama" }>["key"];
type KeyDraft = { secret: string; remove: boolean; keep: boolean };
const keyHint = {
  none: "免密服务可留空",
  environment: "留空沿用环境配置中的密钥",
  protected: "已加密保存，留空沿用",
  temporary: "本次运行有效，留空沿用",
  missing: "密钥已失效，请重新填写或移除",
} as const;

export function ModelSettings({ close, saved }: Props) {
  const [initial, setInitial] = useState<Preferences>();
  const [loadError, setLoadError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const reader = new AbortController();
    setLoadError("");
    send({ action: "get_settings" }, reader.signal)
      .then((data) => {
        if (!reader.signal.aborted) setInitial(preferences.parse(data));
      })
      .catch((error) => {
        if (!reader.signal.aborted) setLoadError(failure(error));
      });
    return () => {
      reader.abort();
    };
  }, [attempt]);

  if (!initial)
    return (
      <Modal title={msg("模型设置")} close={close}>
        {loadError ? (
          <div className="aiForm">
            <span className="aiMessage" role="alert">
              {loadError}
            </span>
            <button className="btn" onClick={() => retry(attempt + 1)}>
              {msg("重新读取")}
            </button>
          </div>
        ) : (
          <span role="status">{msg("正在读取模型设置…")}</span>
        )}
      </Modal>
    );

  return <SettingsForm initial={initial} close={close} saved={saved} />;
}

function SettingsForm({
  initial,
  close,
  saved,
}: Props & { initial: Preferences }) {
  const [source, setSource] = useState<Preferences["kind"]>(initial.kind);
  const [transfer, setTransfer] = useState<"import" | "export">();
  const [fields, setFields] = useState({
    ollama: initial.ollama,
    compatible: initial.compatible,
    responses: initial.responses,
    anthropic: initial.anthropic,
  });
  const [models, setModels] = useState<string[]>([]);
  const [manual, setManual] = useState(false);
  const [keys, setKeys] = useState<Partial<Record<ApiKind, KeyDraft>>>({});
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<Action>();
  const pending = useRef<AbortController | null>(null);
  const saving = busy === "save_settings" || busy === "reset_settings";
  useEffect(() => () => pending.current?.abort(), []);

  const local = source === "ollama";
  const { base: address, model: id } = fields[source];
  const mode = local ? "compatible" : source;
  const api = initial[mode];
  const { secret, remove, keep } = keys[mode] ?? {
    secret: "",
    remove: false,
    keep: initial.canRemember,
  };
  function updateKey(changes: Partial<KeyDraft>) {
    setKeys({ ...keys, [mode]: { secret, remove, keep, ...changes } });
  }
  const sameBase = normalizeBase(address) === api.base;
  const hasKey = sameBase && api.key !== "none";
  const showList = models.length > 0 && !manual;

  function update(field: "base" | "model", value: string) {
    setFields({ ...fields, [source]: { ...fields[source], [field]: value } });
    if (field === "base" && !local) {
      updateKey({ secret: "", remove: false });
    }
    clearStatus(field === "base");
  }
  function clearStatus(resetList = false) {
    setResult("");
    setError("");
    if (resetList) {
      setModels([]);
      setManual(false);
    }
  }
  function switchTo(next: Preferences["kind"]) {
    if (source === next) return;
    setSource(next);
    clearStatus(true);
  }
  async function run(action: Action) {
    if (pending.current) return;
    const { revision } = initial;
    const root = normalizeBase(address, local);
    const name = id.trim();
    const value = local ? "" : secret.trim();
    clearStatus();
    if (action === "reset_settings") {
      if (
        !confirm(
          msg("清除所有接口的本机设置和已保存的密钥，恢复环境配置或默认 Ollama？"),
        )
      )
        return;
    } else {
      if (!root)
        return setError(
          local
            ? msg("请填写本机 Ollama 地址，只需协议、主机和端口。")
            : msg("请填写完整的 API 根地址。外部接口需用 HTTPS，不能包含用户名、密码或查询参数。"),
        );
      if (
        !local &&
        /\/(?:chat\/completions|responses|messages|models)$/i.test(root)
      )
        return setError(
          msg("请填写 API 根地址，Matchstamp 会自动添加 {0}。", operationPath[mode]),
        );
      if (!local && value && !apiKey.safeParse(value).success)
        return setError(msg("请检查密钥，不要包含空格或 Bearer 前缀。"));
      if (!local && hasKey && !remove && !value && api.key === "missing")
        return setError(msg(keyHint.missing));
      if (
        action !== "list_models" &&
        (!local || name) &&
        !modelName.safeParse(name).success
      )
        return setError(msg("请选择模型或填写不含空格的模型 ID。"));
    }
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy(action);
    try {
      if (action === "reset_settings") {
        const data = await send({ action, revision }, signal);
        if (!signal.aborted) saved(preferences.parse(data));
        return;
      }
      const key: Key = value
        ? { action: "replace", value, remember: keep }
        : { action: hasKey && !remove ? "keep" : "clear" };
      const target = local
        ? { kind: "ollama" as const, base: root! }
        : { kind: mode, base: root!, key };
      if (action === "list_models") {
        const data = await send({ action, revision, choice: target }, signal);
        if (signal.aborted) return;
        const list = modelList.parse(data).models;
        setModels(list);
        setManual(false);
        if (!list.length)
          setError(
            local
              ? msg("未找到已下载的本机模型。")
              : msg("接口未列出模型，可手动填写模型 ID。"),
          );
        return;
      }
      const choice: ModelChoice =
        target.kind === "ollama"
          ? { ...target, model: name }
          : { ...target, model: name, vision: fields[mode].vision };
      const data = await send({ action, revision, choice }, signal);
      if (signal.aborted) return;
      if (action === "save_settings") saved(preferences.parse(data));
      else {
        const test = modelTest.parse(data);
        setResult(
          msg("{0} 已响应", test.model) +
            (local ? (test.vision ? msg(" · 支持画面") : msg(" · 仅文字")) : ""),
        );
      }
    } catch (e) {
      if (signal.aborted) return;
      setError(failure(e));
      setStale(e instanceof Ended);
    } finally {
      pending.current = null;
      if (!signal.aborted) setBusy(undefined);
    }
  }
  if (transfer)
    return (
      <ModelTransfer
        initial={initial}
        exporting={transfer === "export"}
        back={() => setTransfer(undefined)}
        imported={(config) => saved(config, true)}
      />
    );
  return (
    <Modal
      title={msg("模型设置")}
      close={() => {
        if (!saving) close();
      }}
    >
      <div className="aiForm aiSettings">
        <fieldset className="aiForm" disabled={!!busy || stale}>
          <div className="aiSettingsTools">
            <small>
              {!initial.revision && initial.environment ? msg("环境配置 · ") : ""}
              {msg("所有档案共用")}
            </small>
            <button className="aiLink" onClick={() => setTransfer("import")}>
              <Upload size={14} aria-hidden />
              {msg("导入配置")}
            </button>
            <button
              className="aiLink"
              onClick={() => setTransfer("export")}
              disabled={!initial.revision}
              title={
                initial.revision ? msg("导出上次保存的配置") : msg("请先保存模型配置")
              }
            >
              <Download size={14} aria-hidden />
              {msg("导出配置")}
            </button>
          </div>
          <div className="aiProviders" role="group" aria-label={msg("接口模式")}>
            {apiKind.options.map((kind) => (
              <button
                key={kind}
                aria-pressed={kind === mode}
                onClick={() => switchTo(kind)}
              >
                {modeLabel[kind]}
              </button>
            ))}
          </div>
          <div className="aiField">
            <div className="row between">
              <label htmlFor="ai-base">
                {local ? msg("Ollama 服务地址") : msg("接口地址")}
              </label>
              {mode === "compatible" && (
                <button
                  className="aiLink"
                  onClick={() => switchTo(local ? "compatible" : "ollama")}
                >
                  <Monitor size={14} aria-hidden />
                  {local ? msg("填写 API 地址") : msg("本机 Ollama")}
                </button>
              )}
            </div>
            <input
              id="ai-base"
              type="url"
              spellCheck={false}
              autoComplete="off"
              placeholder={
                local
                  ? undefined
                  : [
                      "https:",
                      "",
                      mode === "anthropic"
                        ? "api.anthropic.com"
                        : "api.openai.com",
                      "v1",
                    ].join("/")
              }
              value={address}
              maxLength={1024}
              onChange={(e) => update("base", e.target.value)}
            />
            {!local && (
              <small>
                {msg("保留版本路径，Matchstamp 会自动添加")} <code>{operationPath[mode]}</code>
                {getLanguage() === "en" ? "." : "。"}
              </small>
            )}
          </div>
          {!local && (
            <div className="aiField">
              <div className="row between">
                <label htmlFor="ai-secret">{msg("API 密钥")}</label>
                {hasKey && !secret && (
                  <button
                    className="aiLink"
                    onClick={() => {
                      updateKey({ remove: !remove });
                      clearStatus(true);
                    }}
                  >
                    {remove ? msg("撤销移除") : msg("移除密钥")}
                  </button>
                )}
              </div>
              <input
                id="ai-secret"
                type="password"
                autoComplete="new-password"
                maxLength={4096}
                placeholder={
                  remove ? msg("保存后移除") : msg(keyHint[hasKey ? api.key : "none"])
                }
                value={secret}
                onChange={(e) => {
                  updateKey({ secret: e.target.value, remove: false });
                  clearStatus(true);
                }}
              />
              {secret ? (
                initial.canRemember ? (
                  <label className="aiCheck">
                    <input
                      type="checkbox"
                      checked={keep}
                      onChange={() => updateKey({ keep: !keep })}
                    />
                    {msg("记住密钥")}
                    {keep
                      ? msg("（当前 Windows 用户加密保存）")
                      : msg("（仅本次运行有效）")}
                  </label>
                ) : (
                  <small>{msg("密钥仅在本次运行时有效。")}</small>
                )
              ) : (
                !sameBase &&
                api.key !== "none" && (
                  <small>{msg("地址已变化，原密钥不会发送到新接口。")}</small>
                )
              )}
            </div>
          )}
          <div className="aiField">
            <div className="row between">
              <label htmlFor="ai-model">
                {showList ? msg("选择模型") : msg("模型 ID")}
              </label>
              {models.length > 0 && (
                <button className="aiLink" onClick={() => setManual(!manual)}>
                  {showList ? msg("手动输入") : msg("从列表选择")}
                </button>
              )}
            </div>
            <div className="row">
              {showList ? (
                <select
                  id="ai-model"
                  value={id}
                  onChange={(e) => update("model", e.target.value)}
                >
                  <option value="">
                    {local ? msg("自动选择本机模型") : msg("请选择模型")}
                  </option>
                  {id && !models.includes(id) && (
                    <option value={id}>{msg("{0}（手动指定）", id)}</option>
                  )}
                  {models.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              ) : (
                <input
                  id="ai-model"
                  value={id}
                  maxLength={128}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={
                    local ? msg("留空自动选择") : msg("手动填写或获取模型列表")
                  }
                  onChange={(e) => update("model", e.target.value)}
                />
              )}
              <button className="btn" onClick={() => run("list_models")}>
                <RefreshCw size={14} aria-hidden />
                {busy === "list_models" ? msg("获取中…") : msg("获取模型")}
              </button>
            </div>
            {local ? (
              <small>{msg("仅列出本机已下载的模型，连接时检测画面支持。")}</small>
            ) : (
              <label className="aiCheck">
                <input
                  type="checkbox"
                  checked={fields[mode].vision}
                  onChange={(e) => {
                    setFields({
                      ...fields,
                      [mode]: {
                        ...fields[mode],
                        vision: e.target.checked,
                      },
                    });
                    clearStatus();
                  }}
                />
                {msg("允许附带图片和录像静帧")}
              </label>
            )}
          </div>
        </fieldset>
        <div className="aiProbe">
          {busy && !saving ? (
            <button
              className="btn"
              onClick={() => {
                pending.current?.abort();
                setBusy(undefined);
              }}
            >
              {msg("取消请求")}
            </button>
          ) : (
            <button
              className="btn"
              disabled={saving || stale}
              onClick={() => run("test_model")}
            >
              {msg("测试模型")}
            </button>
          )}
          {error ? (
            <span className="aiMessage" role="alert">
              {error}
            </span>
          ) : result ? (
            <span role="status" className="aiSuccess">
              <CircleCheck size={15} aria-hidden />
              {result}
            </span>
          ) : (
            <small role="status">
              {busy === "test_model"
                ? msg("正在等待模型回复…")
                : busy === "list_models"
                  ? msg("正在获取模型列表…")
                  : local
                    ? msg("测试只发送一条短消息，不含档案资料。")
                    : msg("测试只发送一条短消息，服务商可能计费。")}
            </small>
          )}
        </div>
        <div className="aiButtons">
          {initial.revision && (
            <button
              className="aiLink"
              disabled={!!busy || stale}
              onClick={() => run("reset_settings")}
            >
              <RotateCcw size={14} aria-hidden />
              {msg("恢复默认")}
            </button>
          )}
          <button className="btn" disabled={saving} onClick={close}>
            {msg("取消")}
          </button>
          <button
            className="btn primary"
            disabled={!!busy || stale}
            onClick={() => run("save_settings")}
          >
            {saving ? msg("正在保存…") : msg("保存配置")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

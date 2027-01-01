import { listSeparator, msg } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { Download, LockKeyhole, Upload } from "lucide-react";
import { Modal } from "../Modal";
import { download } from "../core";
import { failure, send } from "./client";
import {
  apiKind,
  modeLabel,
  preferences,
  sourceKind,
  type Preferences,
} from "./settings";
import {
  fileLimit,
  passphrase,
  previewSettings,
  settingsFile,
  type PreviewSettings,
  type SettingsFile,
} from "./transfer";

function Preview({ data }: { data: PreviewSettings }) {
  return (
    <div className="aiImportList">
      {sourceKind.options.map((kind) => {
        const row = data.settings[kind];
        if (!row) return null;
        const key =
          kind === "ollama"
            ? ""
            : data.included.includes(kind)
              ? msg("导入密钥")
              : data.retained.includes(kind)
                ? msg("保留本机密钥")
                : data.removed.includes(kind)
                  ? msg("将移除旧密钥")
                  : msg("无密钥");
        return (
          <div key={kind}>
            <b>
              {modeLabel[kind]}
              {kind === data.settings.kind && msg(" · 启用")}
            </b>
            <span>
              {row.model || msg("自动选择")}
              {key && " · " + key}
            </span>
            <small>{row.base}</small>
          </div>
        );
      })}
    </div>
  );
}

type Props = {
  exporting: boolean;
  initial: Preferences;
  back: () => void;
  imported: (config: Preferences) => void;
};

export function ModelTransfer({ exporting, initial, back, imported }: Props) {
  const [include, setInclude] = useState(false);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [file, setFile] = useState<SettingsFile>();
  const [preview, setPreview] = useState<PreviewSettings>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const { revision } = initial;
  const modes = apiKind.options.filter(
    (kind) => initial[kind].key === "protected",
  );
  const locked = exporting ? include : file?.encrypted;
  const applying = busy && !!preview;

  async function select(input?: File) {
    if (!input) return;
    setPassword("");
    setFile(undefined);
    setPreview(undefined);
    setError("");
    if (input.size > fileLimit)
      return setError(msg("配置文件过大，请选择 Matchstamp 导出的模型配置。"));
    setBusy(true);
    try {
      setFile(settingsFile.parse(JSON.parse(await input.text())));
    } catch {
      setError(msg("无法识别文件，请选择 Matchstamp 导出的模型配置。"));
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    if (busy) return;
    if (locked && !passphrase.safeParse(password).success)
      return setError(msg("请输入至少 12 个字符的口令。"));
    if (exporting && include && password !== repeat)
      return setError(msg("两次输入的口令不一致。"));
    const request = new AbortController();
    const { signal } = request;
    controller.current = request;
    setBusy(true);
    setError("");
    try {
      if (exporting) {
        const result = settingsFile.parse(
          await send(
            {
              action: "export_settings",
              revision,
              options: include
                ? { includeKeys: true, password }
                : { includeKeys: false },
            },
            signal,
          ),
        );
        if (signal.aborted) return;
        if (result.encrypted !== include) throw new Error();
        download(
          include ? msg("Matchstamp-模型配置-加密.json") : msg("Matchstamp-模型配置.json"),
          JSON.stringify(result, null, 2),
        );
        setPassword("");
        setRepeat("");
        setDone(true);
      } else if (file) {
        const data = await send(
          {
            action: preview ? "import_settings" : "preview_settings",
            file,
            revision,
            password: file.encrypted ? password : undefined,
          },
          signal,
        );
        if (signal.aborted) return;
        if (preview) imported(preferences.parse(data));
        else setPreview(previewSettings.parse(data));
      }
    } catch (e) {
      if (!signal.aborted) setError(failure(e));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <Modal
      title={exporting ? msg("导出模型配置") : msg("导入模型配置")}
      close={() => {
        if (!applying) back();
      }}
    >
      <div className="aiSettings aiForm">
        {done ? (
          <span className="aiSuccess" role="status">
            {include
              ? msg("已导出加密文件，恢复时需要此口令。")
              : msg("已导出配置，文件不含密钥。")}
          </span>
        ) : (
          <>
            <fieldset className="aiForm" disabled={busy}>
              {exporting ? (
                <>
                  <small>
                    {msg("只导出已保存的接口和模型。未保存的修改、环境配置和临时密钥不会导出。")}
                  </small>
                  <label className="aiCheck">
                    <input
                      type="checkbox"
                      disabled={!modes.length}
                      checked={include}
                      onChange={(e) => {
                        setInclude(e.target.checked);
                        setPassword("");
                        setRepeat("");
                        setError("");
                      }}
                    />
                    {msg("包含密钥")}
                  </label>
                  {modes.length ? (
                    include && (
                      <small>
                        <LockKeyhole size={14} aria-hidden />{" "}
                        {msg(
                          "将加密导出 {0} 的密钥。口令无法找回。",
                          modes.map((k) => modeLabel[k]).join(listSeparator()),
                        )}
                      </small>
                    )
                  ) : (
                    <small>{msg("当前没有加密保存在本机的密钥。")}</small>
                  )}
                </>
              ) : (
                <>
                  <label className="aiField">
                    {msg("配置文件")}
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => select(e.target.files?.[0])}
                    />
                  </label>
                  {preview && (
                    <>
                      <Preview data={preview} />
                      <small>
                        {msg("请核对数据将发往的接口。导入会更新以上配置并结束旧连接，其他模式不变。")}
                      </small>
                    </>
                  )}
                </>
              )}
              {locked && !preview && (
                <label className="aiField">
                  {exporting ? msg("设置导出口令") : msg("导入口令")}
                  <input
                    type="password"
                    autoComplete="new-password"
                    maxLength={256}
                    placeholder={
                      exporting ? msg("至少 12 个字符") : msg("输入导出时设置的口令")
                    }
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError("");
                    }}
                  />
                </label>
              )}
              {exporting && include && (
                <label className="aiField">
                  {msg("确认口令")}
                  <input
                    type="password"
                    autoComplete="new-password"
                    maxLength={256}
                    value={repeat}
                    onChange={(e) => {
                      setRepeat(e.target.value);
                      setError("");
                    }}
                  />
                </label>
              )}
            </fieldset>
            {error && (
              <span className="aiMessage" role="alert">
                {error}
              </span>
            )}
          </>
        )}
        <div className="aiButtons">
          <button className="btn" onClick={back} disabled={applying}>
            {msg("返回模型设置")}
          </button>
          {!done && (
            <button
              className="btn primary"
              disabled={busy || (!exporting && !file)}
              onClick={run}
            >
              {exporting ? (
                <Download size={15} aria-hidden />
              ) : (
                <Upload size={15} aria-hidden />
              )}
              {busy
                ? msg("处理中…")
                : exporting
                  ? msg("下载配置")
                  : preview
                    ? msg("确认导入")
                    : msg("预览配置")}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

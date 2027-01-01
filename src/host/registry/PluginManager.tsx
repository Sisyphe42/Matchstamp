import { diagnostic, listSeparator, msg, serviceError, type Message } from "../../i18n";
import { useEffect, useRef, useState } from "react";
import {
  Download,
  FolderSync,
  Globe,
  Gamepad2,
  Plus,
  Puzzle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { Modal } from "../../Modal";
import { catalog, checkCatalogUpdate } from "./catalog";
import { PluginUpdateAction } from "./PluginUpdateAction";
import { checkHostCompatibility } from "./compatibility";
import type { Vault } from "../../storage";
import {
  approvalSignature,
  commitInstall,
  directorySnapshotStamp,
  previewFromCatalog,
  previewFromDirectoryHandle,
  previewFromFile,
  previewFromUrl,
  requiresSourceTrust,
  syncFromLocalDir,
  type DirectoryHandleLike,
  type InstallPreview,
  type PreparedInstall,
} from "./installers";
import type { PluginInstallSource } from "./store";
import "./pluginManager.css";

export type ManagedPluginEntry = {
  id: string;
  apiVersion: number;
  name: string;
  version: string;
  runtime: "module" | "sandbox";
  source: PluginInstallSource;
  sha256?: string;
  sourceUrl?: string;
  loadError?: string;
};

const SOURCE_LABELS: Record<PluginInstallSource, Message> = {
  builtin: "预装",
  catalog: "发行版",
  upload: "本地上传",
  "dev-sync": "目录同步",
  url: "URL 下载",
};

const permissionNames = new Map<string, Message>([
  ["records:read", "读取对局"],
  ["records:write", "写入对局"],
  ["collections", "管理记录集"],
  ["video:scan", "扫描录像"],
  ["network", "访问网络"],
  ["credentials", "使用凭证"],
  ["state:write", "保存插件设置"],
]);

function describePermissions(permissions: string[]) {
  return permissions.map((id) => {
    const name = permissionNames.get(id);
    return name ? msg(name) : id;
  }).join(listSeparator());
}

type Props = {
  getVault: () => Vault;
  onCreateGame?: () => void;
  entries: ManagedPluginEntry[];
  localServer: boolean;
  webMode: boolean;
  mutateVault: (change: (draft: Vault) => void) => void;
  onInstalled: (prepared: PreparedInstall) => Promise<void> | void;
  onRollback?: () => Promise<void> | void;
  onRemove: (entry: ManagedPluginEntry) => Promise<void> | void;
  notify: (message: string) => void;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KiB";
  return (bytes / (1024 * 1024)).toFixed(2) + " MiB";
}

export function PluginManager({
  getVault,
  onCreateGame,
  entries,
  localServer,
  webMode,
  mutateVault,
  onInstalled,
  onRollback,
  onRemove,
  notify,
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const [preview, setPreview] = useState<InstallPreview>();
  const [riskAccepted, setRiskAccepted] = useState(false);
  const needsTrust = preview && requiresSourceTrust(preview);
  const [localDir, setLocalDir] = useState("");
  const [pluginUrl, setPluginUrl] = useState("");
  const [dirHandle, setDirHandle] = useState<DirectoryHandleLike>();
  const [watching, setWatching] = useState(false);
  const lastStamp = useRef("");
  const watchGenRef = useRef(0);
  const dirHandleTokenRef = useRef(0);
  const approvedDevRef = useRef<{
    pluginId: string;
    signature: string;
    dirIdentity: string;
    dirHandle?: DirectoryHandleLike;
  } | null>(null);
  const canPickDirectory =
    typeof window !== "undefined" &&
    "showDirectoryPicker" in window &&
    typeof (window as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      "function";
  const onlineDownload = localServer || webMode;
  const available = localServer || import.meta.env.MODE === "browser"
    ? catalog.filter(
        (item) =>
          !entries.some(
            (entry) =>
              entry.id === item.id &&
              !entry.loadError,
          ),
      )
    : [];

  const normalizeDirPath = (raw: string) =>
    "path:" + raw.trim().replaceAll("\\", "/").replace(/\/+$/, "");
  const currentDirIdentity = () =>
    dirHandle
      ? `handle:${dirHandleTokenRef.current}:${dirHandle.name}`
      : localDir.trim()
        ? normalizeDirPath(localDir)
        : "";
  const invalidateDevWatch = (stopWatching = false) => {
    watchGenRef.current++;
    approvedDevRef.current = null;
    lastStamp.current = "";
    if (stopWatching) setWatching(false);
  };

  const installWithRollback = (
    candidate: InstallPreview,
    preservePermissions: boolean,
    sourceTrusted: boolean,
  ) =>
    commitInstall(candidate, mutateVault, {
      getVault,
      localServer,
      preservePermissions,
      sourceTrusted,
      onInstalled,
      onRollback,
    });

  useEffect(() => {
    if (!watching) {
      watchGenRef.current++;
      return;
    }
    if (!dirHandle && !(localServer && localDir.trim())) return;
    let cancelled = false;
    const gen = watchGenRef.current;
    const dirId = currentDirIdentity();
    const timer = window.setInterval(async () => {
      if (cancelled || gen !== watchGenRef.current || busy || preview) return;
      try {
        let candidate: InstallPreview | undefined;
        let nextStamp = "";
        if (dirHandle) {
          const next = await directorySnapshotStamp(dirHandle);
          if (cancelled || gen !== watchGenRef.current) return;
          if (next && next !== lastStamp.current) {
            nextStamp = next;
            candidate = await previewFromDirectoryHandle(dirHandle);
          }
        } else if (localServer && localDir.trim()) {
          const synced = await syncFromLocalDir(localDir);
          if (cancelled || gen !== watchGenRef.current) return;
          if (synced.mtimeHash && synced.mtimeHash !== lastStamp.current) {
            nextStamp = synced.mtimeHash;
            candidate = synced;
          }
        }
        if (!candidate || cancelled || gen !== watchGenRef.current) return;
        checkHostCompatibility(candidate.manifest, getVault());
        const approved = approvedDevRef.current;
        const sig = approvalSignature(candidate.manifest, dirId);
        const handleMatches = !dirHandle || approved?.dirHandle === dirHandle;
        if (
          !approved ||
          !handleMatches ||
          approved.dirIdentity !== dirId ||
          sig !== approved.signature
        ) {
          setRiskAccepted(false);
          setPreview(candidate);
          setMessage({
            text: msg("插件目录、权限、兼容范围、运行模式或标识已变更，请重新审查并确认安装"),
          });
          return;
        }
        lastStamp.current = nextStamp;
        await installWithRollback(candidate, true, true);
        if (!cancelled && gen === watchGenRef.current) {
          setMessage({ text: msg("已热更新 {0}", candidate.manifest.name) });
        }
      } catch (error) {
        if (!cancelled && gen === watchGenRef.current) {
          setMessage({
            text: error instanceof Error ? error.message : diagnostic("目录监测失败"),
            error: true,
          });
        }
      }
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [watching, dirHandle, localServer, localDir, busy, preview]);

  async function runPreview(
    task: () => Promise<InstallPreview>,
    catalogId?: string,
  ) {
    setBusy(true);
    setDownloading(catalogId);
    setMessage(undefined);
    try {
      const result = await task();
      checkHostCompatibility(result.manifest, getVault());
      setRiskAccepted(false);
      setPreview(result);
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : diagnostic("插件包读取失败"),
        error: true,
      });
    } finally {
      setDownloading(undefined);
      setBusy(false);
    }
  }

  async function handleConfirmInstall() {
    if (!preview) return;
    if (needsTrust && !riskAccepted) return;
    setBusy(true);
    try {
      const dirId =
        preview.source === "dev-sync" ? currentDirIdentity() : undefined;
      const record = await installWithRollback(preview, false, riskAccepted);
      if (preview.source === "url") setPluginUrl("");
      if (preview.source === "dev-sync" && dirId) {
        approvedDevRef.current = {
          pluginId: record.id,
          signature: approvalSignature(preview.manifest, dirId),
          dirIdentity: dirId,
          ...(dirHandle ? { dirHandle } : {}),
        };
      } else if (approvedDevRef.current?.pluginId === record.id) {
        invalidateDevWatch(true);
      }
      if (preview.mtimeHash) lastStamp.current = preview.mtimeHash;
      setPreview(undefined);
      const text = preview.update
        ? msg("已更新 {0} 至 v{1}", record.manifest.name, preview.version)
        : msg("已安装插件 {0}", record.manifest.name);
      setMessage({ text });
      notify(text);
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : diagnostic("安装失败"),
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handlePickDirectory() {
    const picker = (
      window as { showDirectoryPicker?: () => Promise<DirectoryHandleLike> }
    ).showDirectoryPicker;
    if (!picker) return;
    try {
      const handle = await picker();
      invalidateDevWatch(true);
      dirHandleTokenRef.current++;
      setDirHandle(handle);
      await runPreview(() => previewFromDirectoryHandle(handle));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage({
        text: error instanceof Error ? error.message : diagnostic("无法读取目录"),
        error: true,
      });
    }
  }

  async function handleRemove(entry: ManagedPluginEntry) {
    const warning =
      entry.source === "builtin"
        ? msg(
            "确认移除预装插件「{0}」？移除后该插件将从界面彻底隐藏，仅能通过外部 .mspkg 插件包、开发目录同步或 URL 重新安装。该游戏现有档案和记录会安全保留。",
            entry.name,
          )
        : msg("确认移除插件「{0}」？现有档案数据会保留。", entry.name);
    if (!confirm(warning)) return;
    invalidateDevWatch(true);
    setBusy(true);
    setMessage(undefined);
    try {
      await onRemove(entry);
      setMessage({ text: msg("已移除插件 {0}", entry.id) });
      notify(msg("已移除插件 {0}", entry.name));
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : diagnostic("移除失败"),
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="settingsGroup pluginManagerCard"
      id="runtime-plugins"
      aria-label={msg("插件管理")}
    >
      {!onCreateGame && (
        <h2 className="settingsGroupTitle">
          <Puzzle size={15} aria-hidden="true" />
          {msg("插件管理")}
        </h2>
      )}
      <div className="settingsCard">
        {available.map((item) => (
          <div
            className="settingRow catalogItem"
            key={item.id}
            data-catalog-entry={item.id}
          >
            <Gamepad2 size={24} aria-hidden="true" />
            <div className="settingInfo">
              <b>{item.name}</b>
              <small>
                {msg("安装适用于此软件的最新兼容版本")}
              </small>
            </div>
            <button
              type="button"
              className="btn primary catalogInstall"
              disabled={busy}
              aria-busy={downloading === item.id}
              aria-label={msg("下载并安装 {0}", item.name)}
              onClick={() =>
                void runPreview(async () => {
                  const offer = await checkCatalogUpdate(item);
                  return previewFromCatalog(offer, offer.published);
                }, item.id)
              }
            >
              <Download size={16} aria-hidden="true" />
              {downloading === item.id ? msg("下载校验中") : msg("下载并安装")}
            </button>
          </div>
        ))}
        {onCreateGame && (
          <div className="settingRow catalogItem">
            <Plus size={24} aria-hidden="true" />
            <div className="settingInfo">
              <b>{msg("自建游戏")}</b>
              <small>{msg("直接手记对局、关联录像和复盘。")}</small>
            </div>
            <button
              className={available.length ? "btn" : "btn primary"}
              disabled={busy}
              onClick={onCreateGame}
            >
              {msg("添加游戏")}
            </button>
          </div>
        )}
        {!onCreateGame && !available.length && entries.length === 0 ? (
          <div className="settingRow">
            <div className="settingInfo">
              <b>{msg("当前没有已安装插件")}</b>
              <small>
                {msg("可通过下方上传 .mspkg 包、目录同步或 HTTPS 链接安装。")}
              </small>
            </div>
          </div>
        ) : (
          entries.map((entry) => (
            <div
              className="settingRow"
              key={entry.source + ":" + entry.id}
              data-plugin-entry={entry.id}
            >
              <div className="settingInfo">
                <b className="pluginMetaLine">
                  <span>{entry.name}</span>
                  <span className="pluginBadge">
                    {webMode && entry.source === "builtin"
                      ? msg("预装 · 随网站更新")
                      : msg(SOURCE_LABELS[entry.source])}
                  </span>
                  <span className="pluginBadge muted">
                    {entry.runtime === "module" ? msg("模块级 v3") : msg("沙箱")}
                  </span>
                  {entry.loadError && (
                    <span className="pluginBadge" role="alert">
                      {msg("加载失败")}
                    </span>
                  )}
                </b>
                <small>
                  {entry.id} · v{entry.version}
                  {entry.sha256
                    ? ` · SHA-256 ${entry.sha256.slice(0, 12)}`
                    : ""}
                  {entry.loadError ? ` · ${serviceError(entry.loadError)}` : ""}
                </small>
              </div>
              <div className="settingActions">
                {entry.apiVersion === 3 &&
                  entry.source !== "builtin" &&
                  entry.source !== "dev-sync" && (
                    <PluginUpdateAction
                      target={entry}
                      busy={busy}
                      localServer={localServer}
                      webMode={webMode}
                      setBusy={setBusy}
                      onReview={(next) => {
                        checkHostCompatibility(next.manifest, getVault());
                        setRiskAccepted(false);
                        setPreview(next);
                      }}
                      onNotice={(text, error) => {
                        if (text && !error && !onCreateGame) notify(text);
                        else setMessage(text ? { text, error } : undefined);
                      }}
                    />
                  )}
                <button
                  type="button"
                  className="btn settingBtn danger"
                  disabled={busy}
                  aria-label={msg("移除插件 {0}", entry.name)}
                  onClick={() => void handleRemove(entry)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  {msg("移除")}
                </button>
              </div>
            </div>
          ))
        )}

        <div className="settingRow pluginUpload">
          <div className="settingInfo">
            <b>{onCreateGame ? msg("已有 .mspkg 文件") : msg("本地上传 .mspkg")}</b>
            {!onCreateGame && (
              <small>
                {msg("选择 .mspkg 后自动校验包内文件和兼容性。")}
              </small>
            )}
          </div>
          <div className="settingControl">
            <input
              ref={fileInput}
              hidden
              type="file"
              accept=".mspkg"
              aria-label={msg("选择 .mspkg 插件包")}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void runPreview(() => previewFromFile(file));
              }}
            />
            <button
              type="button"
              className="btn settingBtn"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <Upload size={14} aria-hidden="true" />
              {msg("上传插件包")}
            </button>
          </div>
        </div>

        {onCreateGame && (
          <button
            className="moreInstallOptions"
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? msg("收起其他安装方式") : msg("其他安装方式")}
          </button>
        )}
        {(!onCreateGame || expanded) && (
          <>
            <div className="settingRow stackRow">
              <div className="settingInfo">
                <b>{msg("开发目录同步")}</b>
                <small>
                  {localServer
                    ? msg("可填写本机插件目录路径或选择浏览器目录，修改后可自动热更新。")
                    : canPickDirectory
                      ? msg("选择包含 plugin.json 的本机目录并校验打包，支持变更监测。")
                      : msg("当前浏览器不支持直接选择目录，请使用本机版或上传 .mspkg。")}
                </small>
              </div>
              <div className="pluginInstallGrid">
                {localServer && (
                  <div className="pluginInlineForm">
                    <input
                      type="text"
                      aria-label={msg("本机插件目录路径")}
                      placeholder={msg("例如 D:\\plugins\\my-game")}
                      value={localDir}
                      onChange={(e) => {
                        invalidateDevWatch(true);
                        setLocalDir(e.target.value);
                      }}
                    />
                    <button
                      type="button"
                      className="btn settingBtn"
                      disabled={busy || !localDir.trim()}
                      onClick={() =>
                        void runPreview(() => syncFromLocalDir(localDir))
                      }
                    >
                      <FolderSync size={14} aria-hidden="true" />
                      {msg("同步目录")}
                    </button>
                  </div>
                )}
                <div className="pluginInlineForm">
                  {canPickDirectory && (
                    <button
                      type="button"
                      className="btn settingBtn"
                      disabled={busy}
                      onClick={() => void handlePickDirectory()}
                    >
                      <FolderSync size={14} aria-hidden="true" />
                      {dirHandle ? msg("重选目录 ({0})", dirHandle.name) : msg("选择目录")}
                    </button>
                  )}
                  {(dirHandle || (localServer && localDir.trim())) && (
                    <>
                      <button
                        type="button"
                        className="btn settingBtn"
                        disabled={busy}
                        onClick={() =>
                          void runPreview(() =>
                            dirHandle
                              ? previewFromDirectoryHandle(dirHandle)
                              : syncFromLocalDir(localDir),
                          )
                        }
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                        {msg("重新校验")}
                      </button>
                      <label className="settingToggleLabel">
                        <input
                          type="checkbox"
                          className="settingToggleInput"
                          checked={watching}
                          onChange={(e) => {
                            if (!e.target.checked) watchGenRef.current++;
                            setWatching(e.target.checked);
                          }}
                        />
                        <span>{msg("自动监测变更")}</span>
                      </label>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="settingRow stackRow">
              <div className="settingInfo">
                <b>{msg("URL 网络下载")}</b>
                <small>
                  {onlineDownload
                    ? msg("仅支持 HTTPS 插件包直链。下载时不发送 Cookie，完成后自动校验。")
                    : msg("离线单文件版已禁用网络下载，请使用本地上传 .mspkg。")}
                </small>
              </div>
              <div className="pluginInlineForm">
                <input
                  type="url"
                  aria-label={msg("插件包 HTTPS 链接")}
                  placeholder={msg("输入 .mspkg 下载地址")}
                  disabled={!onlineDownload || busy}
                  value={pluginUrl}
                  onChange={(e) => setPluginUrl(e.target.value)}
                />
                <button
                  type="button"
                  className="btn settingBtn"
                  disabled={!onlineDownload || busy || !pluginUrl.trim()}
                  onClick={() =>
                    void runPreview(() =>
                      previewFromUrl(pluginUrl, { localServer, webMode }),
                    )
                  }
                >
                  <Globe size={14} aria-hidden="true" />
                  {msg("拉取并校验")}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {message && !preview && (message.error || watching || onCreateGame) && (
        <button
          type="button"
          className="toast pluginManagerNotice"
          onClick={() => setMessage(undefined)}
        >
          <span role={message.error ? "alert" : "status"}>{message.error ? serviceError(message.text) : message.text}</span>
        </button>
      )}
      {preview && (
        <Modal
          title={preview.update ? msg("审查插件更新") : msg("审查并安装插件")}
          locked={busy}
          close={() => {
            if (!busy) setPreview(undefined);
          }}
        >
          <div className="pluginReviewBox">
            {preview.verification === "integrity" ? (
              <p className="pluginIntegrity">
                {msg("文件完整性和兼容性检查通过。无法验证发布者身份。")}
              </p>
            ) : (
              <p className="catalogVerified">
                <ShieldCheck size={16} aria-hidden="true" />
                {preview.verification === "release"
                  ? msg("已核对正式发行包，完整性和兼容性已验证。")
                  : msg("与软件内置清单一致，完整性和兼容性已验证。")}
              </p>
            )}
            <dl className="pluginReviewMeta">
              <dt>{msg("名称")}</dt>
              <dd>{preview.manifest.name}</dd>
              <dt>{msg("版本")}</dt>
              <dd>
                {preview.update && `v${preview.update.version} → v`}
                {preview.version}
              </dd>
              <dt>{msg("运行模式")}</dt>
              <dd>
                {preview.runtime === "module"
                  ? msg("模块级 v3（与宿主同域运行）")
                  : msg("沙箱 iframe")}
              </dd>
              <dt>{msg("兼容范围")}</dt>
              <dd>
                {preview.manifest.compatibility ? (
                  <>
                    Matchstamp ≥ v{preview.manifest.compatibility.minHost}
                    {preview.manifest.compatibility.beforeHost &&
                      msg(" 且 < v{0}", preview.manifest.compatibility.beforeHost)}
                    {msg(
                      " · 档案 v{0}",
                      preview.manifest.compatibility.vaultVersions.join(listSeparator() + "v"),
                    )}
                    {msg(
                      " · 本机设置 v{0}",
                      preview.manifest.compatibility.stateVersion ?? 1,
                    )}
                  </>
                ) : msg("旧版插件未声明 · 仅支持档案 v2 和本机设置 v1")}
              </dd>
              <dt>{msg("来源")}</dt>
              <dd>
                {msg(SOURCE_LABELS[preview.source])}
                {preview.sourceUrl ? ` · ${preview.sourceUrl}` : ""}
              </dd>
              <dt>{msg("权限")}</dt>
              <dd>
                {preview.permissions.length
                  ? describePermissions(preview.permissions)
                  : msg("无额外权限")}
              </dd>
              <dt>{msg("联网域名")}</dt>
              <dd>
                {preview.networkDomains.length
                  ? preview.networkDomains.join(", ")
                  : msg("无")}
              </dd>
            </dl>
            <details className="pluginReviewDetails">
              <summary>{msg("校验详情")}</summary>
              <dl className="pluginReviewMeta">
                <dt>ID</dt>
                <dd>{preview.manifest.id}</dd>
                <dt>{msg("文件 / 大小")}</dt>
                <dd>
                  {msg("{0} 个文件 · {1}", preview.fileCount, formatBytes(preview.totalBytes))}
                </dd>
                {!!preview.permissions.length && (
                  <>
                    <dt>{msg("权限标识")}</dt>
                    <dd>{preview.permissions.join(", ")}</dd>
                  </>
                )}
                <dt>SHA-256</dt>
                <dd>{preview.sha256}</dd>
              </dl>
            </details>

            {entries.some((e) => e.id === preview.manifest.id) && (
              <div className="pluginReviewWarn" role="status">
                {!!preview.update?.addedPermissions.length && (
                  <div>
                    {msg("新增权限　{0}", describePermissions(preview.update.addedPermissions))}
                  </div>
                )}
                {!!preview.update?.addedDomains.length && (
                  <div>
                    {msg("新增联网域名　{0}", preview.update.addedDomains.join(listSeparator()))}
                  </div>
                )}
                <div>
                  {preview.update
                    ? msg("更新保留档案和插件数据，此前授予的数据读取权限将被重置。")
                    : msg("将替换已安装的同 ID 插件（{0}），此前授予的数据读取权限将被重置。", preview.manifest.id)}
                </div>
              </div>
            )}

            {preview.highPrivilege && (
              <div className={needsTrust ? "pluginReviewWarn" : "pluginAccess"} role="note">
                <div>
                  {needsTrust && <ShieldAlert size={15} aria-hidden="true" />}
                  {msg("模块级插件可访问整个应用和本地档案。")}
                </div>
                {needsTrust && (
                  <label>
                    <input
                      type="checkbox"
                      checked={riskAccepted}
                      onChange={(e) => setRiskAccepted(e.target.checked)}
                    />
                    {msg("我信任此来源并允许访问本地档案")}
                  </label>
                )}
              </div>
            )}

            <div className="row wrap">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => setPreview(undefined)}
              >
                {msg("取消")}
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busy || (needsTrust && !riskAccepted)}
                onClick={() => void handleConfirmInstall()}
              >
                {preview.update
                  ? busy
                    ? msg("更新中…")
                    : msg("确认更新")
                  : busy
                    ? msg("安装中…")
                    : msg("确认安装")}
              </button>
            </div>
            <div className="pluginInstallError" role="status">
              {message?.error && (
                <span className="settingError" role="alert">
                  {serviceError(message.text)}
                </span>
              )}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

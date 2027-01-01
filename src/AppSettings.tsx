import { BrowserAccessSettings } from "./BrowserAccessSettings";
import { msg, type Message } from "./i18n";
import { LanguageSelect } from "./i18n/LanguageSelect";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Cable,
  Copy,
  Database,
  Github,
  Info,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type { Vault } from "./storage";
import { gameId, recordCount } from "./games";
import { prefersReducedMotion, type MotionPref } from "./motion";
import { LicenseNotice } from "./LicenseNotice";
import type { ColorMode } from "./colorMode";

if (typeof document !== "undefined") {
  void import("./settings.css");
}

export type RailMode = "pinned" | "compact" | "floating";

const REPO_OWNER = "Sisyphe42";
const REPO_NAME = "Matchstamp";
export const REPO_URL = ["https:", "", "github.com", REPO_OWNER, REPO_NAME].join("/");

export type AppSettingsProps = {
  db: Vault;
  notify: (text: string) => void;
  guides: ReactNode;
  colorMode: ColorMode;
  onChangeColorMode: (mode: ColorMode) => void;
  rail: RailMode;
  onChangeRail: (mode: RailMode) => void;
  motion: MotionPref;
  onChangeMotion: (next: MotionPref) => void;
  onResetUiPrefs: () => void;
  online: boolean;
  themeSwitch: ReactNode;
  artCredits: ReactNode;
  runtime?: ReactNode;
  missingRuntimePlugin?: boolean;
  pluginManager?: ReactNode;
  softwareUpdate?: ReactNode;
};

const COLOR_OPTIONS = [
  { mode: "dark", label: "深色", icon: Moon },
  { mode: "light", label: "浅色", icon: Sun },
  { mode: "system", label: "跟随系统", icon: Monitor },
] as const;

const RAIL_OPTIONS: readonly { mode: RailMode; label: Message }[] = [
  { mode: "pinned", label: "固定展开" },
  { mode: "compact", label: "固定收起" },
  { mode: "floating", label: "悬浮展开" },
];

const MOTION_OPTIONS: readonly { pref: MotionPref; label: Message }[] = [
  { pref: "on", label: "开启" },
  { pref: "off", label: "关闭|motion" },
  { pref: "auto", label: "跟随设备" },
];

function BrowserStorage() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<
    | "checking"
    | "available"
    | "requesting"
    | "granted"
    | "denied"
    | "failed"
    | "unsupported"
  >("checking");
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        if (
          location.protocol !== "https:" ||
          !navigator.storage?.persist ||
          !navigator.storage.persisted
        ) {
          setStatus("unsupported");
          return;
        }
        const granted = await navigator.storage.persisted();
        if (active) setStatus(granted ? "granted" : "available");
      } catch {
        if (active) setStatus("unsupported");
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, []);
  async function request() {
    setStatus("requesting");
    dialog.current?.showModal();
    try {
      setStatus((await navigator.storage.persist()) ? "granted" : "denied");
    } catch {
      setStatus("failed");
    }
  }
  const note = {
    checking: msg("正在检查存储状态…"),
    available: msg("申请持久存储可降低被自动清理的风险。"),
    requesting: msg("正在申请持久存储…"),
    granted: msg("已启用持久存储，手动清理网站数据仍会删除记录。"),
    denied: msg("浏览器未批准持久存储，请定期备份。"),
    failed: msg("申请失败，请检查浏览器是否允许保存网站数据后重试。"),
    unsupported: msg("当前环境无法申请持久存储，请定期备份。"),
  }[status];
  return (
    <div className="settingRow">
      <div className="settingInfo">
        <b>{msg("档案只保存在当前浏览器和站点")}</b>
        <small>
          {msg("浏览器可能自动清理缓存和网站数据，档案和加密凭证也可能丢失。请定期在「档案资料」备份，凭证、原片和截图需另存。")}
        </small>
        <small role="status">{note}</small>
      </div>
      {(status === "available" ||
        status === "denied" ||
        status === "failed" ||
        status === "requesting") && (
        <button
          type="button"
          className="btn settingBtn"
          disabled={status === "requesting"}
          onClick={request}
        >
          <Database size={14} aria-hidden="true" />
          {msg("申请持久存储")}
        </button>
      )}
      <dialog
        className="sheet storageResult"
        ref={dialog}
        aria-label={msg("持久存储")}
      >
        <div className="sheetContent">
          <div className="sheetBody">
            <h2>{msg("持久存储")}</h2>
            <p role="status">{note}</p>
            <p className="muted">
              {msg("浏览器可能自动决定是否批准，无需弹出权限提示。请定期在「档案资料」备份，另存凭证和原片。")}
            </p>
            <form method="dialog">
              <button className="btn">{msg("知道了")}</button>
            </form>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export function AppSettings({
  db,
  notify,
  guides,
  colorMode,
  onChangeColorMode,
  rail,
  onChangeRail,
  motion,
  onChangeMotion,
  onResetUiPrefs,
  online,
  themeSwitch,
  artCredits,
  runtime,
  missingRuntimePlugin,
  pluginManager,
  softwareUpdate,
}: AppSettingsProps) {
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    prefersReducedMotion(),
  );

  useEffect(() => {
    const mq = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  const stats = useMemo(() => {
    const games = new Set(db.profiles.map(gameId)).size;
    let records = 0;
    let media = 0;
    for (const profile of db.profiles) {
      records += recordCount(profile);
      media += profile.media.length;
    }
    return { games, profiles: db.profiles.length, records, media };
  }, [db.profiles]);

  const motionHint =
    motion === "on"
      ? msg("强制启用过渡与侧栏动画")
      : motion === "off"
        ? msg("关闭界面过渡与侧栏展开动画")
        : reducedMotion
          ? msg("当前设备已开启减弱动态效果")
          : msg("跟随系统减弱动态效果偏好");
  const web = import.meta.env.MODE === "web";
  const FeatureIcon = web ? Monitor : Cable;
  const desktop = import.meta.env.MODE === "client" && document.documentElement.dataset.desktop;
  const directory = desktop && document.documentElement.dataset.desktopDirectory;
  const dataPath = directory && decodeURIComponent(directory);
  async function copyDirectory() {
    if (!dataPath) return;
    try {
      await navigator.clipboard.writeText(dataPath);
      notify(msg("已复制数据目录"));
    } catch {
      notify(msg("复制失败，请允许剪贴板访问。"));
    }
  }

  return (
    <div className="settingsShell appSettings">
      <section className="settingsHero">
        <div className="settingsHeroMain">
          <div className="settingInfo">
            <h2 className="brandEn" aria-label="Matchstamp" />
            <small>
              {web ? msg("应用于本站的所有游戏和档案") : msg("应用于本机的所有游戏和档案")}
            </small>
          </div>
        </div>
        <LanguageSelect notify={notify} />
        <div data-guide="courses">{guides}</div>
      </section>

      {desktop && <BrowserAccessSettings />}
      {runtime ?? (
        <section
          className="settingsGroup"
          id="runtime-mcp"
          aria-label={web ? msg("网页版功能与限制") : msg("外部 AI")}
        >
          <h2 className="settingsGroupTitle">
            <FeatureIcon size={15} aria-hidden="true" />
            {web ? msg("网页版功能与限制") : msg("内置 AI 与外部 AI · MCP")}
          </h2>
          <div className="settingsCard">
            {web && (
              <>
                <div className="settingRow">
                  <div className="settingInfo">
                    <b>{msg("本地视频解析")}</b>
                    <small>
                      {msg("在「媒体」选择录像即可播放和解析，无需 AI，原片不会上传。浏览器无法解码的录像请先转为 H.264 编码的 MP4。")}
                    </small>
                  </div>
                </div>
                <BrowserStorage />
              </>
            )}
            <div className="settingRow">
              <div className="settingInfo">
                <b>{missingRuntimePlugin ? msg("当前档案缺少游戏插件") : msg("需要 Matchstamp 本机版")}</b>
                <small>
                  {missingRuntimePlugin
                    ? msg("在下方安装对应插件，或切换到可用的游戏，再连接内置 AI 或开启 MCP。")
                    : web
                    ? msg("生成 AI 复盘或开启 MCP 需要本机版。网页版可查看已保存的建议。手动安装的插件只保存在当前浏览器，不会读取本机游戏插件目录。")
                    : import.meta.env.MODE === "browser"
                    ? msg("浏览器和桌面窗口分别保存档案。使用内置 AI 或 MCP 时，请在桌面窗口恢复备份并授权。")
                    : msg("启动 Windows 或 macOS 本机版，在软件设置中连接内置 AI 或开启 MCP。离线版和本机版分开保存数据，迁移前请先备份档案。")}
                </small>
              </div>
            </div>
          </div>
        </section>
      )}
      {pluginManager}
      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Palette size={15} aria-hidden="true" />
          {msg("外观与导航")}
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>{msg("颜色模式")}</b>
              <small>{msg("默认跟随系统切换深浅色")}</small>
            </div>
            <div className="settingControl">
              <div
                className="segControl colorModes"
                role="group"
                aria-label={msg("颜色模式")}
              >
                {COLOR_OPTIONS.map(({ mode, label, icon: Icon }) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={colorMode === mode}
                    onClick={() => onChangeColorMode(mode)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {msg(label)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="settingRow">
            <div className="settingInfo">
              <b>{msg("主题外观")}</b>
              <small>{msg("开启后显示各款游戏的插画和配色")}</small>
            </div>
            <div className="settingControl">
              <div className="settingThemeSlot">{themeSwitch}</div>
            </div>
          </div>

          <div className="settingRow">
            <div className="settingInfo">
              <b>{msg("侧栏布局")}</b>
              <small>{msg("控制宽屏下左侧导航栏的停靠方式")}</small>
            </div>
            <div className="settingControl">
              <div className="segControl" role="group" aria-label={msg("侧栏布局")}>
                {RAIL_OPTIONS.map((opt) => (
                  <button
                    key={opt.mode}
                    type="button"
                    aria-pressed={rail === opt.mode}
                    onClick={() => onChangeRail(opt.mode)}
                  >
                    {msg(opt.label)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="settingRow">
            <div className="settingInfo">
              <b>{msg("动态效果")}</b>
              <small>{motionHint}</small>
            </div>
            <div className="settingControl">
              <div className="segControl" role="group" aria-label={msg("动态效果")}>
                {MOTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.pref}
                    type="button"
                    aria-pressed={motion === opt.pref}
                    onClick={() => onChangeMotion(opt.pref)}
                  >
                    {msg(opt.label)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Database size={15} aria-hidden="true" />
          {msg("全局存储与维护")}
        </h2>
        <div className="settingsCard">
          <div className="settingsMetricStrip" aria-label={msg("本地数据统计")}>
            <div className="settingsMetricCell">
              <span>{msg("游戏数")}</span>
              <strong>{stats.games}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>{msg("档案数")}</span>
              <strong>{stats.profiles}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>{msg("记录总数")}</span>
              <strong>{stats.records}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>{msg("媒体素材数")}</span>
              <strong>{stats.media}</strong>
            </div>
          </div>

          {dataPath && (
            <div className="settingRow">
              <div className="settingInfo">
                <b>
                  {msg("数据目录")}
                  {document.documentElement.dataset.updateManager === "scoop" && " · Scoop"}
                </b>
                <span className="desktopDirectory" dir="ltr">{dataPath}</span>
                <small>{msg("档案、插件和缓存位于 WebView2 子目录。模型与浏览器访问配置单独保存。")}</small>
              </div>
              <div className="settingControl">
                <button type="button" className="btn settingBtn" onClick={copyDirectory}>
                  <Copy size={14} aria-hidden="true" />
                  {msg("复制路径")}
                </button>
              </div>
            </div>
          )}

          <div className="settingRow">
            <div className="settingInfo">
              <b>{msg("界面偏好")}</b>
              <small>{msg("恢复默认颜色模式、游戏主题、侧栏布局与动态效果")}</small>
            </div>
            <div className="settingControl">
              <button
                type="button"
                className="btn settingBtn"
                onClick={onResetUiPrefs}
              >
                <RotateCcw size={14} />
                {msg("恢复默认界面设置")}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Info size={15} aria-hidden="true" />
          {msg("关于 Matchstamp")}
        </h2>
        <div className="settingsCard settingsAboutCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b className="settingsPrivacyLine">
                <ShieldCheck size={15} aria-hidden="true" />
                {msg("本地存储")}
              </b>
              <small>
                {desktop
                  ? msg("记录、笔记与素材关联保存在当前桌面应用。")
                  : msg("记录、笔记与素材关联保存在当前浏览器。")}
              </small>
            </div>
            <div className="settingControl">
              <span className={"statusPill " + (online ? "ok" : "off")}>
                <i className="statusDot" aria-hidden="true" />
                {online ? msg("本机服务模式") : web ? msg("网页版") : msg("离线单文件模式")}
              </span>
              {!softwareUpdate && (
                <span className="settingsVersionBadge">
                  v{import.meta.env.APP_VERSION}
                </span>
              )}
            </div>
          </div>

          {softwareUpdate && (
            <div className="settingRow">
              <div className="settingInfo">
                <b>{msg("软件版本")}</b>
              </div>
              <div className="settingControl">
                <span className="settingsVersionBadge">
                  v{import.meta.env.APP_VERSION}
                </span>
                {softwareUpdate}
              </div>
            </div>
          )}
          <div className="settingRow settingsRepo">
            <span>{msg("开源仓库")}</span>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              title={msg("在新标签页中打开 GitHub 仓库")}
            >
              <Github size={16} aria-hidden="true" />
              {REPO_OWNER.toLowerCase()}/{REPO_NAME}
            </a>
          </div>

          <LicenseNotice
            id="third-party-licenses"
            title={msg("软件与第三方许可")}
            fallback={msg("软件许可清单随构建产物嵌入单文件页面。")}
          />
          {artCredits}
        </div>
      </section>
    </div>
  );
}

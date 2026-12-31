import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Cable,
  Database,
  ExternalLink,
  Github,
  Info,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { defaultPort, originFor } from "./runtime/address";
import type { Vault } from "./storage";
import { gameId, recordCount } from "./games";
import { resolveGamePlugin } from "./host/registry/builtins";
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

export function upgradeVault(v: Vault): Vault {
  const removedBuiltins = new Set(v.pluginState?.removedBuiltins ?? []);
  let changed = false;
  const profiles = v.profiles.map((p) => {
    const dataAdapter = resolveGamePlugin(gameId(p), { removedBuiltins }).data;
    if (!dataAdapter?.normalizeLegacyProfile && !dataAdapter?.upgradeLegacyProfile) {
      return p;
    }
    let next = p;
    if (dataAdapter.normalizeLegacyProfile) {
      const before = JSON.stringify(next);
      const copy = structuredClone(next);
      dataAdapter.normalizeLegacyProfile(copy);
      if (JSON.stringify(copy) !== before) {
        next = copy;
        changed = true;
      }
    }
    if (dataAdapter.upgradeLegacyProfile) {
      const upgraded = dataAdapter.upgradeLegacyProfile(next);
      if (upgraded !== next) {
        next = upgraded;
        changed = true;
      }
    }
    return next;
  });
  return changed ? { ...v, profiles } : v;
}

export type AppSettingsProps = {
  db: Vault;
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

const RAIL_OPTIONS: readonly { mode: RailMode; label: string }[] = [
  { mode: "pinned", label: "固定展开" },
  { mode: "compact", label: "固定收起" },
  { mode: "floating", label: "悬浮展开" },
];

const MOTION_OPTIONS: readonly { pref: MotionPref; label: string }[] = [
  { pref: "on", label: "开启" },
  { pref: "off", label: "关闭" },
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
    checking: "正在检查存储状态…",
    available: "申请持久存储可降低被自动清理的风险。",
    requesting: "正在申请持久存储…",
    granted: "已启用持久存储，手动清理网站数据仍会删除记录。",
    denied: "浏览器未批准持久存储，请定期备份。",
    failed: "申请失败，请检查浏览器是否允许保存网站数据后重试。",
    unsupported: "当前环境无法申请持久存储，请定期备份。",
  }[status];
  return (
    <div className="settingRow">
      <div className="settingInfo">
        <b>档案只保存在当前浏览器和站点</b>
        <small>
          浏览器可能自动清理缓存和网站数据，档案和加密凭证也可能丢失。请定期在「档案资料」备份，凭证、原片和截图需另存。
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
          申请持久存储
        </button>
      )}
      <dialog
        className="sheet storageResult"
        ref={dialog}
        aria-label="持久存储"
      >
        <div className="sheetContent">
          <div className="sheetBody">
            <h2>持久存储</h2>
            <p role="status">{note}</p>
            <p className="muted">
              浏览器可能自动决定是否批准，无需弹出权限提示。请定期在「档案资料」备份，另存凭证和原片。
            </p>
            <form method="dialog">
              <button className="btn">知道了</button>
            </form>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export function AppSettings({
  db,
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
      ? "强制启用过渡与侧栏动画"
      : motion === "off"
        ? "关闭界面过渡与侧栏展开动画"
        : reducedMotion
          ? "当前设备已开启减弱动态效果"
          : "跟随系统减弱动态效果偏好";
  const web = import.meta.env.MODE === "web";
  const FeatureIcon = web ? Monitor : Cable;

  return (
    <div className="settingsShell appSettings">
      <section className="settingsHero">
        <div className="settingsHeroMain">
          <div className="settingInfo">
            <h2 className="brandEn" aria-label="Matchstamp" />
            <small>
              {web ? "应用于本站的所有游戏和档案" : "应用于本机的所有游戏和档案"}
            </small>
          </div>
        </div>
        <div data-guide="courses">{guides}</div>
      </section>

      {runtime ?? (
        <section
          className="settingsGroup"
          id="runtime-mcp"
          aria-label={web ? "网页版功能与限制" : "外部 AI"}
        >
          <h2 className="settingsGroupTitle">
            <FeatureIcon size={15} aria-hidden="true" />
            {web ? "网页版功能与限制" : "内置 AI 与外部 AI · MCP"}
          </h2>
          <div className="settingsCard">
            {web && (
              <>
                <div className="settingRow">
                  <div className="settingInfo">
                    <b>本地视频解析</b>
                    <small>
                      在「媒体」选择录像即可播放和解析，无需
                      AI，原片不会上传。浏览器无法解码的录像请先转为 H.264
                      编码的 MP4。
                    </small>
                  </div>
                </div>
                <BrowserStorage />
              </>
            )}
            <div className="settingRow">
              <div className="settingInfo">
                <b>{missingRuntimePlugin ? "当前档案缺少游戏插件" : "需要 Matchstamp 本机版"}</b>
                <small>
                  {missingRuntimePlugin
                    ? "在下方安装对应插件，或切换到可用的游戏，再连接内置 AI 或开启 MCP。"
                    : web
                    ? "生成 AI 复盘或开启 MCP 需要本机版。网页版可查看已保存的建议。手动安装的插件只保存在当前浏览器，不会读取本机游戏插件目录。"
                    : "启动 Windows 或 macOS 本机版，在软件设置中连接内置 AI 或开启 MCP。离线版和本机版分开保存数据，迁移前请先备份档案。"}
                </small>
              </div>
              {!missingRuntimePlugin && <a
                className="btn settingBtn"
                href={originFor(defaultPort) + "/#mcp"}
                target="_blank"
                rel="noopener noreferrer"
              >
                打开已启动的本机版
                <ExternalLink size={14} aria-hidden="true" />
              </a>}
            </div>
          </div>
        </section>
      )}
      {pluginManager}
      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Palette size={15} aria-hidden="true" />
          外观与导航
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>颜色模式</b>
              <small>也可以随系统自动切换深浅色</small>
            </div>
            <div className="settingControl">
              <div
                className="segControl colorModes"
                role="group"
                aria-label="颜色模式"
              >
                {COLOR_OPTIONS.map(({ mode, label, icon: Icon }) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={colorMode === mode}
                    onClick={() => onChangeColorMode(mode)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="settingRow">
            <div className="settingInfo">
              <b>主题外观</b>
              <small>开启后显示各款游戏的插画和配色</small>
            </div>
            <div className="settingControl">
              <div className="settingThemeSlot">{themeSwitch}</div>
            </div>
          </div>

          <div className="settingRow">
            <div className="settingInfo">
              <b>侧栏布局</b>
              <small>控制宽屏下左侧导航栏的停靠方式</small>
            </div>
            <div className="settingControl">
              <div className="segControl" role="group" aria-label="侧栏布局">
                {RAIL_OPTIONS.map((opt) => (
                  <button
                    key={opt.mode}
                    type="button"
                    aria-pressed={rail === opt.mode}
                    onClick={() => onChangeRail(opt.mode)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="settingRow">
            <div className="settingInfo">
              <b>动态效果</b>
              <small>{motionHint}</small>
            </div>
            <div className="settingControl">
              <div className="segControl" role="group" aria-label="动态效果">
                {MOTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.pref}
                    type="button"
                    aria-pressed={motion === opt.pref}
                    onClick={() => onChangeMotion(opt.pref)}
                  >
                    {opt.label}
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
          全局存储与维护
        </h2>
        <div className="settingsCard">
          <div className="settingsMetricStrip" aria-label="本地数据统计">
            <div className="settingsMetricCell">
              <span>游戏数</span>
              <strong>{stats.games}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>档案数</span>
              <strong>{stats.profiles}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>记录总数</span>
              <strong>{stats.records}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>媒体素材数</span>
              <strong>{stats.media}</strong>
            </div>
          </div>

          <div className="settingRow">
            <div className="settingInfo">
              <b>界面偏好</b>
              <small>恢复默认颜色模式、游戏主题、侧栏布局与动态效果</small>
            </div>
            <div className="settingControl">
              <button
                type="button"
                className="btn settingBtn"
                onClick={onResetUiPrefs}
              >
                <RotateCcw size={14} />
                恢复默认界面设置
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Info size={15} aria-hidden="true" />
          关于 Matchstamp
        </h2>
        <div className="settingsCard settingsAboutCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b className="settingsPrivacyLine">
                <ShieldCheck size={15} aria-hidden="true" />
                本地存储
              </b>
              <small>记录、笔记与素材关联保存在当前浏览器。</small>
            </div>
            <div className="settingControl">
              <span className={"statusPill " + (online ? "ok" : "off")}>
                <i className="statusDot" aria-hidden="true" />
                {online ? "本机服务模式" : web ? "网页版" : "离线单文件模式"}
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
                <b>软件版本</b>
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
            <span>开源仓库</span>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="在新标签页中打开 GitHub 仓库"
            >
              <Github size={16} aria-hidden="true" />
              {REPO_OWNER.toLowerCase()}/{REPO_NAME}
            </a>
          </div>

          <LicenseNotice
            id="third-party-licenses"
            title="第三方开源许可"
            fallback="软件许可清单随构建产物嵌入单文件页面。"
          />
          {artCredits}
        </div>
      </section>
    </div>
  );
}

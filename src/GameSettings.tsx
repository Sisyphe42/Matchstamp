import { webSyncAvailable } from "./communityHost";
import {
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  Check,
  Cloud,
  Gamepad2,
  Pencil,
  Puzzle,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  UserRound,
  Users,
} from "lucide-react";
import type {
  AutoSyncInterval,
  AutoSyncPrefs,
  UseAutoSyncReturn,
} from "./autoSync";
import {
  clearBackfill,
  loadBackfill,
  subscribeBackfill,
} from "./communitySync";
import { builtin, gameStyles } from "./GamePicker";
import { gameId, profilesFor } from "./games";
import { CoverImage, Poster } from "./Generic";
import { InkArt, SplatoonCredits } from "./InkArt";
import { LicenseNotice } from "./LicenseNotice";
import { clock, day } from "./labels";
import type { Profile } from "./model";
import type { Vault } from "./storage";

const sections = [
  { id: "profile", name: "档案资料", icon: UserRound },
  { id: "game", name: "游戏设置", icon: Gamepad2 },
  { id: "plugin", name: "插件设置", icon: Puzzle },
  { id: "app", name: "软件设置", icon: SlidersHorizontal },
] as const;
export type SettingsTab = (typeof sections)[number]["id"];

export function SettingsNav({
  tab,
  change,
  showPlugins,
}: {
  tab: SettingsTab;
  change: (tab: SettingsTab) => void;
  showPlugins: boolean;
}) {
  const game = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (tab !== "plugin" || showPlugins) return;
    change("game");
    game.current?.focus();
  }, [tab, showPlugins, change]);
  return (
    <div className="settingsNav" role="group" aria-label="设置分类">
      {sections
        .filter((s) => s.id !== "plugin" || showPlugins)
        .map(({ id, name, icon: Icon }) => (
          <button
            type="button"
            key={id}
            ref={id === "game" ? game : undefined}
            data-guide={id === "app" ? "preferences" : id + "-settings"}
            aria-pressed={tab === id}
            onClick={() => change(id)}
          >
            <Icon size={16} aria-hidden="true" />
            {name}
          </button>
        ))}
    </div>
  );
}

type SyncProps = {
  online: boolean;
  sync: UseAutoSyncReturn;
  prefs: AutoSyncPrefs;
  change: (next: AutoSyncPrefs) => void;
  notify: (message: string) => void;
};

function SplatoonSync({
  demo,
  profiles,
  online,
  sync,
  prefs,
  change,
  notify,
}: SyncProps & { demo: boolean; profiles: Profile[] }) {
  const progress = () =>
    profiles
      .flatMap(({ id }) => [id, "coop:" + id])
      .filter((key) => loadBackfill(key));
  const count = useSyncExternalStore(
    subscribeBackfill,
    () => progress().length,
  );
  function clearProgress() {
    const keys = progress();
    if (
      !keys.length ||
      !confirm(
        "清空《斯普拉遁 3》全部档案的 " +
          keys.length +
          " 个 stat.ink 补录断点？已导入的战绩会保留。",
      )
    )
      return;
    keys.forEach(clearBackfill);
    notify(progress().length ? "部分断点未清空，请重试" : "已清空补录断点");
  }
  const web = webSyncAvailable();
  const status = !online
    ? import.meta.env.MODE === "web"
      ? "网页版"
      : "离线单文件模式"
    : demo
      ? "演示档案已暂停检查"
      : sync.checking
        ? "检查中…"
        : !sync.checkedAt
          ? "尚未检查"
          : !sync.configured
            ? "未配置密钥"
            : sync.username
              ? "@" + sync.username
              : "已配置密钥";
  return (
    <section className="settingsGroup">
      <h2 className="settingsGroupTitle">
        <Cloud size={16} aria-hidden="true" />
        {web ? "战绩导入与社区查询" : "stat.ink 战绩检查"}
      </h2>
      <div className="settingsCard">
        <div className="settingRow">
          <div className="settingInfo">
            <b>{web ? "手动同步与查询" : "本机服务"}</b>
            <small>
              {online
                ? "本机服务从 .env 读取密钥，仅在个人档案检查新对战与打工记录。"
                : web
                  ? "在「导入」中同步 stat.ink 对战和打工、Splashcat 对战，或用 Sendou 令牌查询选手和比赛。自动检查新局和 Splatoon3.ink 资料查询需要本机版。"
                  : "自动检查需要本机服务。当前可从文件导入战绩。"}
            </small>
          </div>
          <span
            className={
              "statusPill " +
              (online && !demo && sync.configured ? "ok" : "off")
            }
          >
            <i className="statusDot" aria-hidden="true" />
            {status}
          </span>
        </div>
        {web && (
          <div className="settingRow">
            <div className="settingInfo">
              <b>社区凭证按档案保存</b>
              <small>
                在导入窗口可选择加密保存或删除凭证。Sendou
                令牌直发官方站点，只有选择密钥核对时，stat.ink
                密钥才经本站转发。浏览器可能自动清理网站数据，请另行保管凭证。
              </small>
            </div>
          </div>
        )}
        {online && (
          <div className="settingRow">
            <div className="settingInfo">
              <b>自动检查新局</b>
              <small>
                本游戏的个人档案共用此偏好。发现新记录时提醒你手动导入。
              </small>
            </div>
            <div className="settingControl">
              <div className="settingInlineControls">
                <label className="settingToggleLabel">
                  <input
                    type="checkbox"
                    className="settingToggleInput"
                    aria-label="自动检查新局"
                    checked={prefs.enabled}
                    onChange={(e) =>
                      change({ ...prefs, enabled: e.target.checked })
                    }
                  />
                  <span>{prefs.enabled ? "已开启" : "已关闭"}</span>
                </label>
                <label className="settingSelectLabel">
                  <span>检查间隔</span>
                  <select
                    value={prefs.intervalMin}
                    disabled={!prefs.enabled}
                    onChange={(e) =>
                      change({
                        ...prefs,
                        intervalMin: Number(e.target.value) as AutoSyncInterval,
                      })
                    }
                  >
                    {[5, 10, 30].map((n) => (
                      <option key={n} value={n}>
                        {n} 分钟
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>
        )}
        {online && !demo && (
          <div className="settingRow">
            <div className="settingInfo" role="status">
              <b>当前档案</b>
              <small>
                {sync.checkedAt
                  ? "上次检查 " +
                    day(sync.checkedAt) +
                    " " +
                    clock(sync.checkedAt)
                  : "可以随时手动检查。"}
                {!!sync.unmatched && " · 新对战 " + sync.unmatched + " 局"}
                {!!sync.coopUnmatched &&
                  " · 新打工 " + sync.coopUnmatched + " 班"}
              </small>
              {sync.error && (
                <small className="settingError">{sync.error}</small>
              )}
            </div>
            <button
              type="button"
              className="btn settingBtn"
              disabled={sync.checking}
              onClick={sync.checkNow}
            >
              <RefreshCw
                size={14}
                className={sync.checking ? "spinIcon" : undefined}
              />
              {sync.checking ? "检查中…" : "立即检查"}
            </button>
          </div>
        )}
        {count > 0 && (
          <div className="settingRow">
            <div className="settingInfo">
              <b>历史补录断点</b>
              <small>
                本游戏各档案共 {count}{" "}
                个断点。清空后，下一次补录将从最新记录开始。
              </small>
            </div>
            <button
              type="button"
              className="btn settingBtn"
              onClick={clearProgress}
            >
              <Trash2 size={14} />
              清空补录断点
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export function GameSettings({
  profile,
  db,
  guide,
  edit,
  choose,
  rich,
  ...sync
}: SyncProps & {
  profile: Profile;
  db: Vault;
  guide: ReactNode;
  edit: () => void;
  choose: (p: Profile) => void;
  rich: boolean;
}) {
  const game = profile.game;
  const profiles = profilesFor(db, gameId(profile));
  return (
    <div className="settingsPage gameSettings">
      <section className="settingsHero">
        <div className="settingsHeroMain">
          <div className="settingsCover" aria-hidden="true">
            {game?.cover ? (
              <CoverImage cover={game.cover} />
            ) : !rich ? (
              <Gamepad2 size={28} />
            ) : game ? (
              <Poster style={game.style} />
            ) : (
              <InkArt />
            )}
          </div>
          <div className="settingInfo">
            <h2>{game?.name || builtin}</h2>
            <small>
              {game
                ? gameStyles[game.style] +
                  "主题 · 名称、封面和主题由本游戏的所有档案共用"
                : "内置游戏 · " + profiles.length + " 个档案"}
            </small>
          </div>
        </div>
        {game && (
          <button type="button" className="btn settingBtn" onClick={edit}>
            <Pencil size={14} />
            编辑游戏
          </button>
        )}
        {guide}
      </section>
      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Users size={16} aria-hidden="true" />
          本游戏的档案
        </h2>
        <div className="settingsCard">
          {profiles.map((p) => (
            <div className="settingRow" key={p.id}>
              <div className="settingInfo">
                <b>{p.name}</b>
                <small>
                  {game
                    ? p.battles.length + " 条记录"
                    : p.battles.length +
                      " 局对战 · " +
                      (p.coops?.length ?? 0) +
                      " 次打工"}
                  {" · " + p.media.length + " 项素材"}
                </small>
              </div>
              {p.id === profile.id ? (
                <span className="settingsCurrent">
                  <Check size={15} />
                  当前档案
                </span>
              ) : (
                <button
                  type="button"
                  className="btn settingBtn"
                  aria-label={"切换到档案 " + p.name}
                  onClick={() => choose(p)}
                >
                  切换
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
      {!game && (
        <>
          <SplatoonSync profiles={profiles} demo={!!profile.demo} {...sync} />
          <div className="settingsCard">
            <LicenseNotice id="splatoon-licenses" title="像素图标许可" />
            <SplatoonCredits />
          </div>
        </>
      )}
    </div>
  );
}

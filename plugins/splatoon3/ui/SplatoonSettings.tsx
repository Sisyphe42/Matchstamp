import { useLanguage } from "../i18n/useLanguage";
import { msg, setLanguage, uiLabel } from "../i18n";
import {
  moduleServices,
  type GameSettingsProps,
  type ProfileSettingsProps,
} from "../../../sdk/v3";
import { useSyncExternalStore } from "react";
import {
  Archive,
  Languages,
  Cloud,
  LockKeyhole,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { webSyncAvailable } from "../network";
import { clock, day, type Profile } from "../../../sdk/compat";
import { builtInView, removeSavedView, type Saved } from "../model/savedViews";
import {
  loadAutoSyncPrefs,
  saveAutoSyncPrefs,
  type AutoSyncInterval,
  type AutoSyncPrefs,
  type UseAutoSyncReturn,
} from "../import/autoSync";
import {
  clearBackfill,
  loadBackfill,
  subscribeBackfill,
} from "../import/communitySync";
import { SplatoonCredits } from "./InkArt";

type SyncState = {
  sync?: UseAutoSyncReturn;
  prefs?: AutoSyncPrefs;
  change?: (next: AutoSyncPrefs) => void;
  online?: boolean;
};

export function SplatoonGameSettingsSection({
  profiles,
  profile,
  online = false,
  notify,
  workspaceApi,
}: GameSettingsProps) {
  const language = useLanguage();
  const { LicenseNotice } = moduleServices();
  const p = (profile ?? profiles[0]) as Profile | undefined;
  const demo = Boolean(p?.demo);
  const syncState = (workspaceApi?.getSyncState?.() ?? {}) as SyncState;
  const prefs = syncState.prefs ?? loadAutoSyncPrefs();
  const change = syncState.change ?? saveAutoSyncPrefs;
  const sync = syncState.sync;
  const isOnline = syncState.online ?? online;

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
        msg(
          "清空《斯普拉遁 3》全部档案的 {0} 个 stat.ink 补录断点？已导入的战绩会保留。",
          keys.length,
        ),
      )
    )
      return;
    keys.forEach(clearBackfill);
    notify(
      progress().length ? msg("部分断点未清空，请重试") : msg("已清空补录断点"),
    );
  }
  const web = webSyncAvailable();
  const status = !isOnline
    ? import.meta.env.MODE === "web"
      ? msg("网页版")
      : msg("离线单文件模式")
    : demo
      ? msg("演示档案已暂停检查")
      : sync?.checking
        ? msg("检查中…")
        : !sync?.checkedAt
          ? msg("尚未检查")
          : !sync?.configured
            ? msg("未配置密钥")
            : sync.username
              ? "@" + sync.username
              : msg("已配置密钥");

  return (
    <>
      <section className="settingsGroup" lang={language}>
        <h2 className="settingsGroupTitle">
          <Languages size={16} aria-hidden />
          <label htmlFor="splatoon3-language">{msg("插件语言")}</label>
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <b>
              {language === "zh-CN"
                ? "斯普拉遁 3"
                : language === "ja"
                  ? "スプラトゥーン3"
                  : "Splatoon 3"}
            </b>
            <div className="settingControl">
              <div className="settingSelectLabel">
                <select
                  id="splatoon3-language"
                  value={language}
                  onChange={(e) => {
                    if (!setLanguage(e.currentTarget.value))
                      notify(msg("只在本窗口生效，无法保存语言偏好。"));
                  }}
                >
                  <option lang="zh-CN" value="zh-CN">
                    简体中文
                  </option>
                  <option lang="ja" value="ja">
                    日本語
                  </option>
                  <option lang="en" value="en">
                    English
                  </option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="settingsGroup" lang={language}>
        <h2 className="settingsGroupTitle">
          <Cloud size={16} aria-hidden="true" />
          {web ? msg("战绩导入与社区查询") : msg("stat.ink 战绩检查")}
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>{web ? msg("手动同步与查询") : msg("本机服务")}</b>
              <small>
                {isOnline
                  ? msg(
                      "本机服务从 .env 读取密钥，仅在个人档案检查新对战与打工记录。",
                    )
                  : web
                    ? msg(
                        "在「导入」中同步 stat.ink 对战和打工、Splashcat 对战，或用 Sendou 令牌查询选手和比赛。「日程」可匿名查看比赛和打工排班。自动检查新局需要本机版。",
                      )
                    : msg("自动检查需要本机服务。当前可从文件导入战绩。")}
              </small>
            </div>
            <span
              className={
                "statusPill " +
                (isOnline && !demo && sync?.configured ? "ok" : "off")
              }
            >
              <i className="statusDot" aria-hidden="true" />
              {status}
            </span>
          </div>
          {web && (
            <div className="settingRow">
              <div className="settingInfo">
                <b>{msg("社区凭证按档案保存")}</b>
                <small>
                  {msg(
                    "在导入窗口可选择加密保存或删除凭证。Sendou 令牌直发官方站点，只有选择密钥核对时，stat.ink 密钥才经本站转发。浏览器可能自动清理网站数据，请另行保管凭证。",
                  )}
                </small>
              </div>
            </div>
          )}
          {isOnline && (
            <div className="settingRow">
              <div className="settingInfo">
                <b>{msg("自动检查新局")}</b>
                <small>
                  {msg(
                    "本游戏的个人档案共用此偏好。发现新记录时提醒你手动导入。",
                  )}
                </small>
              </div>
              <div className="settingControl">
                <div className="settingInlineControls">
                  <label className="settingToggleLabel">
                    <input
                      type="checkbox"
                      className="settingToggleInput"
                      aria-label={msg("自动检查新局")}
                      checked={prefs.enabled}
                      onChange={(e) =>
                        change({ ...prefs, enabled: e.target.checked })
                      }
                    />
                    <span>{prefs.enabled ? msg("已开启") : msg("已关闭")}</span>
                  </label>
                  <label className="settingSelectLabel">
                    <span>{msg("检查间隔")}</span>
                    <select
                      value={prefs.intervalMin}
                      disabled={!prefs.enabled}
                      onChange={(e) =>
                        change({
                          ...prefs,
                          intervalMin: Number(
                            e.target.value,
                          ) as AutoSyncInterval,
                        })
                      }
                    >
                      {[5, 10, 30].map((n) => (
                        <option key={n} value={n}>
                          {msg("{0} 分钟", n)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            </div>
          )}
          {isOnline && !demo && sync && (
            <div className="settingRow">
              <div className="settingInfo" role="status">
                <b>{msg("当前档案")}</b>
                <small>
                  {sync.checkedAt
                    ? msg(
                        "上次检查 {0} {1}",
                        day(sync.checkedAt),
                        clock(sync.checkedAt),
                      )
                    : msg("可以随时手动检查。")}
                  {!!sync.unmatched &&
                    " " + msg("· 新对战 {0} 局", sync.unmatched)}
                  {!!sync.coopUnmatched &&
                    " " + msg("· 新打工 {0} 班", sync.coopUnmatched)}
                </small>
                {sync.error && (
                  <small className="settingError">
                    {sync.error
                      .split(" · ")
                      .map((error) => uiLabel(error))
                      .join(" · ")}
                  </small>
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
                {sync.checking ? msg("检查中…") : msg("立即检查")}
              </button>
            </div>
          )}
          {count > 0 && (
            <div className="settingRow">
              <div className="settingInfo">
                <b>{msg("历史补录断点")}</b>
                <small>
                  {msg("本游戏各档案共 {0}", count)}{" "}
                  {msg("个断点。清空后，下一次补录将从最新记录开始。")}
                </small>
              </div>
              <button
                type="button"
                className="btn settingBtn"
                onClick={clearProgress}
              >
                <Trash2 size={14} />
                {msg("清空补录断点")}
              </button>
            </div>
          )}
        </div>
      </section>
      <div className="settingsCard">
        <LicenseNotice
          id={["splatoon-code-license", "splatoon-licenses"]}
          title={msg("插件许可与游戏字体版权")}
        />
        <SplatoonCredits />
      </div>
    </>
  );
}

export function SplatoonProfileSettingsSection({
  profile,
  update,
  notify,
  workspaceApi,
  resetDemo,
}: ProfileSettingsProps) {
  const language = useLanguage();
  const p = profile as unknown as Profile;
  const views = (p.prefs.views as Saved[] | undefined) ?? [];
  const pending = workspaceApi?.getPendingCount?.() ?? 0;

  return (
    <>
      <section className="settingsGroup" lang={language}>
        <h2 className="settingsGroupTitle">
          <Archive size={16} aria-hidden />
          {msg("战绩管理")}
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>{msg("批次与核对")}</b>
              <small>{msg("查看导入历史，核对未纳入常规统计的记录。")}</small>
            </div>
            <div className="settingActions">
              <button
                type="button"
                className="btn settingBtn"
                onClick={() => workspaceApi?.openHistory?.()}
              >
                {msg("批次与修订")}
              </button>
              <button
                type="button"
                className="btn settingBtn"
                onClick={() => workspaceApi?.openPendingReview?.()}
              >
                {msg("待核对 {0} 局", pending)}
              </button>
            </div>
          </div>
          {p.demo && resetDemo && (
            <div className="settingRow">
              <div className="settingInfo">
                <b>{msg("演示数据")}</b>
                <small>{msg("还原示例对局、打工记录和媒体标记。")}</small>
              </div>
              <button
                type="button"
                className="btn settingBtn"
                onClick={resetDemo}
              >
                <RotateCcw size={14} />
                {msg("重置演示数据")}
              </button>
            </div>
          )}
        </div>
      </section>
      <section className="settingsGroup" lang={language}>
        <h2 className="settingsGroupTitle">
          <SlidersHorizontal size={16} aria-hidden />
          {msg("统计与显示")}
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>{msg("自动分组间隔")}</b>
              <small>{msg("两局间隔超过该时长时自动划分为新场次")}</small>
            </div>
            <div className="settingControl">
              <label className="settingSelectLabel">
                <select
                  aria-label={msg("自动分组间隔")}
                  value={Number(p.prefs.gap || 30)}
                  onChange={(e) =>
                    update((d) => {
                      d.prefs.gap = Number(e.target.value);
                    })
                  }
                >
                  {[10, 20, 30, 45, 60, 90].map((n) => (
                    <option key={n} value={n}>
                      {msg("{0} 分钟", n)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="settingRow stackRow">
            <div className="settingInfo">
              <b>{msg("总览显示")}</b>
              <small>{msg("选择在总览页展示的数据模块")}</small>
            </div>
            <div className="settingChecks">
              {Object.entries({
                weapons: msg("常用武器"),
                chart: msg("逐局表现"),
                coverage: msg("录像覆盖"),
                maps: msg("对战地图"),
              }).map(([k, v]) => {
                const hidden = (p.prefs.hidden as string[]) || [];
                return (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={!hidden.includes(k)}
                      onChange={() =>
                        update((d) => {
                          d.prefs.hidden = hidden.includes(k)
                            ? hidden.filter((x) => x !== k)
                            : [...hidden, k];
                        })
                      }
                    />
                    {v}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="settingRow stackRow">
            <div className="settingInfo">
              <b>{msg("我的视图")}</b>
              <small>
                {views.length
                  ? msg("可将常用动态筛选设为默认视图")
                  : msg("在范围栏点保存图标，新建动态筛选视图。")}
              </small>
            </div>
            {views.length > 0 && (
              <div className="settingList">
                {views.map((v, i) => (
                  <div key={i} className="settingListItem">
                    <b>{builtInView(p, v) ? uiLabel(v.name) : v.name}</b>
                    <div className="settingActions">
                      <button
                        className="btn settingBtn"
                        onClick={() =>
                          update((d) => {
                            d.prefs.views = [
                              v,
                              ...views.filter((x) => x !== v),
                            ];
                            d.prefs.scope = v.q;
                            d.prefs.start =
                              v.q.kind === "archive" ? "battles" : "home";
                          })
                        }
                      >
                        {msg("设为默认")}
                      </button>
                      {builtInView(p, v) ? (
                        <span
                          className="viewLock"
                          title={msg("内置视图不能删除")}
                        >
                          <LockKeyhole size={14} /> {msg("内置")}
                        </span>
                      ) : (
                        <button
                          className="btn settingBtn"
                          onClick={() =>
                            removeSavedView(p, views, v, update, notify)
                          }
                        >
                          {msg("删除")}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

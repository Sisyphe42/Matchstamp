import { useSyncExternalStore } from "react";
import {
  Archive,
  Cloud,
  LockKeyhole,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type { GameSettingsProps, ProfileSettingsProps } from "../../../sdk/v3";
import { webSyncAvailable } from "../../../src/communityHost";
import { LicenseNotice } from "../../../src/LicenseNotice";
import { clock, day } from "../../../src/labels";
import type { Profile } from "../../../src/model";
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
  const status = !isOnline
    ? import.meta.env.MODE === "web"
      ? "网页版"
      : "离线单文件模式"
    : demo
      ? "演示档案已暂停检查"
      : sync?.checking
        ? "检查中…"
        : !sync?.checkedAt
          ? "尚未检查"
          : !sync?.configured
            ? "未配置密钥"
            : sync.username
              ? "@" + sync.username
              : "已配置密钥";

  return (
    <>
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
                {isOnline
                  ? "本机服务从 .env 读取密钥，仅在个人档案检查新对战与打工记录。"
                  : web
                    ? "在「导入」中同步 stat.ink 对战和打工、Splashcat 对战，或用 Sendou 令牌查询选手和比赛。「日程」可匿名查看比赛和打工排班。自动检查新局需要本机版。"
                    : "自动检查需要本机服务。当前可从文件导入战绩。"}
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
                <b>社区凭证按档案保存</b>
                <small>
                  在导入窗口可选择加密保存或删除凭证。Sendou
                  令牌直发官方站点，只有选择密钥核对时，stat.ink
                  密钥才经本站转发。浏览器可能自动清理网站数据，请另行保管凭证。
                </small>
              </div>
            </div>
          )}
          {isOnline && (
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
                          intervalMin: Number(
                            e.target.value,
                          ) as AutoSyncInterval,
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
          {isOnline && !demo && sync && (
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
      <div className="settingsCard">
        <LicenseNotice
          id={["splatoon-code-license", "splatoon-licenses"]}
          title="插件许可与游戏字体版权"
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
  const p = profile as unknown as Profile;
  const views = ((p.prefs.views as Saved[] | undefined) ?? []);
  const pending = workspaceApi?.getPendingCount?.() ?? 0;

  return (
    <>
      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Archive size={16} aria-hidden />
          战绩管理
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>批次与核对</b>
              <small>查看导入历史，核对未纳入常规统计的记录。</small>
            </div>
            <div className="settingActions">
              <button
                type="button"
                className="btn settingBtn"
                onClick={() => workspaceApi?.openHistory?.()}
              >
                批次与修订
              </button>
              <button
                type="button"
                className="btn settingBtn"
                onClick={() => workspaceApi?.openPendingReview?.()}
              >
                待核对 {pending} 局
              </button>
            </div>
          </div>
          {p.demo && resetDemo && (
            <div className="settingRow">
              <div className="settingInfo">
                <b>演示数据</b>
                <small>还原示例对局、打工记录和媒体标记。</small>
              </div>
              <button
                type="button"
                className="btn settingBtn"
                onClick={resetDemo}
              >
                <RotateCcw size={14} />
                重置演示数据
              </button>
            </div>
          )}
        </div>
      </section>
      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <SlidersHorizontal size={16} aria-hidden />
          统计与显示
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>自动分组间隔</b>
              <small>两局间隔超过该时长时自动划分为新场次</small>
            </div>
            <div className="settingControl">
              <label className="settingSelectLabel">
                <select
                  aria-label="自动分组间隔"
                  value={Number(p.prefs.gap || 30)}
                  onChange={(e) =>
                    update((d) => {
                      d.prefs.gap = Number(e.target.value);
                    })
                  }
                >
                  {[10, 20, 30, 45, 60, 90].map((n) => (
                    <option key={n} value={n}>
                      {n} 分钟
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="settingRow stackRow">
            <div className="settingInfo">
              <b>总览显示</b>
              <small>选择在总览页展示的数据模块</small>
            </div>
            <div className="settingChecks">
              {Object.entries({
                weapons: "常用武器",
                chart: "逐局表现",
                coverage: "录像覆盖",
                maps: "对战地图",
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
              <b>我的视图</b>
              <small>
                {views.length
                  ? "可将常用动态筛选设为默认视图"
                  : "在范围栏点保存图标，新建动态筛选视图。"}
              </small>
            </div>
            {views.length > 0 && (
              <div className="settingList">
                {views.map((v, i) => (
                  <div key={i} className="settingListItem">
                    <b>{v.name}</b>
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
                        设为默认
                      </button>
                      {builtInView(p, v) ? (
                        <span className="viewLock" title="内置视图不能删除">
                          <LockKeyhole size={14} /> 内置
                        </span>
                      ) : (
                        <button
                          className="btn settingBtn"
                          onClick={() => removeSavedView(p, views, v, update, notify)}
                        >
                          删除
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

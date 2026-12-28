import type { ReactNode, Ref } from "react";
import {
  Archive,
  HardDrive,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { backup, download, pages, restore, type Scope } from "./core";
import { gamesIn, recordCount } from "./games";
import { builtin } from "./GamePicker";
import { day } from "./labels";
import { forgetMedia } from "./mediaCore";
import type { Actions, Profile } from "./model";
import type { Vault } from "./storage";

export type Saved = { name: string; q: Scope };

type Props = {
  pluginSettings?: ReactNode;
  p: Profile;
  db: Vault;
  update: Actions["update"];
  views: Saved[];
  notify: (message: string) => void;
  backupButton: Ref<HTMLButtonElement>;
  manage: () => void;
  restoreProfile: (profile: Profile) => void;
  resetDemo: () => void;
  history: () => void;
  review: () => void;
  pending: number;
};

export function ProfileSettings({
  pluginSettings,
  p,
  db,
  update,
  views,
  notify,
  backupButton,
  manage,
  restoreProfile,
  resetDemo,
  history,
  review,
  pending,
}: Props) {
  function rename() {
    const name = prompt("修改档案名称", p.name)?.trim();
    if (name)
      update((d) => {
        d.name = name;
      });
  }
  return (
    <div className="settingsPage profileSettings">
      <section className="settingsCard">
        <div className="settingRow settingsIdentity">
          <span className="settingsAvatar" aria-hidden="true">
            {Array.from(p.name)[0]}
          </span>
          <div className="settingInfo">
            <h2>{p.name}</h2>
            <small>
              {p.game?.name || builtin} · {recordCount(p)} 条记录 ·{" "}
              {p.media.length} 项素材
            </small>
          </div>
          <div className="settingActions">
            <button type="button" className="btn settingBtn" onClick={rename}>
              <Pencil size={14} />
              重命名
            </button>
            <button type="button" className="btn settingBtn" onClick={manage}>
              <Users size={15} />
              管理档案
            </button>
          </div>
        </div>
        <div className="settingRow">
          <div className="settingInfo">
            <b>启动页</b>
            <small>打开本档案时默认进入的工作区</small>
          </div>
          <div className="settingControl">
            <label className="settingSelectLabel">
              <select
                aria-label="启动页"
                value={String(p.prefs.start || "home")}
                onChange={(e) =>
                  update((d) => {
                    d.prefs.start = e.target.value;
                    if (
                      e.target.value !== "battles" &&
                      (d.prefs.scope as Scope)?.kind === "archive"
                    )
                      delete d.prefs.scope;
                  })
                }
              >
                {Object.entries(pages).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>
      {pluginSettings}
      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <HardDrive size={16} aria-hidden />
          备份与本机媒体
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>备份与恢复</b>
              <small>
                {p.game
                  ? "备份包含私密笔记、素材关联和已设置的游戏封面。"
                  : "备份包含私密笔记、回放码和成员信息。"}
                恢复会新建档案，原始媒体需另存并重新连接。
              </small>
            </div>
            <div className="settingControl">
              <div className="settingActions">
                <button
                  ref={backupButton}
                  data-guide="backup"
                  className="btn primary settingBtn"
                  onClick={() =>
                    download(
                      "MatchReel-" + day(Date.now()) + ".json",
                      backup(p),
                    )
                  }
                >
                  备份当前档案
                </button>
                <label
                  className="btn settingBtn"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.currentTarget.querySelector("input")?.click();
                    }
                  }}
                >
                  从备份恢复
                  <input
                    hidden
                    type="file"
                    accept=".json"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        const next = restore(await file.text());
                        const target =
                          gamesIn(db).find((g) => g.id === next.game?.id)
                            ?.name ||
                          next.game?.name ||
                          builtin;
                        if (
                          confirm(
                            "确认恢复至「" +
                              target +
                              "」的新档案？共 " +
                              recordCount(next) +
                              " 条记录、" +
                              next.media.length +
                              " 项素材",
                          )
                        )
                          restoreProfile(next);
                      } catch {
                        notify("备份文件无效，未写入数据");
                      }
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
          <div className="settingRow">
            <div className="settingInfo">
              <b>本机媒体引用</b>
              <small>
                清除后需要重新选择文件。原片、图片、关联和书签都会保留。
              </small>
            </div>
            <div className="settingControl">
              <button
                className="btn settingBtn"
                disabled={!p.media.some((m) => m.kind !== "code")}
                onClick={async () => {
                  const assets = p.media.filter((m) => m.kind !== "code");
                  if (
                    !confirm(
                      "清除 " +
                        assets.length +
                        " 个本机媒体引用缓存？将需要手动重连。",
                    )
                  )
                    return;
                  const results = await Promise.allSettled(
                    assets.map((m) => forgetMedia(p.id, m.id)),
                  );
                  notify(
                    results.some((x) => x.status === "rejected")
                      ? "部分引用未清除，请重试"
                      : "已清除媒体引用缓存",
                  );
                }}
              >
                清除媒体引用缓存
              </button>
            </div>
          </div>
        </div>
      </section>

      {!p.game && (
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
                    onClick={history}
                  >
                    批次与修订
                  </button>
                  <button
                    type="button"
                    className="btn settingBtn"
                    onClick={review}
                  >
                    待核对 {pending} 局
                  </button>
                </div>
              </div>
              {p.demo && (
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
                          <button
                            className="btn settingBtn"
                            onClick={() =>
                              update((d) => {
                                d.prefs.views = views.filter((x) => x !== v);
                                if (
                                  JSON.stringify(v.q) ===
                                  JSON.stringify(d.prefs.scope)
                                )
                                  delete d.prefs.scope;
                              })
                            }
                          >
                            删除
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

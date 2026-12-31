import type { Ref } from "react";
import { HardDrive, Pencil, Users } from "lucide-react";
import type { GameWorkspaceBridge } from "../sdk/v3";
import { backup, download, pages, restore, type Scope } from "./core";
import { gameId, gamesIn, recordCount } from "./games";
import { getRegisteredPlugin } from "./host/registry/builtins";
import { day } from "./labels";
import { forgetMedia } from "./mediaCore";
import type { Actions, Profile } from "./model";
import type { Vault } from "./storage";

export type Saved = { name: string; q: Scope };

type Props = {
  p: Profile;
  db: Vault;
  missingPlugin?: boolean;
  update: Actions["update"];
  notify: (message: string) => void;
  backupButton: Ref<HTMLButtonElement>;
  manage: () => void;
  restoreProfile: (profile: Profile) => void;
  resetDemo?: () => void;
  workspaceApi?: GameWorkspaceBridge | null;
  practice?: boolean;
};

export function ProfileSettings({
  p,
  db,
  missingPlugin = false,
  update,
  notify,
  backupButton,
  manage,
  restoreProfile,
  resetDemo,
  workspaceApi,
  practice = false,
}: Props) {
  const id = gameId(p);
  const plugin = p.game || missingPlugin ? undefined : getRegisteredPlugin(id);
  const gameName = missingPlugin
    ? (p.game?.name ?? id)
    : (p.game?.name ?? plugin?.manifest.name ?? id);
  const ProfileSection = plugin?.settings?.profileSection;
  const backupHint =
    plugin?.data?.backupHint ??
    "备份包含私密笔记、素材关联和已设置的游戏封面。";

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
              {gameName} · {recordCount(p)} 条记录 · {p.media.length} 项素材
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
                {backupHint}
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
                      "Matchstamp-" + day(Date.now()) + ".json",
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
                        const nextId = gameId(next);
                        const target =
                          gamesIn(db).find((g) => g.id === next.game?.id)
                            ?.name ??
                          next.game?.name ??
                          getRegisteredPlugin(nextId)?.manifest.name ??
                          nextId;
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

      {ProfileSection && (
        <ProfileSection
          profile={p as never}
          update={update as never}
          notify={notify}
          practice={practice}
          workspaceApi={workspaceApi}
          resetDemo={resetDemo}
        />
      )}
    </div>
  );
}

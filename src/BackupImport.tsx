import { msg } from "./i18n";
import { useRef, useState } from "react";
import { download, restore } from "./core";
import { gameId, gamesIn, recordCount } from "./games";
import { getRegisteredPlugin } from "./host/registry/builtins";
import type { Profile } from "./model";
import { deleteMigrationCopy, readMigrationCopy, type Vault } from "./storage";

export type RestoreProfiles = (profiles: Profile[]) => void;

export function BackupImport({
  db,
  restoreProfiles,
  notify,
  setup = false,
}: {
  db: Vault;
  restoreProfiles: RestoreProfiles;
  notify: (message: string) => void;
  setup?: boolean;
}) {
  const busy = useRef(false);
  async function importFiles(files: File[]) {
    if (busy.current || !files.length) return;
    busy.current = true;
    const profiles: Profile[] = [];
    const seen = new Set<string>();
    try {
      for (const file of files) {
        const json = await file.text();
        if (seen.has(json)) continue;
        seen.add(json);
        profiles.push(restore(json));
      }
      const summary = profiles.map((profile) => {
        const id = gameId(profile);
        const game =
          gamesIn(db).find((g) => g.id === id)?.name ??
          profile.game?.name ??
          getRegisteredPlugin(id)?.manifest.name ??
          id;
        return msg(
          "{0} · {1} · {2} 条记录、{3} 项素材",
          game,
          profile.name,
          recordCount(profile),
          profile.media.length,
        );
      });
      if (
        confirm(
          msg(
            "确认恢复为 {0} 个新档案？原有档案不会被覆盖。原始媒体需重新连接。\n\n{1}",
            profiles.length,
            summary.join("\n"),
          ),
        )
      )
        restoreProfiles(profiles);
    } catch {
      notify(msg("备份文件无效或版本不支持，未写入数据"));
    } finally {
      busy.current = false;
    }
  }
  return (
    <label
      className="btn settingBtn"
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.currentTarget.querySelector("input")?.click();
        }
      }}
    >
      {setup ? msg("导入旧版备份") : msg("从备份恢复")}
      <input
        hidden
        type="file"
        multiple
        accept=".json"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void importFiles(files);
        }}
      />
    </label>
  );
}

export function MigrationCopy({
  id,
  available,
  removed,
  notify,
}: {
  id: string;
  available: boolean;
  removed: () => void;
  notify: (message: string) => void;
}) {
  const [deleted, setDeleted] = useState(false);
  if (!available && !deleted) return null;
  async function save() {
    try {
      const json = await readMigrationCopy(id);
      if (typeof json !== "string") throw new Error();
      download(msg("Matchstamp-升级前-{0}.json", id), json);
    } catch {
      notify(msg("无法读取升级前副本，请刷新后重试。"));
    }
  }
  async function remove() {
    if (!confirm(msg("删除此档案的升级前副本？当前档案不受影响。"))) return;
    try {
      await deleteMigrationCopy(id);
      setDeleted(true);
      removed();
      notify(msg("已删除升级前副本"));
    } catch {
      notify(msg("未能删除升级前副本，请重试。"));
    }
  }
  return (
    <div className="settingRow">
      <div className="settingInfo">
        <b>{msg("升级前副本")}</b>
        <small>
          {deleted
            ? msg("副本已删除，当前档案已保留。")
            : msg("仅保存在此浏览器。删除档案时一并清除。")}
        </small>
      </div>
      <div className="settingControl">
        <div className="settingActions">
          <button
            className="btn settingBtn"
            type="button"
            disabled={deleted}
            onClick={save}
          >
            {msg("下载副本")}
          </button>
          <button
            className="btn settingBtn"
            type="button"
            disabled={deleted}
            onClick={remove}
          >
            {msg("删除副本")}
          </button>
        </div>
      </div>
    </div>
  );
}

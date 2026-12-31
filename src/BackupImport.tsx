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
        return (
          game +
          " · " +
          profile.name +
          " · " +
          recordCount(profile) +
          " 条记录、" +
          profile.media.length +
          " 项素材"
        );
      });
      if (
        confirm(
          "确认恢复为 " +
            profiles.length +
            " 个新档案？原有档案不会被覆盖。原始媒体需重新连接。\n\n" +
            summary.join("\n"),
        )
      )
        restoreProfiles(profiles);
    } catch {
      notify("备份文件无效或版本不支持，未写入数据");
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
      {setup ? "导入旧版备份" : "从备份恢复"}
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
      download("Matchstamp-升级前-" + id + ".json", json);
    } catch {
      notify("无法读取升级前副本，请刷新后重试。");
    }
  }
  async function remove() {
    if (!confirm("删除此档案的升级前副本？当前档案不受影响。")) return;
    try {
      await deleteMigrationCopy(id);
      setDeleted(true);
      removed();
      notify("已删除升级前副本");
    } catch {
      notify("未能删除升级前副本，请重试。");
    }
  }
  return (
    <div className="settingRow">
      <div className="settingInfo">
        <b>升级前副本</b>
        <small>
          {deleted
            ? "副本已删除，当前档案已保留。"
            : "仅保存在此浏览器。删除档案时一并清除。"}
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
            下载副本
          </button>
          <button
            className="btn settingBtn"
            type="button"
            disabled={deleted}
            onClick={remove}
          >
            删除副本
          </button>
        </div>
      </div>
    </div>
  );
}

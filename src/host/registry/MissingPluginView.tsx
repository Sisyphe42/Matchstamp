import { msg } from "../../i18n";
import { Download, Gamepad2, PackageX, Puzzle } from "lucide-react";
import type { Profile } from "../../model";
import { recordCount } from "../../games";
import { catalog } from "./catalog";
import "./pluginManager.css";

type Props = {
  gameId: string;
  profiles: Profile[];
  onBackup: (profile: Profile) => void;
  onOpenManager: () => void;
  onSwitchGame: () => void;
};

export function MissingPluginView({
  gameId,
  profiles,
  onBackup,
  onOpenManager,
  onSwitchGame,
}: Props) {
  const totalRecords = profiles.reduce((sum, p) => sum + recordCount(p), 0);
  const totalMedia = profiles.reduce((sum, p) => sum + p.media.length, 0);
  const entry = catalog.find((item) => item.id === gameId);
  return (
    <section
      className="panel missingPlugin"
      role="status"
      aria-label={msg("缺少游戏插件")}
    >
      <div className="missingPluginHeader">
        <PackageX size={28} aria-hidden="true" />
        <div>
          <h2>
            {msg("缺少游戏插件 ·")} {entry?.name ?? gameId}
          </h2>
          <small className="muted">
            {msg("原有档案、记录与素材关联已保留。")}
          </small>
        </div>
      </div>
      <p>
        {entry
          ? msg("在插件管理中下载并安装对应插件，即可继续使用这些档案。")
          : msg(
              "在插件管理中上传 .mspkg 文件或同步开发目录，即可继续使用这些档案。",
            )}
      </p>
      <div className="missingPluginStats">
        <span>{msg("保留档案 {0} 份", profiles.length)}</span>
        <span>{msg("保留记录 {0} 条", totalRecords)}</span>
        <span>{msg("保留素材关联 {0} 项", totalMedia)}</span>
      </div>
      <div className="missingPluginActions">
        <button type="button" className="btn primary" onClick={onOpenManager}>
          <Puzzle size={16} aria-hidden="true" />
          {msg("前往插件管理安装")}
        </button>
        <button type="button" className="btn" onClick={onSwitchGame}>
          <Gamepad2 size={16} aria-hidden="true" />
          {msg("切换游戏")}
        </button>
        {profiles.map((profile) => (
          <button
            key={profile.id}
            type="button"
            className="btn"
            onClick={() => onBackup(profile)}
          >
            <Download size={16} aria-hidden="true" />
            {msg("备份 {0}", profile.name)}
          </button>
        ))}
      </div>
    </section>
  );
}

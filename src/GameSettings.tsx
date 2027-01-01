import { msg } from "./i18n";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  Check,
  Gamepad2,
  Pencil,
  Puzzle,
  SlidersHorizontal,
  UserRound,
  Users,
} from "lucide-react";
import type { GameWorkspaceBridge } from "../sdk/v3";
import { gameStyles } from "./GamePicker";
import { gameId, profilesFor, recordCount } from "./games";
import { CoverImage, Poster } from "./Generic";
import { getRegisteredPlugin } from "./host/registry/builtins";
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
    <div className="settingsNav" role="group" aria-label={msg("设置分类")}>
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
            {msg(name)}
          </button>
        ))}
    </div>
  );
}

export function GameSettings({
  profile,
  db,
  guide,
  edit,
  choose,
  rich,
  online,
  notify,
  practice = false,
  workspaceApi,
}: {
  profile: Profile;
  db: Vault;
  guide: ReactNode;
  edit: () => void;
  choose: (p: Profile) => void;
  rich: boolean;
  online: boolean;
  notify: (message: string) => void;
  practice?: boolean;
  workspaceApi?: GameWorkspaceBridge | null;
}) {
  const id = gameId(profile);
  const game = profile.game;
  const plugin = game ? undefined : getRegisteredPlugin(id);
  const CoverArt = plugin?.appearance?.coverArt;
  const GameSection = plugin?.settings?.gameSection;
  const profiles = profilesFor(db, id);
  const displayName = game?.name ?? plugin?.manifest.name ?? id;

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
            ) : CoverArt ? (
              <CoverArt />
            ) : (
              <Poster style="arena" />
            )}
          </div>
          <div className="settingInfo">
            <h2>{displayName}</h2>
            <small>
              {game
                ? msg(
                    "{0}主题 · 名称、封面和主题由本游戏的所有档案共用",
                    msg(gameStyles[game.style]),
                  )
                : msg("内置游戏 · {0} 个档案", profiles.length)}
            </small>
          </div>
        </div>
        {game && (
          <button type="button" className="btn settingBtn" onClick={edit}>
            <Pencil size={14} />
            {msg("编辑游戏")}
          </button>
        )}
        {guide}
      </section>
      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Users size={16} aria-hidden="true" />
          {msg("本游戏的档案")}
        </h2>
        <div className="settingsCard">
          {profiles.map((p) => {
            const stats =
              !game && plugin?.data?.formatProfileStats
                ? plugin.data.formatProfileStats(p)
                : msg(
                    "{0} 条记录 · {1} 项素材",
                    recordCount(p),
                    p.media.length,
                  );
            return (
              <div className="settingRow" key={p.id}>
                <div className="settingInfo">
                  <b>{p.name}</b>
                  <small>{stats}</small>
                </div>
                {p.id === profile.id ? (
                  <span className="settingsCurrent">
                    <Check size={15} />
                    {msg("当前档案")}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn settingBtn"
                    aria-label={msg("切换到档案 {0}", p.name)}
                    onClick={() => choose(p)}
                  >
                    {msg("切换")}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
      {GameSection && (
        <GameSection
          gameId={id}
          game={game}
          profile={profile}
          profiles={profiles as never}
          online={online}
          notify={notify}
          practice={practice}
          workspaceApi={workspaceApi}
        />
      )}
    </div>
  );
}

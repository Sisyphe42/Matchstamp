import { GameGlyph } from "./community";
import { gameBadge } from "./Stickers";
import { useState } from "react";
import { Check, ChevronsUpDown, Plus, Pencil } from "lucide-react";
import { Modal } from "./Home";
import { Poster } from "./Generic";
import { InkArt } from "./InkArt";
import {
  gamesIn,
  pickProfile,
  profilesFor,
  defaultGameId,
  gameId,
  newGame,
} from "./games";
import { blank } from "./core";
import type { Game, Profile } from "./model";
import type { Vault } from "./storage";

const styles = {
  arcade: "街机",
  racing: "竞速",
  arena: "竞技",
  tactics: "战术",
};
export const builtin = "斯普拉遁 3";

export function GameButton({ p, show }: { p: Profile; show: () => void }) {
  const style = p.game?.style || "ink";
  return (
    <button
      className="gameButton"
      aria-label="切换游戏"
      title={p.game?.name || builtin}
      onClick={show}
    >
      <i data-skin={style}>
        {p.game ? <GameGlyph style={style} /> : <img src={gameBadge} alt="" />}
      </i>
      <span>
        <b>{p.game?.name || builtin}</b>
        <small>切换游戏</small>
      </span>
      <ChevronsUpDown size={16} />
    </button>
  );
}

export function ThemeSwitch({
  rich,
  toggle,
}: {
  rich: boolean;
  toggle: (rich: boolean) => void;
}) {
  return (
    <label className="themeSwitch">
      <input
        type="checkbox"
        aria-label="游戏主题"
        checked={rich}
        onChange={(e) => toggle(e.target.checked)}
      />
      游戏主题 <small>{rich ? "显示插画与主题配色" : "使用简洁界面"}</small>
    </label>
  );
}

type Props = {
  p: Profile;
  db: Vault;
  close: () => void;
  choose: (profile: Profile, add?: boolean) => void;
  change: (game: Game) => void;
  remove: (game: Game, profiles: Profile[]) => void;
  rich: boolean;
  toggle: (rich: boolean) => void;
};
export function GamePicker({
  p,
  db,
  close,
  choose,
  change,
  remove,
  rich,
  toggle,
}: Props) {
  const [editing, set] = useState<Game>(),
    [error, fail] = useState("");
  const active = gameId(p);
  const shelf = [undefined, ...gamesIn(db)];
  function open(item?: Game) {
    set(item);
    fail("");
  }
  return (
    <Modal
      title={editing ? (editing.id ? "编辑游戏" : "添加游戏") : "切换游戏"}
      close={close}
    >
      {editing ? (
        <form
          className="gameForm"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              if (editing.id) change(editing);
              else
                choose(
                  {
                    ...blank("我的档案"),
                    game: newGame(editing.name, editing.style, db),
                  },
                  true,
                );
            } catch (e) {
              fail((e as Error).message);
            }
          }}
        >
          <label>
            游戏名称
            <input
              autoFocus
              aria-label="游戏名称"
              required
              placeholder="输入游戏名称"
              value={editing.name}
              onChange={(e) => set({ ...editing, name: e.target.value })}
            />
          </label>
          <div>选择主题</div>
          <div className="gameStyles">
            {(Object.keys(styles) as Game["style"][]).map((style) => (
              <button
                type="button"
                key={style}
                aria-pressed={editing.style === style}
                data-skin={style}
                onClick={() => set({ ...editing, style })}
              >
                <span className="cover">
                  <Poster style={style} />
                </span>
                {styles[style]}
              </button>
            ))}
          </div>
          <p className="muted">
            主题只改变外观。所有自建游戏都可手记对局、分析战绩、关联录像和写复盘，暂不支持专属数据导入。
          </p>
          {error && (
            <p role="alert" className="danger">
              {error}
            </p>
          )}
          <div className="row wrap">
            {editing.id && active !== editing.id && (
              <button
                type="button"
                className="danger"
                onClick={() => remove(editing, profilesFor(db, editing.id))}
              >
                删除游戏
              </button>
            )}
            <div className="spacer" />
            <button type="button" className="btn" onClick={() => open()}>
              返回
            </button>
            <button className="btn primary">
              {editing.id ? "保存修改" : "创建并切换"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="shelf">
            {shelf.map((game) => {
              const id = game?.id || defaultGameId,
                name = game?.name || builtin;
              const last = id === active ? p : pickProfile(db, id);
              return (
                <div
                  key={id}
                  className="gameCard"
                  data-skin={game?.style || "ink"}
                >
                  <button
                    className="loadGame"
                    aria-label={"切换到" + name}
                    aria-pressed={active === id}
                    onClick={() =>
                      active === id
                        ? close()
                        : choose(last || blank("我的档案"), !last)
                    }
                  >
                    <span className="cover">
                      {game ? <Poster style={game.style} /> : <InkArt />}
                    </span>
                    <span className="gameInfo">
                      <b>{name}</b>
                      <small>
                        {last?.name || "新档案"} · {last?.battles.length || 0}{" "}
                        局
                      </small>
                    </span>
                    {active === id && (
                      <span className="selectedGame">
                        <Check size={14} />
                        当前
                      </span>
                    )}
                  </button>
                  {game && (
                    <button
                      aria-label={"编辑" + name}
                      title="编辑游戏"
                      className="editGame"
                      onClick={() => open(game)}
                    >
                      <Pencil size={16} />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              className="addGame"
              onClick={() => open({ name: "", style: "arcade", id: "" })}
            >
              <Plus size={25} />
              添加游戏
            </button>
          </div>
          <p className="muted shelfNote">
            每款游戏单独保存战绩和素材，切换时打开上次使用的档案。
          </p>
          <ThemeSwitch rich={rich} toggle={toggle} />
        </>
      )}
    </Modal>
  );
}

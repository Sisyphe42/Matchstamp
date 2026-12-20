import { GameGlyph } from "./community";
import { gameBadge } from "./Stickers";
import { useRef, useState } from "react";
import { Check, ChevronsUpDown, Plus, Pencil, ImagePlus } from "lucide-react";
import { Modal } from "./Home";
import { Poster, CoverImage } from "./Generic";
import { readCover } from "./covers";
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
  const picker = useRef<HTMLInputElement>(null);
  const [reading, busy] = useState(false);
  const cover = editing?.cover;
  async function load(file: File) {
    fail("");
    busy(true);
    try {
      const image = await readCover(file);
      set((g) => g && { ...g, cover: image });
    } catch (e) {
      fail(e instanceof Error ? e.message : "无法读取图片。");
    } finally {
      busy(false);
    }
  }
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
            if (reading) return;
            try {
              if (editing.id) change(editing);
              else
                choose(
                  {
                    ...blank("我的档案"),
                    game: newGame(editing.name, editing.style, db, cover),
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
          <div className="coverTools" data-skin={editing.style}>
            <div className="row wrap">
              <input
                hidden
                ref={picker}
                type="file"
                aria-label="选择封面"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void load(file);
                }}
              />
              <button
                className="btn"
                type="button"
                disabled={reading}
                onClick={() => picker.current?.click()}
              >
                <ImagePlus size={16} />
                {reading ? "读取中…" : cover ? "更换封面" : "选择封面"}
              </button>
              {cover ? (
                <button
                  type="button"
                  disabled={reading}
                  className="danger"
                  onClick={() => {
                    set({ ...editing, cover: undefined });
                    fail("");
                  }}
                >
                  移除封面
                </button>
              ) : (
                <small>静态 JPG、PNG、WebP，最多 10 MB</small>
              )}
            </div>
            {cover && (
              <>
                <div className="coverAdjust">
                  <div className="coverPreview">
                    <CoverImage cover={cover} />
                  </div>
                  <div className="focusControls">
                    {(["x", "y"] as const).map((axis) => (
                      <label key={axis}>
                        {axis === "x" ? "水平焦点" : "垂直焦点"}
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={cover[axis]}
                          onChange={(e) =>
                            set({
                              ...editing,
                              cover: {
                                ...cover,
                                [axis]: e.target.valueAsNumber,
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>
                <small>
                  同一游戏的所有档案共用封面。缩略图会随档案备份，原图不保存。
                </small>
              </>
            )}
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
                disabled={reading}
                onClick={() => remove(editing, profilesFor(db, editing.id))}
              >
                删除游戏
              </button>
            )}
            <div className="spacer" />
            <button
              type="button"
              className="btn"
              disabled={reading}
              onClick={() => open()}
            >
              返回
            </button>
            <button className="btn primary" disabled={reading}>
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
                      {game?.cover ? (
                        <CoverImage cover={game.cover} />
                      ) : game ? (
                        <Poster style={game.style} />
                      ) : (
                        <InkArt />
                      )}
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

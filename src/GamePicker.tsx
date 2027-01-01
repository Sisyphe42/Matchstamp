import { msg } from "./i18n";
import { GameGlyph } from "./community";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronsUpDown,
  Plus,
  Pencil,
  ImagePlus,
  Move,
  RotateCcw,
} from "lucide-react";
import { Modal } from "./Modal";
import { Poster, CoverImage } from "./Generic";
import { readCover } from "./covers";
import {
  getRegisteredPlugin,
  listActivePlugins,
} from "./host/registry/builtins";
import {
  gamesIn,
  pickProfile,
  profilesFor,
  recordCount,
  defaultGameId,
  gameId,
  newGame,
} from "./games";
import { blank } from "./core";
import type { Game, GameCover, Profile } from "./model";
import type { Vault } from "./storage";

export const gameStyles = {
  arcade: "街机",
  racing: "竞速",
  arena: "竞技",
  tactics: "战术",
} as const;

export function GameButton({
  p,
  show,
  missing = false,
}: {
  p: Profile;
  show: () => void;
  missing?: boolean;
}) {
  const id = gameId(p);
  const plugin = p.game ? undefined : getRegisteredPlugin(id);
  const style = p.game?.style || plugin?.appearance?.skin || "arena";
  const label = missing
    ? p.game?.name ?? id
    : p.game?.name ?? plugin?.manifest.name ?? id;
  const icon = plugin?.appearance?.icon;
  return (
    <button
      className="gameButton"
      aria-label={msg("切换游戏")}
      aria-haspopup="dialog"
      title={label}
      onClick={show}
    >
      <i data-skin={style}>
        {icon && !missing ? <img src={icon} alt="" /> : <GameGlyph style={style} />}
      </i>
      <span>
        <b>{label}</b>
        <small>{missing ? msg("缺少插件") : msg("切换游戏")}</small>
      </span>
      <ChevronsUpDown size={16} />
    </button>
  );
}

function CoverFraming({
  cover,
  change,
}: {
  cover: GameCover;
  change: (cover: GameCover) => void;
}) {
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    dx: number;
    dy: number;
  } | null>(null);
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  return (
    <div className="coverAdjust">
      <div
        className="coverPreview"
        title={msg("拖动图片调整取景，也可使用焦点滑块")}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          const area = e.currentTarget;
          const img = area.querySelector("img");
          if (!img?.naturalWidth) return;
          // The scaled, cover-fitted image moves by its cropped width/height
          // when object-position and transform-origin go from 0 to 100%.
          const box = area.getBoundingClientRect();
          const scaled = img.getBoundingClientRect();
          const ratio = img.naturalWidth / img.naturalHeight;
          const dx =
            (Math.max(scaled.width, scaled.height * ratio) - box.width) / 100;
          const dy =
            (Math.max(scaled.height, scaled.width / ratio) - box.height) / 100;
          if (dx <= 0 || dy <= 0) return;
          drag.current = {
            id: e.pointerId,
            x: e.clientX + cover.x * dx,
            y: e.clientY + cover.y * dy,
            dx,
            dy,
          };
          area.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId || !e.buttons) return;
          change({
            ...cover,
            x: clamp((d.x - e.clientX) / d.dx),
            y: clamp((d.y - e.clientY) / d.dy),
          });
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <CoverImage cover={cover} />
        <span>
          <Move size={14} />
          {msg("拖动取景")}
        </span>
      </div>
      <div className="focusControls">
        {(["x", "y"] as const).map((axis) => (
          <label key={axis}>
            {axis === "x" ? msg("水平焦点") : msg("垂直焦点")}
            <span aria-hidden="true">{cover[axis]}%</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={cover[axis]}
              aria-valuetext={cover[axis] + "%"}
              onChange={(e) =>
                change({ ...cover, [axis]: e.target.valueAsNumber })
              }
            />
          </label>
        ))}
      </div>
    </div>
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
        aria-label={msg("游戏主题")}
        checked={rich}
        onChange={(e) => toggle(e.target.checked)}
      />
      {msg("游戏主题")} <small>{rich ? msg("显示插画与主题配色") : msg("使用简洁界面")}</small>
    </label>
  );
}

type Props = {
  p: Profile;
  db: Vault;
  editCurrent?: boolean;
  createOnly?: boolean;
  builtinInstalled?: boolean;
  missingPluginIds?: ReadonlySet<string>;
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
  editCurrent,
  createOnly,
  builtinInstalled = true,
  missingPluginIds,
  close,
  choose,
  change,
  remove,
  rich,
  toggle,
}: Props) {
  const [editing, set] = useState<Game | undefined>(
      createOnly ? { name: "", style: "arcade", id: "" } : editCurrent ? p.game : undefined,
    ),
    [error, fail] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const returnTo = useRef<HTMLButtonElement>(null);
  const [origin, setOrigin] = useState<string>();
  const editingForm = !!editing;
  useEffect(() => {
    if (!editingForm) returnTo.current?.focus();
  }, [editingForm]);
  const [reading, busy] = useState(false);
  const cover = editing?.cover;
  async function load(file: File) {
    fail("");
    busy(true);
    try {
      const image = await readCover(file);
      set((g) => g && { ...g, cover: image });
    } catch (e) {
      fail(e instanceof Error ? e.message : msg("无法读取图片。"));
    } finally {
      busy(false);
    }
  }
  const active = gameId(p);
  const builtinEntries = listActivePlugins()
    .filter((mod) => mod.manifest.id !== "generic" && mod.manifest.builtin)
    .map((mod) => ({ id: mod.manifest.id, plugin: mod }));
  const knownBuiltinIds = new Set(builtinEntries.map((entry) => entry.id));
  const customGames = gamesIn(db);
  const customGameIds = new Set(customGames.map((g) => g.id));
  const missingProfileGameIds = [
    ...new Set(
      db.profiles
        .filter((profile) => !profile.game)
        .map((profile) => gameId(profile)),
    ),
  ].filter(
    (id) =>
      !knownBuiltinIds.has(id) &&
      !customGameIds.has(id) &&
      (builtinInstalled || profilesFor(db, id).length > 0),
  );
  const shelf: ({ id: string; game?: Game })[] = [
    ...builtinEntries.map(({ id }) => ({ id })),
    ...missingProfileGameIds.map((id) => ({ id })),
    ...customGames.map((game) => ({ id: game.id, game })),
  ];
  function open(item?: Game) {
    if (item) setOrigin(item.id);
    set(item);
    fail("");
  }
  return (
    <Modal
      title={editing ? (editing.id ? msg("编辑游戏") : msg("添加游戏")) : msg("切换游戏")}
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
                    ...blank(msg("我的档案")),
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
            {msg("游戏名称")}
            <input
              autoFocus
              aria-label={msg("游戏名称")}
              required
              placeholder={msg("输入游戏名称")}
              value={editing.name}
              onChange={(e) => set({ ...editing, name: e.target.value })}
            />
          </label>
          <div className="styleHeading">
            {msg("选择主题")} <small>{msg("只改变外观")}</small>
          </div>
          <div
            className="gameStyles"
            role="group"
            aria-label={msg("选择主题")}
            onKeyDown={(e) => {
              if (e.altKey || e.ctrlKey || e.metaKey) return;
              const step =
                e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
              if (!step) return;
              const buttons = Array.from(
                e.currentTarget.querySelectorAll("button"),
              );
              const next =
                buttons[
                  (buttons.indexOf(e.target as HTMLButtonElement) +
                    step +
                    buttons.length) %
                    buttons.length
                ];
              e.preventDefault();
              next.focus();
              next.click();
            }}
          >
            {(Object.keys(gameStyles) as Game["style"][]).map((style) => (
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
                <span className="styleName">
                  {editing.style === style && (
                    <Check size={14} strokeWidth={3} aria-hidden="true" />
                  )}
                  {msg(gameStyles[style])}
                </span>
              </button>
            ))}
          </div>
          <div className="coverTools" data-skin={editing.style}>
            <div className="row wrap">
              <input
                hidden
                ref={picker}
                type="file"
                aria-label={msg("选择封面")}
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
                {reading ? msg("读取中…") : cover ? msg("更换封面") : msg("选择封面")}
              </button>
              {cover ? (
                <>
                  <button
                    type="button"
                    disabled={reading}
                    onClick={() =>
                      set({ ...editing, cover: { ...cover, x: 50, y: 50 } })
                    }
                  >
                    <RotateCcw size={14} />
                    {msg("居中")}
                  </button>
                  <button
                    type="button"
                    disabled={reading}
                    className="danger"
                    onClick={() => {
                      set({ ...editing, cover: undefined });
                      fail("");
                    }}
                  >
                    {msg("移除封面")}
                  </button>
                </>
              ) : (
                <small>{msg("静态 JPG、PNG、WebP，最多 10 MB")}</small>
              )}
            </div>
            {cover && (
              <>
                <CoverFraming
                  cover={cover}
                  change={(cover) => set({ ...editing, cover })}
                />
                <small>
                  {msg("此游戏的所有档案共用封面。备份含缩略图和取景位置，请另存原图。")}
                </small>
              </>
            )}
          </div>
          {!editing.id && (
            <p className="muted gameScope">
              {msg("可手记对局、分析战绩、关联录像和写复盘。暂不支持专属数据导入。")}
            </p>
          )}
          {error && (
            <p role="alert" className="danger">
              {error}
            </p>
          )}
          <div className="row wrap gameActions">
            {editing.id && active !== editing.id && (
              <button
                type="button"
                className="danger"
                disabled={reading}
                onClick={() => remove(editing, profilesFor(db, editing.id))}
              >
                {msg("删除游戏")}
              </button>
            )}
            <div className="spacer" />
            <button
              type="button"
              className="btn"
              disabled={reading}
              onClick={editCurrent || createOnly ? close : () => open()}
            >
              {editCurrent || createOnly ? msg("取消") : msg("返回")}
            </button>
            <button className="btn primary" disabled={reading}>
              {editing.id ? msg("保存修改") : msg("创建并切换")}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="muted shelfNote">
            {msg("各游戏的战绩和素材独立保存。切换时会打开上次使用的档案。")}
          </p>
          <div className="shelf">
            {shelf.map(({ id, game }) => {
              const plugin = game ? undefined : getRegisteredPlugin(id);
              const missing = Boolean(missingPluginIds?.has(id));
              const name = game?.name ?? (missing ? id : plugin?.manifest.name ?? id);
              const CoverArt = plugin?.appearance?.coverArt;
              const last = id === active ? p : pickProfile(db, id);
              const records = missing
                ? msg("缺少插件 · {0} 条记录", (last ? recordCount(last) : 0))
                : msg("{0} 条记录", (last ? recordCount(last) : 0));
              return (
                <div
                  key={id}
                  className="gameCard"
                  data-skin={game?.style ?? plugin?.appearance?.skin ?? "arena"}
                >
                  <button
                    className="loadGame"
                    ref={
                      origin === undefined && active === id
                        ? returnTo
                        : undefined
                    }
                    title={name + " · " + (last?.name || msg("新档案"))}
                    aria-label={msg("切换到{0}", name)}
                    aria-description={(last?.name || msg("新档案")) + " · " + records}
                    aria-pressed={active === id}
                    onClick={() =>
                      active === id
                        ? close()
                        : choose(last || blank(msg("我的档案")), !last)
                    }
                  >
                    <span className="cover">
                      {game?.cover ? (
                        <CoverImage cover={game.cover} />
                      ) : game ? (
                        <Poster style={game.style} />
                      ) : missing || !CoverArt ? (
                        <Poster style="arena" />
                      ) : (
                        <CoverArt />
                      )}
                    </span>
                    <span className="gameInfo">
                      <b>{name}</b>
                      <small>
                        <span>{last?.name || msg("新档案")}</span>
                        <span>{records}</span>
                      </small>
                    </span>
                    {active === id && (
                      <span className="selectedGame">
                        <Check size={14} />
                        {msg("当前")}
                      </span>
                    )}
                  </button>
                  {game && (
                    <button
                      aria-label={msg("编辑{0}", name)}
                      title={msg("编辑游戏")}
                      className="editGame"
                      ref={origin === id ? returnTo : undefined}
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
              ref={origin === "" ? returnTo : undefined}
              onClick={() => open({ name: "", style: "arcade", id: "" })}
            >
              <Plus size={25} />
              {msg("添加游戏")}
            </button>
          </div>
          <ThemeSwitch rich={rich} toggle={toggle} />
        </>
      )}
    </Modal>
  );
}

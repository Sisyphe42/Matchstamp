import { getLanguage, msg } from "./i18n";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clapperboard,
  Download,
  Film,
  ListVideo,
  Star,
  Trash2,
} from "lucide-react";
import type { Actions, Battle, Highlight, Media, Profile } from "./model";
import { gameId } from "./games";
import { resolveGamePlugin } from "./host/registry/builtins";
import { clock, parseClock, localFiles, mediaKey } from "./mediaCore";
import type { analysisFor } from "./videoAnalysis";
import {
  clipsFor,
  highlightError,
  cueTitle,
  cueEvidence,
  clipTitle,
  recordFor,
  reelFor,
  removeHighlight,
  saveHighlight,
  savedClips,
  type Clip,
} from "./highlights";
import { ClipPlayer, ExportDialog } from "./HighlightPlayer";
import "./highlights.css";

export type HighlightScope = {
  id: string;
  name: string;
  game: string;
  gameName: string;
};
export type HighlightView = {
  id?: string;
  media?: string;
  draft?: Highlight;
  token?: number;
};
type Props = Actions & {
  view: HighlightView;
  scopes: HighlightScope[];
  switchProfile: (id: string) => void;
  reconnectFile: (m: Media) => void;
  resolveAnalysis: typeof analysisFor;
  back: () => void;
};

const sourceNames = {
  local: "本机推荐",
  manual: "手动",
  external: "外部 AI 建议",
  builtin: "内置 AI 建议",
} as const;
const states = {
  pending: "待确认",
  accepted: "已收录",
  ignored: "已忽略",
} as const;
const keyOf = ({ media, highlight }: Clip) =>
  JSON.stringify([media.id, highlight.id]);
const recordName = (b: Battle, formatMode?: (mode: string) => string) =>
  [
    b.title || b.stage,
    b.mode && (formatMode ? formatMode(b.mode) : b.mode),
    b.time && new Date(b.time).toLocaleString(getLanguage()),
  ]
    .filter(Boolean)
    .join(" · ") || msg("未命名对局");
const sourceFile = (p: Profile, m: Media) =>
  localFiles.get(mediaKey(p.id, m.id));

export function Highlights(props: Props) {
  const {
    profile: p,
    view,
    scopes,
    switchProfile,
    resolveAnalysis,
    update,
    back,
  } = props;
  const [selected, select] = useState(
    view.id && JSON.stringify([view.media, view.id]),
  );
  const formatMode = resolveGamePlugin(gameId(p)).media?.formatModeLabel;
  const [filter, setFilter] = useState(() =>
    p.media
      .find((m) => m.id === view.media)
      ?.highlights?.find((h) => h.id === view.id)?.state === "ignored"
      ? "ignored"
      : "all",
  );
  const [mediaId, setMedia] = useState(view.id ? "" : (view.media ?? ""));
  const [tag, setTag] = useState("");
  const [record, setRecord] = useState("");
  const [draft, setDraft] = useState(view.draft);
  const [output, setOutput] = useState<Clip[]>();
  const [revision, redraw] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    const stops = p.media.flatMap((m) => {
      const file = sourceFile(p, m);
      if (!file || m.kind !== "video") return [];
      const analysis = resolveAnalysis(file, gameId(p));
      return [
        analysis.subscribe(() => {
          if (analysis.snapshot().status !== "running") redraw();
        }),
      ];
    });
    return () => stops.forEach((fn) => fn());
  }, [p.media, p.game, resolveAnalysis]);
  const all = useMemo(
    () =>
      p.media.flatMap((m) => {
        if (m.kind !== "video") return [];
        const file = sourceFile(p, m);
        const scan = file
          ? resolveAnalysis(file, gameId(p)).snapshot().result
          : undefined;
        return clipsFor(p, m, scan);
      }),
    [p.media, p.aiReviews, p.game, resolveAnalysis, revision],
  );
  const games = new Map(scopes.map((s) => [s.game, s.gameName]));
  const tags = new Set(all.flatMap(({ highlight: h }) => h.tags ?? []));
  const records = new Set(
    all.flatMap((row) => [recordFor(row), row.highlight.noteBattleId]),
  );
  const reel = reelFor(p);
  const sorting = filter === "reel";
  const list = sorting
    ? reel
    : all.filter((row) => {
        const { media, highlight: h } = row;
        return (
          (!mediaId || media.id === mediaId) &&
          (!record || recordFor(row) === record || h.noteBattleId === record) &&
          (!tag || h.tags?.includes(tag)) &&
          (filter === "all"
            ? h.state !== "ignored"
            : filter === "favorite"
              ? h.favorite && h.state === "accepted"
              : filter === h.state)
        );
      });
  const original = draft && p.media.find((m) => m.id === view.media);
  const current =
    original && draft
      ? { media: original, highlight: draft }
      : (list.find((row) => keyOf(row) === selected) ?? list[0]);
  const activeKey = current && keyOf(current);
  useEffect(() => {
    if (!draft && selected !== activeKey) select(activeKey);
  }, [activeKey, draft, selected]);
  function choose(row: Clip) {
    setDraft(undefined);
    select(keyOf(row));
  }
  function changeFilter(value: string) {
    setDraft(undefined);
    setFilter(value);
    select(undefined);
  }
  function move(i: number, direction: number) {
    update((profile) => {
      const ids = profile.highlightReel;
      if (!ids || ids[i] !== reel[i].highlight.id || !ids[i + direction])
        return;
      [ids[i], ids[i + direction]] = [ids[i + direction], ids[i]];
    });
  }
  return (
    <>
      <div className="hl-filters row wrap">
        {scopes.length > 1 && (
          <>
            <select
              aria-label={msg("筛选游戏")}
              value={gameId(p)}
              onChange={(e) =>
                switchProfile(scopes.find((s) => s.game === e.target.value)!.id)
              }
            >
              {Array.from(games, ([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <select
              aria-label={msg("筛选档案")}
              value={p.id}
              onChange={(e) => switchProfile(e.target.value)}
            >
              {scopes
                .filter((s) => s.game === gameId(p))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </>
        )}
        {!sorting && (
          <>
            <select
              aria-label={msg("筛选录像")}
              value={mediaId}
              onChange={(e) => {
                setMedia(e.target.value);
                setDraft(undefined);
              }}
            >
              <option value="">{msg("全部录像")}</option>
              {p.media
                .filter((m) => m.kind === "video")
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
            <select
              aria-label={msg("筛选对局")}
              value={record}
              onChange={(e) => {
                setRecord(e.target.value);
                setDraft(undefined);
              }}
            >
              <option value="">{msg("全部对局")}</option>
              {p.battles
                .filter((b) => records.has(b.id))
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {recordName(b, formatMode)}
                  </option>
                ))}
            </select>
            <select
              aria-label={msg("筛选标签")}
              value={tag}
              onChange={(e) => {
                setTag(e.target.value);
                setDraft(undefined);
              }}
            >
              <option value="">{msg("全部标签")}</option>
              {[...tags].map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      <div className="hl-grid">
        <section className="panel hl-index">
          <div className="hl-tabs">
            {Object.entries({
              all: msg("全部"),
              pending: msg("待确认"),
              accepted: msg("已收录"),
              favorite: msg("收藏"),
              ignored: msg("已忽略"),
              reel: msg("集锦 · {0}", reel.length),
            }).map(([key, label]) => (
              <button
                key={key}
                aria-pressed={key === filter}
                onClick={() => changeFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {sorting && reel.length > 0 && (
            <button className="btn primary" onClick={() => setOutput(reel)}>
              <Download /> {msg("导出集锦")}
            </button>
          )}
          <div className="hl-list">
            {list.map((row, i) => {
              const { media, highlight: h } = row;
              return (
                <div className="hl-entry" key={keyOf(row)}>
                  <button
                    aria-current={!!current && keyOf(row) === keyOf(current)}
                    onClick={() => choose(row)}
                  >
                    <span>
                      {sorting && i + 1 + ". "}
                      {h.favorite && "★ "}
                      {clipTitle(h)}
                    </span>
                    <small>
                      {clock(h.start)} – {clock(h.end)} · {msg(states[h.state])}
                    </small>
                    <small>
                      {msg(sourceNames[h.source])} · {media.name}
                    </small>
                  </button>
                  {sorting && (
                    <div>
                      <button
                        aria-label={msg("上移 {0}", h.title)}
                        disabled={!i}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp size={16} />
                      </button>
                      <button
                        aria-label={msg("下移 {0}", h.title)}
                        disabled={i === list.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown size={16} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {!list.length && (
              <p className="muted">
                {sorting
                  ? msg("从已收录的片段中选择「加入集锦」。")
                  : msg("当前没有符合条件的片段。")}
              </p>
            )}
          </div>
        </section>
        {current ? (
          <ClipEditor
            key={keyOf(current)}
            {...props}
            row={current}
            exporting={!!output}
            exportOne={() => setOutput([current])}
            saved={(h) => {
              setDraft(undefined);
              if (filter === "ignored" || filter === "pending")
                changeFilter("accepted");
              if (tag && !h.tags?.includes(tag)) setTag("");
              if (
                record &&
                recordFor({ ...current, highlight: h }) !== record &&
                h.noteBattleId !== record
              )
                setRecord("");
              select(keyOf({ ...current, highlight: h }));
            }}
          />
        ) : (
          <section className="panel ml-empty">
            <Clapperboard size={36} />
            <h3>
              {sorting
                ? msg("集锦还没有片段")
                : all.length
                  ? msg("没有匹配的高光")
                  : msg("还没有高光片段")}
            </h3>
            <p className="muted">
              {sorting
                ? msg("收录片段后，可以在这里调整顺序、连播和导出。")
                : msg("打开录像，解析视频或添加书签，即可查看推荐。")}
            </p>
            <button className="btn" onClick={back}>
              <Film />
              {msg("返回素材库")}
            </button>
          </section>
        )}
      </div>
      {output && (
        <ExportDialog
          profileId={p.id}
          clips={output}
          close={() => setOutput(undefined)}
        />
      )}
    </>
  );
}

function ClipEditor({
  row,
  profile: p,
  practice,
  update,
  reconnectFile,
  openMedia,
  saved,
  notify,
  exportOne,
  exporting,
  back,
}: Props & {
  row: Clip;
  saved: (h: Highlight) => void;
  exportOne: () => void;
  exporting: boolean;
}) {
  const { media: m, highlight: h } = row;
  const [base, setBase] = useState(h);
  const [start, setStart] = useState(clock(h.start));
  const [end, setEnd] = useState(clock(h.end));
  const [editedTitle, name] = useState<string>();
  const title = editedTitle ?? clipTitle(h);
  const [tags, tag] = useState(h.tags?.join(" ") ?? "");
  const [notes, note] = useState(h.notes ?? "");
  const [noteBattleId, reference] = useState(h.noteBattleId ?? "");
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (exporting) video.current?.pause();
  }, [exporting]);
  const file = sourceFile(p, m);
  const range = { start: parseClock(start), end: parseClock(end) };
  const error = highlightError(m, range);
  const accepted = h.state === "accepted";
  const manual = h.source === "manual" && !accepted;
  const queued = p.highlightReel?.includes(h.id);
  const linked = p.battles.find((b) => b.id === recordFor(row));
  const stale =
    h.revision !== base.revision ||
    (h.id.startsWith("draft:") && JSON.stringify(h) !== JSON.stringify(base));
  const dirty =
    title !== clipTitle(base) ||
    tags !== (base.tags?.join(" ") ?? "") ||
    notes !== (base.notes ?? "") ||
    start !== clock(base.start) ||
    end !== clock(base.end) ||
    noteBattleId !== (base.noteBattleId ?? "");
  function reset(item: Highlight) {
    setBase(item);
    setStart(clock(item.start));
    setEnd(clock(item.end));
    name(undefined);
    tag(item.tags?.join(" ") ?? "");
    note(item.notes ?? "");
    reference(item.noteBattleId ?? "");
  }
  useEffect(() => {
    if (stale && !dirty) reset(h);
  }, [h, stale, dirty]);
  function commit(state: Highlight["state"]) {
    if (stale || (state === "accepted" && (error || !title.trim()))) return;
    const next: Highlight =
      state === "ignored"
        ? { ...h, state }
        : {
            ...h,
            ...range,
            state,
            title: title.trim(),
            tags: [...new Set(tags.split(/[，,、\s]+/).filter(Boolean))],
            notes: notes.trim(),
            noteBattleId: noteBattleId || undefined,
          };
    let result: Highlight | undefined;
    update(
      (d) => {
        const media = d.media.find((x) => x.id === m.id);
        if (
          !media ||
          media.fingerprint !== m.fingerprint ||
          media.highlights?.find((x) => x.id === h.id)?.revision !==
            base.revision
        )
          return;
        result = saveHighlight(media, next);
      },
      () =>
        notify(
          !result
            ? msg("片段已变化，请重新选择")
            : state === "ignored"
              ? msg("已忽略")
              : accepted
                ? msg("已保存片段")
                : msg("已收录高光"),
        ),
    );
    if (result && state === "accepted") {
      reset(result);
      saved(result);
    }
  }
  function toggleReel() {
    update((d) => {
      if (!savedClips(d).some((row) => row.highlight.id === h.id)) return;
      const ids = (d.highlightReel ??= []);
      d.highlightReel = ids.includes(h.id)
        ? ids.filter((id) => id !== h.id)
        : [...ids, h.id];
    });
  }
  return (
    <section className="panel hl-detail">
      <div className="ml-actions">
        <h3>
          {msg(sourceNames[h.source])} · {msg(states[h.state])}
        </h3>
        <button
          className="btn"
          onClick={() =>
            openMedia(m.id, range.start >= 0 ? range.start : h.start)
          }
        >
          <Film />
          {msg("回到原录像")}
        </button>
        {accepted && (
          <button
            className="btn"
            aria-pressed={!!h.favorite}
            aria-label={msg("收藏片段")}
            disabled={dirty || stale}
            onClick={() =>
              update((d) => {
                const media = d.media.find((x) => x.id === m.id);
                const item = media?.highlights?.find((x) => x.id === h.id);
                if (media && item && item.revision === h.revision)
                  saveHighlight(media, { ...h, favorite: !h.favorite });
              })
            }
          >
            <Star fill={h.favorite ? "currentColor" : "none"} />
          </button>
        )}
      </div>
      <small>
        {m.name}
        {linked &&
          " · " +
            recordName(
              linked,
              resolveGamePlugin(gameId(p)).media?.formatModeLabel,
            )}
      </small>
      {!file ? (
        practice ? (
          <div className="hl-offline">
            <p>
              {msg(
                "练习时间轴无需连接原片。确认收录后可加入集锦，有真实录像时还可预览和导出 WebM。",
              )}
            </p>
          </div>
        ) : (
          <div className="hl-offline">
            <p>{msg("原录像未连接。片段范围、标记和手记仍保留。")}</p>
            <button className="btn" onClick={() => reconnectFile(m)}>
              {msg("重连原文件")}
            </button>
          </div>
        )
      ) : (
        !error && <ClipPlayer file={file} {...range} videoRef={video} />
      )}
      <div className="hl-reasons">
        {h.triggers.map((t, i) => (
          <button
            key={i}
            onClick={() => openMedia(m.id, t.time)}
            title={msg("在原录像定位")}
          >
            <time>{clock(t.time)}</time>
            <span>
              <b>{cueTitle(t)}</b> {cueEvidence(t)}
            </span>
          </button>
        ))}
      </div>
      <form
        className="hl-edit"
        data-dirty={dirty}
        onSubmit={(e) => {
          e.preventDefault();
          commit("accepted");
        }}
      >
        <div className="hl-pair">
          <label>
            {msg("片段名称")}
            <input
              value={title}
              required
              maxLength={120}
              onChange={(e) => name(e.target.value)}
            />
          </label>
          <label>
            {msg("片段标签")}
            <input
              value={tags}
              placeholder={msg("用空格或逗号分隔")}
              onChange={(e) => tag(e.target.value)}
            />
          </label>
        </div>
        <div className="hl-pair">
          <label>
            {msg("开始时间")}
            <span>
              <input
                value={start}
                aria-label={msg("高光开始")}
                onChange={(e) => setStart(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                disabled={!file || !!error}
                onClick={() => {
                  if (video.current) setStart(clock(video.current.currentTime));
                }}
              >
                {msg("取当前")}
              </button>
            </span>
          </label>
          <label>
            {msg("结束时间")}
            <span>
              <input
                value={end}
                aria-label={msg("高光结束")}
                onChange={(e) => setEnd(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                disabled={!file || !!error}
                onClick={() => {
                  if (video.current) setEnd(clock(video.current.currentTime));
                }}
              >
                {msg("取当前")}
              </button>
            </span>
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <label>
          {msg("片段手记")}
          <textarea
            aria-label={msg("片段手记")}
            value={notes}
            rows={2}
            onChange={(e) => note(e.target.value)}
          />
        </label>
        <label>
          {msg("引用此片段的对局手记")}
          <select
            aria-label={msg("引用此片段的对局手记")}
            value={noteBattleId}
            onChange={(e) => reference(e.target.value)}
          >
            <option value="">{msg("不引用")}</option>
            {p.battles.map((b) => (
              <option key={b.id} value={b.id}>
                {recordName(
                  b,
                  resolveGamePlugin(gameId(p)).media?.formatModeLabel,
                )}
              </option>
            ))}
          </select>
        </label>
        {stale && (
          <p role="alert">
            {msg("片段已变化，当前编辑尚未保存。")}
            <button type="button" className="btn" onClick={() => reset(h)}>
              {msg("放弃编辑并重新读取")}
            </button>
          </p>
        )}
        <div className="ml-actions">
          <button
            type="submit"
            className="btn primary"
            data-guide="accept-highlight"
            disabled={!!error || stale || !title.trim()}
          >
            <Check />
            {accepted ? msg("保存片段") : msg("确认收录")}
          </button>
          {manual ? (
            <button className="btn" type="button" onClick={back}>
              {msg("取消")}
            </button>
          ) : (
            h.state === "pending" && (
              <button
                type="button"
                className="btn"
                disabled={stale}
                onClick={() => commit("ignored")}
              >
                {msg("忽略")}
              </button>
            )
          )}
          {accepted && (
            <>
              <button
                className="btn"
                type="button"
                data-guide="toggle-reel"
                aria-pressed={!!queued}
                onClick={toggleReel}
              >
                <ListVideo />
                {queued ? msg("移出集锦") : msg("加入集锦")}
              </button>
              <button
                className="btn"
                type="button"
                disabled={dirty || stale || !!error || !file}
                onClick={exportOne}
              >
                <Download />
                {msg("导出单段")}
              </button>
            </>
          )}
          {h.state !== "pending" && (
            <button
              className="btn danger"
              type="button"
              aria-label={msg("删除片段")}
              onClick={() => {
                if (
                  confirm(
                    msg(
                      "删除片段、片段手记和引用？原录像、原始线索和对局笔记会保留。",
                    ),
                  )
                )
                  update((d) => {
                    const media = d.media.find((x) => x.id === m.id);
                    if (media) removeHighlight(d, media, h.id);
                  });
              }}
            >
              <Trash2 />
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

export function HighlightNotes({
  profile,
  openHighlight,
  battleId,
}: Pick<Actions, "profile" | "openHighlight"> & { battleId?: string }) {
  const rows = savedClips(profile).filter(({ highlight: h }) =>
    battleId ? h.noteBattleId === battleId : h.notes || h.noteBattleId,
  );
  if (!rows.length) return null;
  return (
    <section className={battleId ? "hl-notes" : "hl-notes panel"}>
      <h3>{msg("手记引用的高光")}</h3>
      {rows.map(({ media, highlight: h }) => (
        <button
          type="button"
          key={h.id}
          onClick={() => openHighlight(media.id, h.id)}
        >
          <Clapperboard size={16} />
          <span>
            <b>{h.title}</b> · {clock(h.start)} – {clock(h.end)}
            <small>{h.notes || media.name}</small>
          </span>
        </button>
      ))}
    </section>
  );
}

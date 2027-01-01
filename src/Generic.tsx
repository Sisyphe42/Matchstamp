import { msg } from "./i18n";
import { ReviewList } from "./ReviewList";
import { useState, useMemo, useRef, useEffect } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Download,
  Film,
  Flag,
  PenLine,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type { Actions, Battle, GameCover } from "./model";
import type { Defaults } from "./plugins/api";
import "./covers.css";
import { Modal } from "./Modal";
import { HighlightNotes } from "./HighlightLibrary";
import { clock, day, duration } from "./labels";
import { download, sortRows } from "./core";
import { parseClock } from "./mediaCore";
import {
  summary,
  breakdown,
  matching,
  genericCsv,
  outcomeLabels,
  removeRecord,
  saveRecord,
} from "./genericCore";
import type { Dimension, Filter } from "./genericCore";
import { GameEmblem } from "./community";
import "./generic.css";

type GenericProps = Actions & {
  page: "home" | "battles" | "analysis" | "notes";
  drilled?: { ids: Set<string> };
  clearDrill?: () => void;
};
const dimensionLabels = { stage: "场地", weapon: "角色 / 配置", mode: "模式" } as const;
const dimensions = Object.keys(dimensionLabels) as Dimension[];
const noFilter: Filter = { query: "", outcome: "", favorites: false };

export function CoverImage({ cover }: { cover: GameCover }) {
  const focus = cover.x + "% " + cover.y + "%";
  return (
    <img
      className="gameCover"
      src={cover.data}
      alt=""
      style={{ objectPosition: focus, transformOrigin: focus }}
    />
  );
}

export function Poster({ style }: { style: string }) {
  const night = "var(--night)",
    flash = "var(--flash)",
    game = "var(--game)";
  return (
    <svg
      className="ga-art"
      viewBox="0 0 430 240"
      aria-hidden="true"
      fill="none"
      stroke={night}
      strokeLinejoin="round"
      strokeWidth="5"
    >
      <g stroke="none">
        <path d="M230 0H430V240H38Z" fill={game} />
        <path d="M240 0h30L78 240H48ZM305 0h9L122 240h-9Z" fill={night} />
        <circle cx="267" cy="113" r="106" fill={flash} />
        {Array.from({ length: 16 }, (_, i) => (
          <path
            key={i}
            d={"M58 " + (101 + i * 10) + "h372"}
            stroke={night}
            strokeWidth={1 + i * 0.38}
          />
        ))}
      </g>
      <g stroke={flash} strokeWidth="2">
        <path d="M126 27v33m-16-16h32M384 161v36m-18-18h36M51 129h20m-10-10v20" />
      </g>
      {style === "racing" && (
        <path d="M55 124h81m-86 15H4m110 10H38m152 42H6" stroke={flash} />
      )}
      <GameEmblem style={style} />
    </svg>
  );
}

function Score({ a, rows }: { a: GenericProps; rows: Battle[] }) {
  const x = summary(rows),
    game = a.profile.game!;
  return (
    <section className="ga-banner">
      {game.cover ? (
        <div className="ga-photo">
          <CoverImage cover={game.cover} />
        </div>
      ) : (
        <Poster style={game.style} />
      )}
      <div className="ga-caption">
        <h2>{game.name}</h2>
        {x.count ? (
          <>
            <div className="ga-record">
              <b>{x.wins}</b> {msg("胜|score")} <i>/</i> <b>{x.losses}</b> {msg("负|score")}
            </div>
            <p>
              {msg("共 {0} 局 ·", x.count)} {x.unsettled > 0 && msg("{0} 局未定 · ", x.unsettled)}
              {x.rate == null ? msg("暂无胜率") : msg("胜率 {0}%", x.rate)}
              {x.timed > 0 &&
                msg(" · {0} 局计时 {1}", x.timed, duration(x.seconds))}
            </p>
          </>
        ) : (
          <>
            <strong>{msg("从第一局开始")}</strong>
            <p>{msg("记下这一战，或先留一段录像。")}</p>
          </>
        )}
        <div className="row wrap">
          <button className="ga-start" onClick={() => a.edit()}>
            <PenLine size={17} />
            {msg("手记一局")}
          </button>
          <button className="ga-watch" onClick={() => a.openMedia()}>
            <Film size={17} />
            {msg("打开录像")}
          </button>
        </div>
      </div>
    </section>
  );
}

function Chart({
  rows,
  filter,
}: {
  rows: Battle[];
  filter: (date: string) => void;
}) {
  const days = breakdown(rows, "date").slice(-14);
  const max = Math.max(1, ...days.map((d) => d.count));
  const [table, toggle] = useState(false);
  return (
    <section className="panel ga-chart">
      <div className="row between">
        <h2>{msg("每日战绩")}</h2>
        <button onClick={() => toggle(!table)}>
          {table ? msg("查看图表") : msg("查看数据表")}
        </button>
      </div>
      <span className="muted">
        {msg("最近 14 个有记录的日期 · 选择日期查看对应对局")}
      </span>
      {!days.length ? (
        <p>{msg("尚未填写对局时间。")}</p>
      ) : table ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[msg("日期"), msg("胜"), msg("负"), msg("未定"), msg("胜率")].map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.label}>
                  <td>
                    <button onClick={() => filter(d.label)}>{d.label}</button>
                  </td>
                  <td>{d.wins}</td>
                  <td>{d.losses}</td>
                  <td>{d.unsettled}</td>
                  <td>{d.rate == null ? "—" : d.rate + "%"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="ga-days">
            {days.map((d) => {
              const t =
                msg("{0} · {1} 胜 {2} 负 {3} 未定", d.label, d.wins, d.losses, d.unsettled);
              return (
                <button
                  key={d.label}
                  aria-label={t}
                  title={t}
                  onClick={() => filter(d.label)}
                >
                  <b>{d.count}</b>
                  <span
                    className="ga-pending"
                    style={{ height: (d.unsettled / max) * 102 }}
                  />
                  <span
                    className="ga-lose"
                    style={{ height: (d.losses / max) * 102 }}
                  />
                  <span
                    className="ga-win"
                    style={{ height: (d.wins / max) * 102 }}
                  />
                  <small>{d.label.slice(5)}</small>
                </button>
              );
            })}
          </div>
          <div className="ga-legend">
            <i className="ga-win" />{msg("胜")}<i className="ga-lose" />{msg("负")}
            <i className="ga-pending" />
            {msg("未定")}
          </div>
        </>
      )}
    </section>
  );
}

function Collection(a: GenericProps) {
  const all = useMemo(() => sortRows(a.rows), [a.rows]);
  const { profile, page } = a;
  const [q, setQ] = useState<Filter>(noFilter);
  const [limit, show] = useState(30);
  const [date, byDate] = useState("");
  const [dim, group] = useState<Dimension>("stage");
  function change(patch: Partial<Filter>) {
    show(30);
    setQ({ ...q, ...patch });
  }
  const items = useMemo(
    () =>
      matching(
        page === "notes"
          ? all.filter((b) => b.notes || b.tags?.length || b.favorite)
          : a.drilled
            ? all.filter((b) => a.drilled!.ids.has(b.id))
            : all,
        q,
      ),
    [all, page, q, a.drilled],
  );
  const rows = !date ? items : items.filter((b) => day(b.time) === date);
  const groups = page === "analysis" ? breakdown(rows, dim) : [];
  const stats = summary(rows);
  const links = useMemo(
    () => new Set(profile.media.flatMap((m) => m.links.map((l) => l.battleId))),
    [profile.media],
  );
  const bookmarks =
    page !== "notes"
      ? []
      : profile.media.flatMap((m) => m.marks.map((mark) => ({ m, mark })));
  const reset = () => {
    change(noFilter);
    byDate("");
  };
  const filterActive =
    q.favorites || q.query || q.selection || q.outcome || date;
  const top = page === "home",
    analysis = page === "analysis";
  return (
    <div className="ga stack">
      {top && <Score a={a} rows={all} />}
      {!all.length && !top && (
        <section className="panel ga-quiet">
          <Flag size={30} />
          <h2>{msg("还没有对局记录")}</h2>
          <div className="row wrap">
            <button className="btn primary" onClick={() => a.edit()}>
              {msg("手记一局")}
            </button>
            <button className="btn" onClick={() => a.openMedia()}>
              {msg("打开录像")}
            </button>
          </div>
        </section>
      )}
      {!all.length && top && (
        <div className="ga-intro">
          <div>
            <b>{msg("记录比赛")}</b>
            <p>{msg("模式、地图和配置自由填写。结果可以后补，未定局不计入胜率。")}</p>
          </div>
          <div>
            <b>{msg("查找变化")}</b>
            <p>{msg("记录后即可按天查看战绩，比较不同场地或角色的表现。")}</p>
          </div>
          <div>
            <b>{msg("回看现场")}</b>
            <p>{msg("在媒体库关联录像，把关键时刻存成书签，带着问题回看。")}</p>
          </div>
        </div>
      )}
      {a.drilled && !top && page === "battles" && (
        <div className="row wrap scopeBar drillBar">
          <b>
            {msg("{0} · {1} 局", msg("搜索结果"), rows.length)}
          </b>
          {a.clearDrill && (
            <button type="button" className="textBtn" onClick={a.clearDrill}>
              {msg("全部记录")}
            </button>
          )}
        </div>
      )}
      {!!all.length && !top && (
        <div className="row wrap ga-filter">
          <input
            type="search"
            aria-label={msg("搜索记录")}
            value={q.query}
            placeholder={msg("搜索标题、日期、场地、角色、笔记…")}
            onChange={(e) => change({ query: e.target.value })}
          />
          <select
            aria-label={msg("对局结果")}
            value={q.outcome}
            onChange={(e) =>
              change({ outcome: e.target.value as Filter["outcome"] })
            }
          >
            <option value="">{msg("全部结果")}</option>
            {Object.entries(outcomeLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {msg(v)}
              </option>
            ))}
          </select>
          <button
            className="btn"
            aria-pressed={q.favorites}
            onClick={() => change({ favorites: !q.favorites })}
          >
            <Star size={15} fill={q.favorites ? "currentColor" : "none"} />
            {msg("仅收藏")}
          </button>
          {q.selection && (
            <button onClick={() => change({ selection: undefined })}>
              {msg(dimensionLabels[q.selection.key])} ·{" "}
              {q.selection.value || msg("未填写")}
              <X size={15} />
            </button>
          )}
          {date && (
            <button onClick={() => byDate("")}>
              {date}
              <X size={15} />
            </button>
          )}
          {!!filterActive && <button onClick={reset}>{msg("重置")}</button>}
        </div>
      )}
      {all.length > 0 && analysis && (
        <>
          <div className="panel ga-summary">
            <b>{msg("{0} 局", rows.length)}</b>
            <span>
              {msg("{0} 胜 · {1} 负 · {2} 未定", stats.wins, stats.losses, stats.unsettled)}
            </span>
            <span>
              {msg("胜率")}{" "}
              {q.outcome
                ? msg("已限定结果")
                : stats.rate == null
                  ? "—"
                  : stats.rate + "%"}
            </span>
            <span>
              {msg("计时 {0} 局 ·", stats.timed)}{" "}
              {stats.timed ? duration(stats.seconds) : "—"}
            </span>
          </div>
          <div className="ga-two">
            <Chart
              rows={rows}
              filter={(d) => {
                byDate(d);
                show(30);
              }}
            />
            <section className="panel">
              <div className="row between">
                <h2>{msg("分组战绩")}</h2>
                <select
                  aria-label={msg("统计维度")}
                  value={dim}
                  onChange={(e) => group(e.target.value as Dimension)}
                >
                  {dimensions.map((k) => (
                    <option value={k} key={k}>
                      {msg(dimensionLabels[k])}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ga-groups">
                {groups.map((g) => (
                  <button
                    key={g.label}
                    onClick={() =>
                      change({ selection: { key: dim, value: g.label } })
                    }
                  >
                    <b>{g.label || msg("未填写")}</b>
                    <span>
                      {msg("{0} 胜 {1} 负", g.wins, g.losses)}
                      {g.unsettled ? msg(" · {0} 未定", g.unsettled) : ""}
                    </span>
                    <strong>
                      {q.outcome
                        ? msg("{0} 局", g.count)
                        : g.rate == null
                          ? "—"
                          : g.rate + "%"}
                    </strong>
                  </button>
                ))}
              </div>
              <small>{msg("胜率仅统计胜负已知的对局。")}</small>
            </section>
          </div>
        </>
      )}
      {!!all.length && (
        <section className="panel">
          <div className="row between wrap">
            <h2>
              {top
                ? msg("最近对局")
                : analysis
                  ? msg("统计明细")
                  : page === "notes"
                    ? msg("收藏与手记")
                    : msg("对局记录")}{" "}
              · {rows.length}
            </h2>
            {top ? (
              <button className="ga-link" onClick={() => a.goto("battles")}>
                {msg("全部对局")}
                <ChevronRight size={15} />
              </button>
            ) : (
              page !== "notes" && (
                <button
                  className="btn"
                  disabled={!rows.length}
                  onClick={() =>
                    download(
                      msg("对局明细-{0}.csv", rows.length),
                      genericCsv(rows),
                    )
                  }
                >
                  <Download size={15} />
                  {msg("导出 CSV")}
                </button>
              )
            )}
          </div>
          {!rows.length && (
            <p className="muted">
              {filterActive
                ? msg("没有符合这些条件的记录。")
                : msg("在对局中收藏或添加笔记后，记录会出现在这里。")}
            </p>
          )}
          <div className="ga-list">
            {rows.slice(0, top ? 6 : limit).map((b) => (
              <button
                key={b.id}
                className="ga-match"
                onClick={() => a.detail(b.id)}
              >
                <span className={"ga-out " + b.result}>
                  {msg(outcomeLabels[b.result])}
                </span>
                <span className="ga-title">
                  <b>{b.title || b.mode || b.stage || msg("未命名对局")}</b>
                  {b.favorite && <Star size={15} fill="currentColor" />}
                  {links.has(b.id) && <Film size={16} />}
                  <small>
                    {[
                      b.time ? day(b.time) + " " + clock(b.time) : msg("时间待补"),
                      b.title ? b.mode : "",
                      b.mode || b.title ? b.stage : "",
                      b.weapon,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <strong>
                  {b.ours != null || b.theirs != null
                    ? (b.ours ?? "—") + " : " + (b.theirs ?? "—")
                    : ""}
                </strong>
                <span>{duration(b.duration)}</span>
                <ArrowUpRight size={16} />
                {page === "notes" && (
                  <span className="ga-notes">
                    {b.notes} <small>{b.tags?.join(" · ")}</small>
                  </span>
                )}
              </button>
            ))}
          </div>
          {!top && limit < rows.length && (
            <button className="btn" onClick={() => show(limit + 30)}>
              {msg("显示更多")}
            </button>
          )}
          {!top && page !== "notes" && (
            <small>
              {msg("导出当前筛选内全部记录的时间、模式、场地、角色、结果、分数与时长，不含标题、笔记、标签与媒体。")}
            </small>
          )}
        </section>
      )}
      {page === "notes" && (
        <section className="panel">
          <div className="row between">
            <h2>{msg("媒体书签 · {0}", bookmarks.length)}</h2>
            <button className="ga-link" onClick={() => a.openMedia()}>
              {msg("打开媒体库")}
              <ChevronRight size={16} />
            </button>
          </div>
          {bookmarks.map(({ m, mark }) => (
            <button
              className="item"
              key={mark.id}
              data-guide="bookmark"
              data-fresh={!mark.id.startsWith("demo-mark-")}
              onClick={() => a.openMedia(m.id, mark.time)}
            >
              <b>
                {m.name} · {duration(mark.time)} · {mark.title}
              </b>
              {mark.notes}
            </button>
          ))}
          {!bookmarks.length && (
            <p className="muted">
              {msg("在媒体库给录像打点后，可以从这里直接跳到对应时刻。")}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

export function Generic(a: GenericProps) {
  return <Collection key={a.profile.id + "-" + a.page} {...a} />;
}

type EditorProps = Actions & {
  battle?: Battle;
  defaults?: Defaults;
  close: () => void;
};
function localTime(t: number) {
  return new Date(t - new Date(t).getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 19);
}
export function GenericEditor(a: EditorProps) {
  const b = a.battle,
    [favorite, fav] = useState(!!b?.favorite),
    [result, outcome] = useState<Battle["result"]>(b?.result || "other");
  const [error, fail] = useState("");
  const now = useRef(b ? b.time : Date.now());
  const form = useRef<HTMLFormElement>(null),
    dirty = useRef(false);
  const media = a.profile.media.filter((m) =>
    m.links.some((l) => l.battleId === b?.id),
  );
  const discard = () => !dirty.current || confirm(msg("放弃本次未保存的修改？"));
  // Modal handles Escape in React. Keep the native dialog open if the player declines.
  useEffect(() => {
    const d = form.current?.closest("dialog");
    function prevent(e: Event) {
      e.preventDefault();
    }
    d?.addEventListener("cancel", prevent);
    return () => d?.removeEventListener("cancel", prevent);
  }, []);
  function save() {
    const fd = new FormData(form.current!);
    const text = (name: string) => String(fd.get(name) || "").trim();
    const score = (name: string) =>
      text(name) === "" ? undefined : Number(text(name));
    const sec = text("duration") ? parseClock(text("duration")) : undefined;
    if (sec != null && (!Number.isFinite(sec) || sec <= 0))
      return fail(msg("时长请填正数秒或分:秒，如 3:25。"));
    const time = text("time") ? new Date(text("time")).getTime() : undefined;
    if (
      time != null &&
      (!Number.isSafeInteger(time) || Math.abs(time) >= 8.64e15)
    )
      return fail(msg("请检查开局时间。"));
    if (
      result === "other" &&
      ![
        "title",
        "mode",
        "stage",
        "weapon",
        "ours",
        "theirs",
        "duration",
        "notes",
        "tags",
      ].some(text)
    )
      return fail(msg("请填写标题、比赛信息或笔记，或选择胜负。"));
    const row: Battle = {
      ...b,
      id: b?.id || crypto.randomUUID(),
      source: b?.source || "手录",
      lobby: "",
      version: b?.version || "",
      title: text("title"),
      mode: text("mode"),
      stage: text("stage"),
      weapon: text("weapon"),
      time,
      duration: sec,
      ours: score("ours"),
      theirs: score("theirs"),
      favorite,
      result,
      notes: text("notes"),
      tags: [
        ...new Set(
          text("tags")
            .split(/[,，\s]+/)
            .filter(Boolean),
        ),
      ],
      issue: result === "other" ? "结果未定" : undefined,
    };
    a.update(
      (p) => saveRecord(p, row),
      () => a.notify(msg("已保存对局")),
    );
    a.close();
  }
  return (
    <Modal
      title={b ? msg("对局详情") : msg("手记一局")}
      close={() => {
        if (discard()) a.close();
      }}
      wide
    >
      <form
        ref={form}
        className="ga-form"
        onInput={() => (dirty.current = true)}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="row wrap">
          <b>{a.profile.game?.name}</b>
          <div className="spacer" />
          <button
            type="button"
            className={favorite ? "gold" : ""}
            aria-pressed={favorite}
            onClick={() => {
              dirty.current = true;
              fav(!favorite);
            }}
          >
            <Star size={17} fill={favorite ? "currentColor" : "none"} />
            {favorite ? msg("已收藏") : msg("收藏")}
          </button>
        </div>
        <div className="ga-fields">
          <label>
            {msg("标题")}
            <input
              autoFocus
              name="title"
              data-guide="match-title"
              defaultValue={b?.title}
              placeholder={msg("这局最难忘的瞬间")}
            />
          </label>
          <label>
            {msg("开局时间")}
            <input
              type="datetime-local"
              name="time"
              step="1"
              defaultValue={now.current == null ? "" : localTime(now.current)}
            />
          </label>
          <label>
            {msg("时长（秒或分:秒）")}
            <input
              name="duration"
              defaultValue={b?.duration}
              placeholder={msg("如 05:30")}
            />
          </label>
          <label>
            {msg("模式")}
            <input name="mode" defaultValue={b ? b.mode : a.defaults?.mode} />
          </label>
          <label>
            {msg("地图 / 场地")}
            <input
              name="stage"
              defaultValue={b ? b.stage : a.defaults?.stage}
            />
          </label>
          <label>
            {msg("角色 / 配置")}
            <input
              name="weapon"
              defaultValue={b ? b.weapon : a.defaults?.weapon}
            />
          </label>
          <label>
            {msg("结果")}
            <select
              name="result"
              value={result}
              onChange={(e) => {
                dirty.current = true;
                outcome(e.target.value as Battle["result"]);
              }}
            >
              <option value="other">{msg("未定")}</option>
              <option value="win">{msg("胜")}</option>
              <option value="lose">{msg("负")}</option>
            </select>
          </label>
          <label>
            {msg("我方分数")}
            <input
              name="ours"
              type="number"
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              step="any"
              defaultValue={b?.ours}
            />
          </label>
          <label>
            {msg("对方分数")}
            <input
              name="theirs"
              type="number"
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              step="any"
              defaultValue={b?.theirs}
            />
          </label>
        </div>
        <label>
          {msg("标签")}
          <input
            name="tags"
            defaultValue={b?.tags?.join(" ")}
            placeholder={msg("以空格或逗号分隔")}
          />
        </label>
        <label>
          {msg("笔记")}
          <textarea
            rows={3}
            name="notes"
            defaultValue={b?.notes}
            placeholder={msg("哪些做法值得再次尝试？")}
          />
        </label>
        {b && <HighlightNotes profile={a.profile} battleId={b.id} openHighlight={(id, clip) => {
          if (discard()) {
            a.close();
            a.openHighlight(id, clip);
          }
        }} />}
        {b && <ReviewList {...a} target="battle" id={b.id} />}
        {b && (
          <div className="row wrap">
            <b>{msg("关联素材")}</b>
            {media.length ? (
              media.map((m) => (
                <button
                  key={m.id}
                  className="btn"
                  type="button"
                  onClick={() => {
                    if (discard()) {
                      a.close();
                      a.openMedia(
                        m.id,
                        m.links.find((l) => l.battleId === b.id)?.start,
                      );
                    }
                  }}
                >
                  <Film size={14} />
                  {m.name}
                </button>
              ))
            ) : (
              <button
                type="button"
                className="ga-link"
                onClick={() => {
                  if (discard()) {
                    a.close();
                    a.openMedia();
                  }
                }}
              >
                {msg("到媒体库关联")}
              </button>
            )}
          </div>
        )}
        {!!error && (
          <div role="alert" className="notice">
            {error}
          </div>
        )}
        <div className="row wrap">
          {b && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (
                  confirm(
                    msg("删除此对局和笔记，解除 {0} 个素材关联？原始文件和书签会保留。", media.length),
                  )
                ) {
                  a.update((p) => removeRecord(p, b.id));
                  a.close();
                }
              }}
            >
              <Trash2 size={15} />
              {msg("删除对局")}
            </button>
          )}
          <div className="spacer" />
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (discard()) a.close();
            }}
          >
            {msg("取消")}
          </button>
          <button type="submit" className="btn primary">
            {msg("保存对局")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CloudDownload,
  FileJson,
  History,
  Search,
  Undo2,
  X,
} from "lucide-react";
import { changes, diff, coopChangeLabels } from "../model/battleChanges";
import {
  previewUndoBatch,
  restoreRevision,
  undoBatch,
  updateBattle,
} from "../import/importer";
import type { UndoBatchItem } from "../import/importer";
import { coopRuleName, keepShift, undoCoopBatch } from "../import/coopImport";
import { clock, day } from "../../../src/labels";
import { modeName } from "../model/labels";
import type { Actions, Batch, Battle, CoopShift, Revision } from "../../../src/model";
import { RuleIcon } from "./RuleIcon";
import { battleStageName } from "../assets/stageArt";
import "./history.css";

type Props = Pick<Actions, "profile" | "detail" | "update"> & {
  close: () => void;
  openBatch: (id: string) => void;
};
type Screen =
  | { kind: "batches" | "edits" }
  | { kind: "batch" | "undo"; batch: Batch }
  | { kind: "restore"; revision: Revision; current: Battle };
type View = {
  screen: Screen;
  query: string;
  limit: number;
  scroll: number;
  filter: string;
};
const init = (screen: Screen): View => ({
  screen,
  query: "",
  limit: 30,
  scroll: 0,
  filter: "all",
});
const effects = {
  remove: "移除",
  keep: "转为手录",
  revert: "回退修改",
  unchanged: "保持不变",
};
const timestamp = (time: number) => day(time) + " " + clock(time);
const title = (b: Battle) =>
  [
    b.title || modeName(b.mode),
    battleStageName(b),
    b.weapon,
  ]
    .filter(Boolean)
    .join(" · ");
const gameTime = (b: Battle) => (b.time ? timestamp(b.time) : "时间未记录");
const shiftTime = (c: CoopShift) => (c.time ? timestamp(c.time) : "时间未记录");
const shiftResult = (c: CoopShift) =>
  c.cleared == null
    ? "结果未知"
    : c.cleared
      ? "通关"
      : c.clearedWaves !== undefined
        ? "Wave " + (c.clearedWaves + 1) + " 失败"
        : "失败";
const searchable = (b?: Battle) =>
  b ? [title(b), gameTime(b), b.stage, b.source].join(" ") : "";

function Match({ battle }: { battle: Battle }) {
  return (
    <div className="history-match">
      <RuleIcon mode={battle.mode} />
      <div>
        <strong>{title(battle)}</strong>
        <small>{gameTime(battle)}</small>
      </div>
    </div>
  );
}
function CoopShiftRow({
  shift,
  fields,
  effect,
}: {
  shift: CoopShift;
  fields?: string;
  effect?: string;
}) {
  return (
    <article className="history-item">
      <div className="history-line">
        <div>
          <strong>
            {shift.private && "私人 · "}
            {shift.stage} · {coopRuleName(shift)}
          </strong>
          <small className="history-coop-meta">
            {shiftResult(shift)}
            {shift.goldenEggs !== undefined
              ? " · 金鲑鱼卵 " + shift.goldenEggs
              : ""}
            {shift.hazardLevel !== undefined
              ? " · 危险度 " + shift.hazardLevel + "%"
              : ""}
            {" · "}
            {shiftTime(shift)}
          </small>
          {fields && (
            <small className="history-coop-meta">补全 · {fields}</small>
          )}
        </div>
        {effect && <b className="history-effect remove">{effect}</b>}
      </div>
    </article>
  );
}
function Difference({ from, to }: { from: Battle; to: Battle }) {
  const items = changes(from, to);
  return (
    <div className="history-diff">
      {items.map((c) => (
        <div key={c.field}>
          <b>{c.field}</b> <span>{c.before}</span> → <strong>{c.after}</strong>
        </div>
      ))}
      {from.extra?.["关联来源"] !== to.extra?.["关联来源"] && (
        <div>关联来源变更</div>
      )}
      {!items.length && from.extra?.["关联来源"] === to.extra?.["关联来源"] && (
        <div>战绩字段无变化</div>
      )}
    </div>
  );
}
function UndoRow({ item }: { item: UndoBatchItem }) {
  return (
    <article className="history-item">
      <div className="history-line">
        <Match battle={item.battle} />
        <b className={"history-effect " + item.action}>
          {effects[item.action]}
        </b>
      </div>
      {item.action === "keep" && (
        <p>
          保留{item.linked ? "媒体关联及现有内容" : "后续修改"}
          ，转为待核对的手录对局。
        </p>
      )}
      {item.action === "unchanged" && <p>当前内容无需回退。</p>}
      {item.action === "revert" && item.after && (
        <Difference from={item.battle} to={item.after} />
      )}
    </article>
  );
}

export function HistoryPanel({
  profile,
  close,
  openBatch,
  detail,
  update,
}: Props) {
  const [stack, setStack] = useState(() => [init({ kind: "batches" })]);
  const view = stack[stack.length - 1];
  const { screen, query, limit, filter } = view;
  const [notice, setNotice] = useState("");
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const games = useMemo(
    () => new Map(profile.battles.map((b) => [b.id, b])),
    [profile.battles],
  );
  const coopBatchIds = useMemo(() => {
    const ids = new Set<string>();
    for (const shift of profile.coops ?? []) {
      if (shift.batch) ids.add(shift.batch);
    }
    return ids;
  }, [profile.coops]);
  const isCoopBatch = (b: Batch) => b.kind === "coop" || coopBatchIds.has(b.id);
  const edits = useMemo(
    () => profile.history.filter((r) => r.before && r.after).reverse(),
    [profile.history],
  );
  const batch =
    screen.kind === "batch" || screen.kind === "undo"
      ? screen.batch
      : undefined;
  const batchIsCoop = batch ? isCoopBatch(batch) : false;
  const undo = useMemo(
    () =>
      screen.kind === "undo" && !isCoopBatch(screen.batch)
        ? previewUndoBatch(profile, screen.batch.id)
        : [],
    [screen, profile, coopBatchIds],
  );
  const updates = useMemo(
    () =>
      new Map(
        batch?.coopChanges?.map(({ before, after }) => [
          after.id,
          coopChangeLabels(before, after),
        ]),
      ),
    [batch],
  );
  const batchCoops = useMemo(
    () =>
      batch && isCoopBatch(batch)
        ? (profile.coops ?? []).filter(
            (c) => c.batch === batch.id || updates.has(c.id),
          )
        : [],
    [batch, profile.coops, coopBatchIds, updates],
  );
  const revisions = useMemo(
    () =>
      screen.kind === "batch" && !isCoopBatch(screen.batch)
        ? profile.history
            .filter((r) => r.id.startsWith(screen.batch.id + ":"))
            .reverse()
        : edits,
    [profile.history, screen, edits, coopBatchIds],
  );
  const needle = query.trim().toLocaleLowerCase();
  const batches = useMemo(
    () =>
      needle && screen.kind === "batches"
        ? profile.batches.filter((b) =>
            [
              b.name,
              timestamp(b.time),
              isCoopBatch(b) ? "打工" : "",
              b.message?.startsWith("已撤销") ? "已撤销" : "",
            ]
              .join(" ")
              .toLocaleLowerCase()
              .includes(needle),
          )
        : profile.batches,
    [profile.batches, needle, screen.kind, coopBatchIds],
  );
  const filteredCoops = useMemo(
    () =>
      needle && screen.kind === "batch" && batchIsCoop
        ? batchCoops.filter((c) =>
            [
              c.stage,
              coopRuleName(c),
              shiftResult(c),
              shiftTime(c),
              c.king || "",
            ]
              .join(" ")
              .toLocaleLowerCase()
              .includes(needle),
          )
        : batchCoops,
    [batchCoops, needle, screen.kind, batchIsCoop],
  );
  const filtered = useMemo(
    () =>
      needle && screen.kind !== "batches" && !batchIsCoop
        ? revisions.filter((r) =>
            [
              r.label,
              timestamp(r.time),
              searchable(r.before),
              searchable(r.after),
            ]
              .join(" ")
              .toLocaleLowerCase()
              .includes(needle),
          )
        : revisions,
    [revisions, needle, screen.kind, batchIsCoop],
  );
  const byEffect =
    filter === "all" ? undo : undo.filter((u) => u.action === filter);
  const isUndo = screen.kind === "undo",
    isRestore = screen.kind === "restore";
  const count =
    screen.kind === "batches"
      ? batches.length
      : isUndo
        ? batchIsCoop
          ? batchCoops.length
          : byEffect.length
        : batchIsCoop
          ? filteredCoops.length
          : filtered.length;
  const counts = Object.entries(effects).map(([key, label]) => ({
    key,
    label,
    n: undo.filter((u) => u.action === key).length,
  }));
  const removed = counts.find((c) => c.key === "remove")!.n;
  const before =
    screen.kind === "restore"
      ? restoreRevision(screen.current, screen.revision)
      : undefined;
  const unchanged =
    screen.kind === "restore" &&
    before &&
    Object.keys({ ...before, ...screen.current }).every((key) => {
      const field = key as keyof Battle;
      return (
        JSON.stringify(before[field]) === JSON.stringify(screen.current[field])
      );
    });
  const returning = useRef(0);
  function change(patch: Partial<View>) {
    setStack((s) => [...s.slice(0, -1), { ...view, ...patch }]);
    if (
      (patch.query !== undefined || patch.filter !== undefined) &&
      section.current
    )
      section.current.scrollTop = 0;
  }
  function push(next: Screen) {
    setNotice("");
    setStack([
      ...stack.slice(0, -1),
      { ...view, scroll: section.current?.scrollTop || 0 },
      init(next),
    ]);
  }
  function back() {
    if (stack.length === 1) return close();
    setNotice("");
    returning.current = stack[stack.length - 2].scroll;
    setStack(stack.slice(0, -1));
  }
  useLayoutEffect(() => {
    if (section.current) section.current.scrollTop = returning.current;
    returning.current = 0;
    if (stack.length > 1 || screen.kind === "batches")
      heading.current?.focus({ preventScroll: true });
  }, [screen]);
  function choose(kind: "batches" | "edits") {
    if (screen.kind === kind) return;
    setNotice("");
    setStack([init({ kind })]);
  }
  function confirm() {
    if (screen.kind === "undo") {
      if (isCoopBatch(screen.batch)) {
        update(
          (p) => {
            undoCoopBatch(p, screen.batch.id);
          },
          () => setNotice("已撤销「" + screen.batch.name + "」"),
        );
      } else {
        update(
          (p) => undoBatch(p, screen.batch.id),
          () => setNotice("已撤销「" + screen.batch.name + "」"),
        );
      }
      setStack([init({ kind: "batches" })]);
    } else if (screen.kind === "restore" && before) {
      update(
        (p) => updateBattle(p, before, "恢复修订"),
        () => setNotice("已恢复战绩，保留了当前笔记、标签和收藏。"),
      );
      back();
    }
  }
  return (
    <div
      className="history-view"
      onKeyDown={(e) => {
        if (
          e.key === "Escape" &&
          !e.nativeEvent.isComposing &&
          stack.length > 1
        ) {
          e.preventDefault();
          back();
        }
      }}
    >
      <header className="dt-heading">
        {stack.length > 1 && (
          <button aria-label="返回上一级" onClick={back}>
            <ArrowLeft size={19} />
          </button>
        )}
        <h2 id="dt-title" tabIndex={-1} ref={heading}>
          {isUndo
            ? "核对撤销范围"
            : isRestore
              ? "核对恢复内容"
              : batch
                ? batchIsCoop
                  ? "本批打工记录"
                  : "本批修订"
                : "批次与修订"}
        </h2>
        <span className="dt-destination">{profile.name}</span>
        <button aria-label="关闭" onClick={close}>
          <X size={19} />
        </button>
      </header>
      {stack.length === 1 && (
        <div className="dt-sources" role="group" aria-label="记录类型">
          <button
            aria-pressed={screen.kind === "batches"}
            onClick={() => choose("batches")}
          >
            <FileJson size={16} />
            导入批次 {profile.batches.length}
          </button>
          <button
            aria-pressed={screen.kind === "edits"}
            onClick={() => choose("edits")}
          >
            <History size={16} />
            字段修订 {edits.length}
          </button>
        </div>
      )}
      {batch && (
        <div className="history-origin">
          <strong>
            {batch.name}
            {batchIsCoop && <span className="history-tag">打工</span>}
          </strong>
          <small>{timestamp(batch.time)} 导入</small>
        </div>
      )}
      {isUndo ? (
        <div className="history-impact">
          {batchIsCoop ? (
            <p>
              {batchCoops.length ? (
                <>
                  将移除{" "}
                  <b>
                    {
                      batchCoops.filter(
                        (c) => !updates.has(c.id) && !keepShift(c),
                      ).length
                    }
                  </b>{" "}
                  场打工记录。保留笔记、收藏和录像关联，回退本批补全的未改动字段。
                </>
              ) : (
                "本批打工记录已不在档案中，确认后将清理批次记录。"
              )}
            </p>
          ) : (
            <>
              <p>
                {removed ? (
                  <>
                    将移除 <b>{removed}</b> 局。
                  </>
                ) : (
                  "所有对局都会保留。"
                )}
                {filter !== "all"
                  ? "筛选只影响预览，确认后将撤销整批。"
                  : "撤销仅影响本机档案。"}
              </p>
              {!!undo.length && (
                <div
                  className="dt-chips"
                  role="group"
                  aria-label="按撤销结果筛选"
                >
                  {[{ key: "all", label: "全部", n: undo.length }, ...counts]
                    .filter((c) => c.n)
                    .map((c) => (
                      <button
                        key={c.key}
                        aria-pressed={filter === c.key}
                        onClick={() => change({ filter: c.key, limit: 30 })}
                      >
                        {c.label} {c.n}
                      </button>
                    ))}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        !isRestore && (
          <div className="history-find">
            <Search size={16} />
            <input
              type="search"
              aria-label="搜索历史"
              value={query}
              placeholder={
                screen.kind === "batches"
                  ? "搜索文件名、用户名或导入日期"
                  : batchIsCoop
                    ? "搜索场地、规则、头目或日期"
                    : "搜索标题、场地、武器或日期"
              }
              onChange={(e) => change({ query: e.target.value, limit: 30 })}
            />
            <small role="status">
              {count} {screen.kind === "batches" ? "批" : "条"}
            </small>
          </div>
        )
      )}
      <section className="dt-body" ref={section}>
        {notice && (
          <p className="history-notice" role="status">
            {notice}
          </p>
        )}
        {isRestore && before ? (
          <div className="history-restore">
            <Match battle={screen.current} />
            <p>
              恢复到 {timestamp(screen.revision.time)}{" "}
              修订之前。以下为当前值和恢复后的值。
            </p>
            <Difference from={screen.current} to={before} />
            <p>
              {unchanged
                ? "当前战绩与修订前一致，无需恢复。"
                : "保留现有笔记、标签、收藏和场次。本次恢复也会记入修订记录。"}
            </p>
          </div>
        ) : !count ? (
          <div className="history-empty">
            <History size={26} />
            <strong>
              {needle
                ? "没有匹配的记录"
                : isUndo
                  ? batchIsCoop
                    ? "本批打工记录已不在档案中"
                    : "本批对局已不在档案中"
                  : screen.kind === "batches"
                    ? "还没有导入批次"
                    : batchIsCoop
                      ? "本批打工记录已不在档案中"
                      : "还没有修订记录"}
            </strong>
            {needle && (
              <button
                className="btn"
                onClick={() => change({ query: "", limit: 30 })}
              >
                清空搜索
              </button>
            )}
          </div>
        ) : isUndo ? (
          batchIsCoop ? (
            batchCoops
              .slice(0, limit)
              .map((shift) => (
                <CoopShiftRow
                  key={shift.id}
                  shift={shift}
                  fields={updates.get(shift.id)}
                  effect={
                    updates.has(shift.id)
                      ? "回退补全"
                      : keepShift(shift)
                        ? "保留"
                        : "移除"
                  }
                />
              ))
          ) : (
            byEffect
              .slice(0, limit)
              .map((item) => <UndoRow item={item} key={item.battle.id} />)
          )
        ) : screen.kind === "batches" ? (
          batches.slice(0, limit).map((b) => {
            const undone = b.message?.startsWith("已撤销");
            const cloud =
              b.name.startsWith("stat.ink ") ||
              b.name.startsWith("Splashcat @");
            const coop = isCoopBatch(b);
            return (
              <article key={b.id} className="history-item">
                <div className="history-line">
                  {cloud ? <CloudDownload size={20} /> : <FileJson size={20} />}
                  <div>
                    <strong>
                      {b.name}
                      {coop && <span className="history-tag">打工</span>}
                    </strong>
                    <small>{timestamp(b.time)}</small>
                  </div>
                  <b
                    className={
                      undone ? "history-effect" : "history-effect keep"
                    }
                  >
                    {undone ? "已撤销" : "写入 " + b.count + " 条"}
                  </b>
                </div>
                {!undone &&
                  (coop ? (
                    <div className="history-actions">
                      <button
                        className="btn"
                        onClick={() => push({ kind: "batch", batch: b })}
                      >
                        查看批次
                      </button>
                      <button
                        className="history-undo"
                        onClick={() => push({ kind: "undo", batch: b })}
                      >
                        <Undo2 size={15} />
                        撤销本批
                      </button>
                    </div>
                  ) : (
                    <div className="history-actions">
                      <button className="btn" onClick={() => openBatch(b.id)}>
                        查看本批对局
                      </button>
                      <button onClick={() => push({ kind: "batch", batch: b })}>
                        查看修订
                      </button>
                      <button
                        className="history-undo"
                        onClick={() => push({ kind: "undo", batch: b })}
                      >
                        <Undo2 size={15} />
                        撤销批次
                      </button>
                    </div>
                  ))}
                {b.message && (
                  <details>
                    <summary>导入明细</summary>
                    <p>{b.message}</p>
                  </details>
                )}
              </article>
            );
          })
        ) : batchIsCoop ? (
          filteredCoops
            .slice(0, limit)
            .map((shift) => (
              <CoopShiftRow
                key={shift.id}
                shift={shift}
                fields={updates.get(shift.id)}
              />
            ))
        ) : (
          filtered.slice(0, limit).map((r) => {
            const b = r.after || r.before;
            if (!b) return null;
            const current = games.get(b.id);
            return (
              <article className="history-item" key={r.id}>
                <div className="history-line">
                  <Match battle={b} />
                  <div className="history-date">
                    {r.label}
                    <small>{timestamp(r.time)}</small>
                  </div>
                </div>
                {r.before && r.after && (
                  <p>{diff(r.before, r.after) || "来源或附加信息变更"}</p>
                )}
                {current ? (
                  <div className="history-actions">
                    <button
                      className="btn"
                      onClick={() => {
                        close();
                        detail(b.id);
                      }}
                    >
                      打开对局
                    </button>
                    {r.before && (
                      <button
                        onClick={() =>
                          push({ kind: "restore", revision: r, current })
                        }
                      >
                        恢复修订前
                      </button>
                    )}
                  </div>
                ) : (
                  <p>此对局已移除</p>
                )}
              </article>
            );
          })
        )}
        {!isRestore && count > limit && (
          <button
            className="btn dt-more"
            onClick={() => change({ limit: limit + 50 })}
          >
            再显示 {Math.min(50, count - limit)} 条
          </button>
        )}
      </section>
      {(isUndo || isRestore) && (
        <footer>
          <button className="btn" onClick={back}>
            取消
          </button>
          <button
            className={"btn " + (isUndo ? "history-danger" : "primary")}
            disabled={unchanged}
            onClick={confirm}
          >
            {isUndo ? <Undo2 size={16} /> : <Check size={16} />}
            {isUndo ? "确认撤销整批" : "确认恢复"}
          </button>
        </footer>
      )}
    </div>
  );
}

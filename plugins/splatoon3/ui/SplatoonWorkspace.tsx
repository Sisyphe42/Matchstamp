import { term } from "../i18n/game";
import { useLanguage } from "../i18n/useLanguage";
import { msg, uiLabel } from "../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  BookmarkPlus,
  CalendarDays,
  CloudDownload,
  Database,
  ListFilter,
  LockKeyhole,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import type {
  GameWorkspaceBridge,
  GameWorkspaceSurfaceProps,
} from "../../../sdk/v3";
import {
  sessionIndex,
  sortRows,
  type Scope,
  day,
  duration,
  type Actions,
  type Battle,
  type CoopShift,
  type Profile,
  pages,
} from "../../../sdk/compat";
import { webSyncAvailable } from "../network";
import {
  loadAutoSyncPrefs,
  saveAutoSyncPrefs,
  useAutoSync,
  type AutoSyncPrefs,
} from "../import/autoSync";
import { coopRuleName } from "../import/coopImport";
import { isEventBattle, matchesBattleRule } from "../model/battleRules";
import { filterOptions, lobbyName, modeName } from "../model/labels";
import { medalOptions } from "../model/medals";
import {
  builtInView,
  defaultView,
  removeSavedView,
  type Saved,
} from "../model/savedViews";
import {
  appendField,
  eligible,
  filterRows,
  value,
} from "../model/workspaceCore";
import { practiceSchedule } from "../onboarding/practice";
import { Rotations } from "../rotations/Rotations";
import { Analysis } from "./Analysis";
import { FilterChip } from "./BattleFilter";
import { Battles, Detail } from "./Battles";
import { CoopView } from "./CoopView";
import { DataTools, type ImportSite } from "./DataTools";
import { Home, Result } from "./Home";
import { battleStageName } from "../model/stageNames";
import { initialStages, stageLabel } from "./StageGallery";

type Compare = { a: string[]; b: string[]; token: number };

const fields: Record<string, string> = {
  mode: "规则",
  lobby: "模式",
  stage: "场地",
  weapon: "武器",
  specialWeapon: "特殊武器",
  medals: "徽章",
  version: "版本",
  result: "结果",
  ko: "结束方式",
  tags: "标签",
  source: "来源",
  status: "状态",
  session: "场次",
};
const quickLabels: Record<string, string> = {
  duration: "局时（秒）",
  kills: "击倒",
  assists: "助攻",
  deaths: "阵亡",
  specials: "使用次数",
  ink: "涂地",
  title: "标题",
  rank: "段位",
  power: "战力",
  score: "比分",
};
function fieldValues(
  fieldMap: NonNullable<Scope["fields"]>,
  k: string,
  item: string,
  next?: string,
) {
  return {
    ...fieldMap,
    [k]: (fieldMap[k] ?? []).flatMap((x) =>
      x !== item ? [x] : next == null ? [] : [next],
    ),
  };
}
const def: Scope = { period: "latest", kind: "standard" };
const display = (k: string, v: string) =>
  Object.hasOwn(quickLabels, k)
    ? uiLabel(quickLabels[k]) + " " + (v || msg("未知"))
    : k === "mode"
      ? term(modeName(v))
      : k === "lobby"
        ? term(lobbyName(v))
        : k === "result"
          ? v === "win"
            ? msg("胜")
            : v === "lose"
              ? msg("负")
              : msg("其他")
          : ([
              "stage",
              "weapon",
              "specialWeapon",
              "medals",
              "ko",
              "status",
              "hasNotes",
              "hasMedia",
            ].includes(k)
              ? term(v)
              : v) || msg("未知");

function workspaceLabel(pg: string) {
  if (pg === "rotations") return msg("日程");
  return Object.hasOwn(pages, pg)
    ? uiLabel(pages[pg as keyof typeof pages])
    : pg;
}

export function SplatoonWorkspace(props: GameWorkspaceSurfaceProps) {
  const {
    profile,
    page,
    practice,
    online,
    visit,
    pageSlot,
    toolbarSlot,
    bannerSlot,
    notesSlot,
    update,
    notify,
    notifySpecial,
    navigate,
    openMedia,
    openHighlight,
    ensurePersonal,
    dismissHostModals,
    registerBridge,
    onRouteStateChange,
    onSyncStateChange,
  } = props;
  const language = useLanguage();
  const p = profile as Profile;
  const [scope, scopeSet] = useState<Scope>(
    () =>
      (p.prefs.scope as Scope) ||
      (p.prefs.start === "battles" ? { kind: "archive" } : def),
  );
  const [undo, setUndo] = useState<Scope>();
  const [filter, filters] = useState(false);
  const [drilled, drilling] = useState<{
    list: Set<string>;
    filters?: Scope;
    label: string;
    page: string;
    scroll: number;
  }>();
  const [compare, comparing] = useState<Compare>();
  const [stageView, setStageView] = useState(initialStages);
  const [recordKind, setRecordKind] = useState<"vs" | "coop">("vs");
  const [coopTarget, setCoopTarget] = useState<{
    id?: string;
    stage?: string;
  }>();
  const [focus, focusSet] = useState<string>();
  const [tool, open] = useState<{
    mode: "edit" | "import" | "history";
    battle?: Battle;
    initialSite?: ImportSite;
    initialKind?: "vs" | "coop";
  }>();
  const [autoSyncPrefs, setAutoSyncPrefs] = useState<AutoSyncPrefs>(() =>
    loadAutoSyncPrefs(),
  );
  const updateAutoSyncPrefs = useCallback((next: AutoSyncPrefs) => {
    setAutoSyncPrefs(next);
    saveAutoSyncPrefs(next);
  }, []);
  const autoSync = useAutoSync({
    online,
    active: !practice && !p.demo && !p.game,
    paused: Boolean(tool),
    battles: p.battles,
    coops: p.coops,
    profileId: p.id,
    prefs: autoSyncPrefs,
  });
  const demoSchedule = useMemo(
    () => (practice ? practiceSchedule() : undefined),
    [practice, visit],
  );

  const prevProfileId = useRef(p.id);
  const keepToolOnNextProfileRef = useRef(false);
  useEffect(() => {
    if (prevProfileId.current !== p.id) {
      prevProfileId.current = p.id;
      if (keepToolOnNextProfileRef.current) {
        keepToolOnNextProfileRef.current = false;
      } else {
        open(undefined);
      }
      focusSet(undefined);
      filters(false);
      setStageView(initialStages);
      drilling(undefined);
      setRecordKind("vs");
      setCoopTarget(undefined);
      scopeSet(
        (p.prefs.scope as Scope) ||
          (p.prefs.start === "battles" ? { kind: "archive" } : def),
      );
      setUndo(undefined);
      comparing(undefined);
    }
  }, [p.id, p.prefs.scope, p.prefs.start]);

  useEffect(() => {
    onRouteStateChange?.({
      recordKind: page === "battles" ? recordKind : undefined,
      shiftId:
        page === "battles" && recordKind === "coop"
          ? coopTarget?.id
          : undefined,
      detailId: focus,
    });
  }, [page, recordKind, coopTarget, focus, onRouteStateChange]);

  const sorted = useMemo(() => sortRows(p.battles), [p.battles]);
  const sessions = useMemo(
    () => sessionIndex(sorted, Number(p.prefs.gap) || 30),
    [sorted, p.prefs.gap],
  );
  const linked = useMemo(
    () => new Set(p.media.flatMap((m) => m.links.map((l) => l.battleId))),
    [p.media],
  );
  const hits = useMemo(
    () =>
      drilled
        ? filterRows(
            sorted.filter((b) => drilled.list.has(b.id)),
            { kind: "archive", ...drilled.filters },
            sessions,
            linked,
          )
        : filterRows(sorted, scope, sessions, linked),
    [sorted, scope, sessions, drilled, linked],
  );
  const rows = useMemo(
    () => (page === "battles" ? hits : hits.filter(eligible)),
    [hits, page],
  );
  const views = (p.prefs.views as Saved[]) || [];
  const selectedView =
    views.find((v) => v.q === scope) ??
    (p.prefs.scope === scope ? defaultView(views, scope) : undefined);
  const lockedView = selectedView && builtInView(p, selectedView);
  const focused = sorted.find((b) => b.id === focus);
  const f = scope.fields || {};
  const changed =
    Object.values(f).flat().length +
    Number(!!scope.fav) +
    Number(!!scope.from || !!scope.to) +
    Number(!!scope.query);
  const qperiod = scope.limit ? "n" + scope.limit : scope.period || "all";

  function setQ(q: Scope) {
    setStageView(initialStages);
    setUndo(scope);
    scopeSet(q);
    drilling(undefined);
  }
  function closeModals() {
    open(undefined);
    focusSet(undefined);
    filters(false);
    dismissHostModals();
  }
  function detail(id: string) {
    dismissHostModals();
    focusSet(id);
  }
  function clearTransientView(preserveTool = false) {
    if (!preserveTool) open(undefined);
    focusSet(undefined);
    filters(false);
    setStageView(initialStages);
    drilling(undefined);
    setRecordKind("vs");
    setCoopTarget(undefined);
  }
  function onExternalNavigate(nextPage: string) {
    clearTransientView();
    if (nextPage === "battles" && page !== "battles") {
      scopeSet({ kind: "archive" });
      setUndo(undefined);
    } else if (nextPage !== "battles" && scope.kind === "archive") {
      scopeSet({ ...scope, kind: "standard" });
      setUndo(undefined);
    }
  }
  function goPage(pg: string) {
    onExternalNavigate(pg);
    navigate(pg);
  }
  function edit(b?: Battle) {
    closeModals();
    if (!b && p.demo) {
      keepToolOnNextProfileRef.current = true;
      ensurePersonal();
    }
    open({ mode: "edit", battle: b });
  }
  function startImport(
    initialSite: ImportSite = "file",
    initialKind?: "vs" | "coop",
  ) {
    if (p.demo) {
      keepToolOnNextProfileRef.current = true;
      ensurePersonal();
    }
    open({ mode: "import", initialSite, initialKind });
  }
  function drill(list: Battle[], label: string) {
    closeModals();
    setRecordKind("vs");
    setCoopTarget(undefined);
    drilling({
      list: new Set(list.map((b) => b.id)),
      label,
      scroll: drilled?.scroll ?? window.scrollY,
      page: drilled?.page ?? (page === "plugin" ? "home" : page),
    });
    navigate("battles");
    window.scrollTo(0, 0);
  }
  function openCoopShift(id?: string) {
    setStageView(initialStages);
    closeModals();
    drilling(undefined);
    navigate("battles");
    setRecordKind("coop");
    setCoopTarget(id ? { id } : undefined);
    window.scrollTo(0, 0);
  }
  function openStageRecords(kind: "battle" | "coop", stage: string) {
    goPage("battles");
    if (kind === "coop") {
      setRecordKind("coop");
      setCoopTarget({ stage });
    } else {
      scopeSet({ kind: "archive", fields: { stage: [stage] } });
    }
  }
  function openBatch(batch: string) {
    const ids = new Set(
      p.history
        .filter((r) => r.id.startsWith(batch + ":"))
        .map((r) => r.after?.id),
    );
    const list = p.battles.filter((b) => ids.has(b.id));
    if (!list.length) {
      notify(msg("本批对局已移除或撤销。"));
      return;
    }
    notify("");
    drill(list, msg("本批导入"));
  }
  function saveView() {
    const name = prompt(msg("给筛选视图命名，同名将更新"))?.trim();
    if (!name) return;
    if (views.some((v) => v.name === name && builtInView(p, v))) {
      notify(msg("内置视图不能覆盖，请换个名称"));
      return;
    }
    const q = { ...scope };
    const isDefault =
      defaultView(views, p.prefs.scope as Scope | undefined)?.name === name;
    scopeSet(q);
    update((d: Profile) => {
      d.prefs.views = [{ name, q }, ...views.filter((v) => v.name !== name)];
      if (isDefault) {
        d.prefs.scope = q;
        if (q.kind === "archive") d.prefs.start = "battles";
      }
    });
    notify(msg("视图已保存"));
  }
  function removeView(view: Saved) {
    removeSavedView(p, views, view, update, notify);
  }

  const syncSnapshot = useMemo(
    () => ({
      sync: autoSync,
      prefs: autoSyncPrefs,
      change: updateAutoSyncPrefs,
      online,
    }),
    [autoSync, autoSyncPrefs, updateAutoSyncPrefs, online],
  );
  useEffect(() => {
    onSyncStateChange?.(syncSnapshot);
  }, [syncSnapshot, onSyncStateChange]);

  const bridgeRef = useRef<GameWorkspaceBridge | null>(null);
  bridgeRef.current = {
    openDetail(id, kind) {
      if (kind === "coop") openCoopShift(id);
      else detail(id);
    },
    openEditor(record) {
      edit(record as Battle | undefined);
    },
    openImport(initialSite, initialKind) {
      startImport(
        (initialSite as ImportSite) || "file",
        initialKind === "coop"
          ? "coop"
          : initialKind === "vs"
            ? "vs"
            : undefined,
      );
    },
    openHistory() {
      open({ mode: "history" });
    },
    openPendingReview() {
      drill(
        sorted.filter((b) => !eligible(b)),
        msg("未纳入常规统计"),
      );
    },
    openBatch,
    openRecordKind(kind, shiftId) {
      if (kind === "coop") {
        openCoopShift(shiftId);
      } else {
        setRecordKind("vs");
        setCoopTarget(undefined);
      }
    },
    drill(ids, label) {
      const idSet = new Set(ids);
      const list = sorted.filter((b) => idSet.has(b.id));
      drill(list, label);
    },
    onExternalNavigate,
    applyRoute(nextPage, subpath, query) {
      if (nextPage === "battles") {
        if (page !== "battles") {
          scopeSet({ kind: "archive" });
          setUndo(undefined);
        }
        if (subpath[0] === "coop") {
          setRecordKind("coop");
          setCoopTarget(query.shift ? { id: query.shift } : undefined);
        } else {
          setRecordKind("vs");
          setCoopTarget(undefined);
        }
      } else if (scope.kind === "archive") {
        scopeSet({ ...scope, kind: "standard" });
        setUndo(undefined);
      }
      if (query.detail) focusSet(query.detail);
      else focusSet(undefined);
    },
    applyPracticeScene(scene, guide, stepId) {
      clearTransientView();
      const coop = ["coop", "failed", "shift", "crew"].includes(scene);
      scopeSet(
        stepId === "period" || guide === "app"
          ? def
          : { kind: "standard", period: "all" },
      );
      comparing(undefined);
      setUndo(undefined);
      if (coop) setRecordKind("coop");
      if (scene === "shift" || scene === "crew") {
        setCoopTarget({
          id: p.coops?.find((s: CoopShift) => s.cleared === false)?.id,
        });
      }
      if (scene === "battle" || scene === "player") {
        focusSet(p.battles.find((b) => b.result === "lose")?.id);
      }
      if (scene === "drill") {
        const stage = p.battles[0]?.stage;
        if (stage) {
          drilling({
            list: new Set(
              p.battles.filter((b) => b.stage === stage).map((b) => b.id),
            ),
            label: stage,
            page: "analysis",
            scroll: 0,
          });
        }
      }
      if (scene === "editor") open({ mode: "edit" });
      if (scene === "import" || scene === "review") {
        open({ mode: "import", initialSite: "file" });
      }
    },
    captureViewState() {
      return {
        scope,
        undo,
        drilled: drilled ? { ...drilled, list: [...drilled.list] } : undefined,
        compare,
        stageView,
        recordKind,
        coopTarget,
      };
    },
    restoreViewState(snapshot) {
      if (!snapshot || typeof snapshot !== "object") return;
      const s = snapshot as {
        scope?: Scope;
        undo?: Scope;
        drilled?: {
          list: string[];
          filters?: Scope;
          label: string;
          page: string;
          scroll: number;
        };
        compare?: Compare;
        stageView?: typeof initialStages;
        recordKind?: "vs" | "coop";
        coopTarget?: string | { id?: string; stage?: string };
      };
      if (s.scope) scopeSet(s.scope);
      setUndo(s.undo);
      drilling(
        s.drilled ? { ...s.drilled, list: new Set(s.drilled.list) } : undefined,
      );
      comparing(s.compare);
      if (s.stageView) setStageView(s.stageView);
      if (s.recordKind) setRecordKind(s.recordKind);
      setCoopTarget(
        typeof s.coopTarget === "string" ? { id: s.coopTarget } : s.coopTarget,
      );
    },
    resetViewState() {
      clearTransientView();
      scopeSet(def);
      setUndo(undefined);
      comparing(undefined);
    },
    getPendingCount() {
      return sorted.filter((b) => !eligible(b)).length;
    },
    getRouteState() {
      return {
        recordKind: page === "battles" ? recordKind : undefined,
        shiftId:
          page === "battles" && recordKind === "coop"
            ? coopTarget?.id
            : undefined,
        detailId: focus,
      };
    },
    getSyncState() {
      return syncSnapshot;
    },
  };

  useEffect(() => {
    registerBridge({
      openDetail: (...args) => bridgeRef.current?.openDetail(...args),
      openEditor: (...args) => bridgeRef.current?.openEditor(...args),
      openImport: (...args) => bridgeRef.current?.openImport(...args),
      openHistory: () => bridgeRef.current?.openHistory(),
      openPendingReview: () => bridgeRef.current?.openPendingReview(),
      openBatch: (...args) => bridgeRef.current?.openBatch(...args),
      openRecordKind: (...args) => bridgeRef.current?.openRecordKind(...args),
      drill: (...args) => bridgeRef.current?.drill(...args),
      onExternalNavigate: (...args) =>
        bridgeRef.current?.onExternalNavigate(...args),
      applyRoute: (...args) => bridgeRef.current?.applyRoute(...args),
      applyPracticeScene: (...args) =>
        bridgeRef.current?.applyPracticeScene(...args),
      captureViewState: () => bridgeRef.current?.captureViewState?.(),
      restoreViewState: (snapshot) =>
        bridgeRef.current?.restoreViewState?.(snapshot),
      resetViewState: () => bridgeRef.current?.resetViewState(),
      getPendingCount: () => bridgeRef.current?.getPendingCount() ?? 0,
      getRouteState: () => bridgeRef.current?.getRouteState() ?? {},
      getSyncState: () => bridgeRef.current?.getSyncState() ?? {},
    });
    return () => registerBridge(null);
  }, [registerBridge]);

  const a: Actions = {
    practice,
    profile: p,
    rows,
    update,
    notify: practice ? () => {} : notify,
    detail,
    edit,
    drill,
    goto: goPage as Actions["goto"],
    openMedia,
    openHighlight,
  };

  const isData = ["home", "analysis", "battles"].includes(page);

  const toolbarImportButton = toolbarSlot
    ? createPortal(
        <button
          className="btn primary"
          lang={language}
          data-guide="import"
          onClick={() => startImport("file")}
        >
          <Upload size={16} />
          {msg("导入")}
        </button>,
        toolbarSlot,
      )
    : null;

  const syncBanner =
    bannerSlot &&
    online &&
    page !== "settings" &&
    !practice &&
    !p.demo &&
    (autoSync.unmatched > 0 || autoSync.coopUnmatched > 0) &&
    !autoSync.dismissed
      ? createPortal(
          <div className="syncNotice" role="status">
            <CloudDownload size={15} />
            <span>
              {msg("stat.ink 检测到")}{" "}
              {[
                autoSync.unmatched
                  ? msg("{0} 局新记录", autoSync.unmatched)
                  : "",
                autoSync.coopUnmatched
                  ? msg("{0} 班新打工", autoSync.coopUnmatched)
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <button
              type="button"
              className="textBtn"
              onClick={() =>
                open({
                  mode: "import",
                  initialSite: "stat.ink",
                  initialKind: autoSync.unmatched ? "vs" : "coop",
                })
              }
            >
              {msg("去同步")}
            </button>
            <button
              type="button"
              aria-label={msg("忽略新局提醒")}
              onClick={autoSync.dismiss}
            >
              <X size={15} />
            </button>
          </div>,
          bannerSlot,
        )
      : null;

  const notesContent =
    notesSlot && page === "notes"
      ? (() => {
          const battleNotes = sorted.filter(
            (b) => b.favorite || b.notes || b.tags?.length,
          );
          const coopNotes = [...(p.coops ?? [])]
            .filter((c) => c.favorite || c.notes || c.tags?.length)
            .sort(
              (x, y) =>
                (y.time ?? 0) - (x.time ?? 0) || x.id.localeCompare(y.id),
            );
          const bookmarks = p.media.flatMap((m) =>
            m.marks.map((k) => ({ m, k })),
          );
          return createPortal(
            <div className="notes">
              <section className="panel notePaper">
                <div className="lockerHead">
                  <h2>{msg("笔记与收藏")}</h2>
                  <p className="muted">
                    {msg("从对局详情写下观察，或在媒体中记录带时间的书签。")}
                  </p>
                  <button className="btn" onClick={() => goPage("battles")}>
                    {msg("选择对局")}
                  </button>
                </div>
                {battleNotes.length > 0 ? (
                  <div className="noteList">
                    {battleNotes.map((b) => (
                      <button
                        type="button"
                        className="noteItem"
                        key={b.id}
                        onClick={() => detail(b.id)}
                      >
                        <div className="noteHead">
                          <Result b={b} />
                          <strong className="noteTitle">
                            {b.title ||
                              term(modeName(b.mode)) + " · " + stageLabel(b)}
                          </strong>
                          {b.favorite && (
                            <Star
                              size={14}
                              className="noteFav"
                              fill="currentColor"
                              aria-label={msg("已收藏")}
                            />
                          )}
                          {b.time && (
                            <time className="noteDate">{day(b.time)}</time>
                          )}
                        </div>
                        {b.notes && <p className="noteBody">{b.notes}</p>}
                        {!!b.tags?.length && (
                          <div className="noteTags">
                            {b.tags.map((t) => (
                              <span key={t}>{t}</span>
                            ))}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="muted noteEmpty">
                    {msg("还没有对战笔记或收藏，可从对局详情添加。")}
                  </p>
                )}
              </section>
              {coopNotes.length > 0 && (
                <section className="panel coopNotesPanel">
                  <div className="row between wrap">
                    <h2>{msg("打工笔记与收藏")}</h2>
                    <button
                      className="btn"
                      onClick={() => {
                        navigate("battles");
                        setRecordKind("coop");
                      }}
                    >
                      {msg("查看打工记录")}
                    </button>
                  </div>
                  <div className="noteList">
                    {coopNotes.map((c) => (
                      <button
                        type="button"
                        className="noteItem coopNoteItem"
                        key={c.id}
                        onClick={() => openCoopShift(c.id)}
                      >
                        <div className="noteHead">
                          <span
                            className={
                              "coopStatus " +
                              (c.cleared == null
                                ? ""
                                : c.cleared
                                  ? "clear"
                                  : "fail")
                            }
                          >
                            {c.cleared == null
                              ? msg("结果未知")
                              : c.cleared
                                ? msg("通关")
                                : c.clearedWaves != null
                                  ? msg("W{0} 失败", c.clearedWaves + 1)
                                  : msg("失败")}
                          </span>
                          <strong className="noteTitle">{term(c.stage)}</strong>
                          <span className={"coopRuleTag " + c.rule}>
                            {term(coopRuleName(c))}
                          </span>
                          {c.goldenEggs != null && (
                            <span className="noteMeta">
                              {msg("金鲑鱼卵 {0}", c.goldenEggs)}
                            </span>
                          )}
                          {c.favorite && (
                            <Star
                              size={14}
                              className="noteFav"
                              fill="currentColor"
                              aria-label={msg("已收藏")}
                            />
                          )}
                          {c.time && (
                            <time className="noteDate">{day(c.time)}</time>
                          )}
                        </div>
                        {c.notes && <p className="noteBody">{c.notes}</p>}
                        {!!c.tags?.length && (
                          <div className="noteTags">
                            {c.tags.map((t) => (
                              <span key={t}>{t}</span>
                            ))}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section className="panel">
                <div className="row between wrap">
                  <h2>{msg("片段书签")}</h2>
                  <button className="btn" onClick={() => goPage("media")}>
                    {msg("打开媒体库")}
                  </button>
                </div>
                {bookmarks.length > 0 ? (
                  <div className="noteList">
                    {bookmarks.map(({ m, k }) => (
                      <button
                        type="button"
                        className="noteItem bookmarkItem"
                        data-guide="bookmark"
                        data-fresh={!k.id.startsWith("demo-mark-")}
                        key={k.id}
                        onClick={() => openMedia(m.id, k.time)}
                      >
                        <div className="noteHead">
                          <span className="bookmarkTime">
                            {duration(k.time)}
                          </span>
                          <strong className="noteTitle">
                            {k.title || msg("未命名书签")}
                          </strong>
                          <span className="bookmarkMedia">{m.name}</span>
                        </div>
                        {k.notes && <p className="noteBody">{k.notes}</p>}
                        {!!k.tags?.length && (
                          <div className="noteTags">
                            {k.tags.map((t) => (
                              <span key={t}>{t}</span>
                            ))}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="muted noteEmpty">
                    {msg("还没有片段书签，可在媒体库播放或查看回放码时添加。")}
                  </p>
                )}
              </section>
            </div>,
            notesSlot,
          );
        })()
      : null;

  const showPageBody =
    pageSlot && !["media", "settings", "plugin", "notes"].includes(page);

  const pageBody = (
    <div key={`${p.id}:${page}:${visit}`} className="pageStage" lang={language}>
      {page === "rotations" && (
        <Rotations
          key={p.id + ":" + visit}
          profile={p}
          detail={detail}
          openCoop={openCoopShift}
          openStageRecords={openStageRecords}
          practice={demoSchedule}
        />
      )}
      {page === "battles" && !drilled && (
        <div
          className="recordTabs"
          lang={language}
          role="group"
          aria-label={msg("记录模式")}
        >
          <button
            type="button"
            aria-pressed={recordKind === "vs"}
            onClick={() => setRecordKind("vs")}
          >
            {msg("对战")}
          </button>
          <button
            type="button"
            aria-pressed={recordKind === "coop"}
            data-guide="coop"
            onClick={() => setRecordKind("coop")}
          >
            {msg("打工")}
            {p.coops?.length ? " " + p.coops.length : ""}
          </button>
        </div>
      )}
      {isData &&
        !(page === "battles" && !drilled && recordKind === "coop") &&
        (drilled ? (
          <div className="row wrap scopeBar drillBar">
            <button
              className="btn"
              onClick={() => {
                navigate(drilled.page);
                drilling(undefined);
                requestAnimationFrame(() => window.scrollTo(0, drilled.scroll));
              }}
            >
              <ArrowLeft size={16} />
              {msg("返回{0}", workspaceLabel(drilled.page))}
            </button>
            <b>{msg("{0} · {1} 局", drilled.label, rows.length)}</b>
            {Object.entries(drilled.filters?.fields ?? {}).flatMap(
              ([k, values]) =>
                values.map((v) => (
                  <FilterChip
                    key={k + v}
                    field={k}
                    item={v}
                    text={display(k, v)}
                    change={(next) =>
                      drilling({
                        ...drilled,
                        filters: {
                          fields: fieldValues(
                            drilled.filters?.fields ?? {},
                            k,
                            v,
                            next,
                          ),
                        },
                      })
                    }
                  />
                )),
            )}
            <button
              className="textBtn"
              onClick={() => setQ({ kind: "archive" })}
            >
              {msg("全部记录")}
            </button>
          </div>
        ) : (
          <div className="scopeBar" lang={language}>
            <div className="row wrap scopeTools">
              <div
                className="scopeRange"
                role="group"
                aria-label={msg("筛选范围")}
              >
                <label className="scopeSelect">
                  <CalendarDays size={16} />
                  <select
                    aria-label={msg("时间范围")}
                    data-guide="period"
                    value={qperiod}
                    onChange={(e) => {
                      const period = e.target.value;
                      setQ({
                        ...scope,
                        period,
                        from: "",
                        to: "",
                        limit: period.startsWith("n")
                          ? Number(period.slice(1))
                          : undefined,
                      });
                    }}
                  >
                    <option value="latest">{msg("最近活跃日")}</option>
                    <option value="today">{msg("今天")}</option>
                    <option value="session">{msg("最近一组")}</option>
                    <option value="n20">{msg("最近 20 局")}</option>
                    <option value="n50">{msg("最近 50 局")}</option>
                    <option value="all">{msg("全部日期")}</option>
                  </select>
                </label>
                <label className="scopeSelect">
                  <ListFilter size={16} />
                  <select
                    data-guide="sample"
                    aria-label={msg("样本范围")}
                    value={scope.kind || "standard"}
                    onChange={(e) =>
                      setQ({ ...scope, kind: e.target.value as Scope["kind"] })
                    }
                  >
                    <option value="standard">{msg("常规模式")}</option>
                    <option value="valid">{msg("全部双队")}</option>
                    {page === "battles" && (
                      <option value="archive">{msg("全部记录")}</option>
                    )}
                  </select>
                </label>
                <button
                  aria-expanded={filter}
                  className={"btn " + (changed || filter ? "active" : "")}
                  onClick={() => filters(!filter)}
                >
                  <SlidersHorizontal size={15} />
                  {msg("筛选")}
                  {changed ? " " + changed : ""}
                </button>
              </div>
              <div
                className="scopeViews"
                role="group"
                aria-label={msg("筛选视图")}
              >
                <select
                  aria-label={msg("我的视图")}
                  title={
                    selectedView
                      ? builtInView(p, selectedView)
                        ? uiLabel(selectedView.name)
                        : selectedView.name
                      : msg("我的视图")
                  }
                  disabled={!views.length}
                  value={selectedView ? views.indexOf(selectedView) : ""}
                  onChange={(e) => {
                    const q = views[Number(e.target.value)].q;
                    if (q.kind === "archive") navigate("battles");
                    setQ(q);
                  }}
                >
                  <option value="" disabled>
                    {msg("我的视图")}
                  </option>
                  {[true, false].map((builtin) => {
                    const options = views.flatMap((v, i) =>
                      builtInView(p, v) === builtin
                        ? [
                            <option key={i} value={i}>
                              {builtInView(p, v) ? uiLabel(v.name) : v.name}
                            </option>,
                          ]
                        : [],
                    );
                    return options.length ? (
                      <optgroup
                        key={String(builtin)}
                        label={
                          builtin ? msg("内置视图（只读）") : msg("自定义视图")
                        }
                      >
                        {options}
                      </optgroup>
                    ) : null;
                  })}
                </select>
                <button
                  data-guide="save-view"
                  title={msg("保存视图")}
                  onClick={saveView}
                >
                  <BookmarkPlus size={17} />
                </button>
                <button
                  data-guide="delete-view"
                  title={lockedView ? msg("内置视图不能删除") : msg("删除视图")}
                  disabled={!selectedView || lockedView}
                  onClick={() => selectedView && removeView(selectedView)}
                >
                  {lockedView ? (
                    <LockKeyhole size={16} />
                  ) : (
                    <Trash2 size={16} />
                  )}
                </button>
              </div>
              <div className="scopeReadout">
                {scope.period === "latest" && rows[0]?.time ? (
                  <time>{day(rows[0].time)}</time>
                ) : null}
                <span title={msg("当前范围 / 档案总局数")}>
                  <b style={{ minWidth: String(sorted.length).length + "ch" }}>
                    {rows.length}
                  </b>{" "}
                  {msg("/ {0} 局", sorted.length)}
                </span>
                <button
                  data-guide="undo-filter"
                  title={msg("撤销筛选")}
                  disabled={!undo}
                  onClick={() => {
                    if (!undo) return;
                    if (undo.kind === "archive") navigate("battles");
                    scopeSet(undo);
                    setUndo(undefined);
                  }}
                >
                  <Undo2 size={16} />
                </button>
                <button
                  className="textBtn"
                  onClick={() =>
                    setQ({
                      kind: page === "battles" ? "archive" : "standard",
                    })
                  }
                >
                  <RotateCcw size={14} /> {msg("重置")}
                </button>
              </div>
            </div>
            {!!changed && (
              <div className="row wrap">
                {Object.entries(f).flatMap(([k, values]) =>
                  values.map((v) => (
                    <FilterChip
                      key={k + v}
                      field={k}
                      item={v}
                      text={display(k, v)}
                      change={(next) =>
                        setQ({
                          ...scope,
                          fields: fieldValues(f, k, v, next),
                        })
                      }
                    />
                  )),
                )}
                {scope.query && (
                  <button
                    className="chip"
                    onClick={() => setQ({ ...scope, query: "" })}
                  >
                    {scope.query} ×
                  </button>
                )}
                {scope.fav && (
                  <button
                    className="chip"
                    onClick={() => setQ({ ...scope, fav: false })}
                  >
                    {msg("收藏 ×")}
                  </button>
                )}
                {(scope.from || scope.to) && (
                  <span>{msg("{0} 至 {1}", scope.from, scope.to)}</span>
                )}
              </div>
            )}
            {filter && (
              <div className="panel filters">
                <div className="row wrap">
                  <input
                    placeholder={msg("筛选标题、日期、武器、笔记")}
                    value={scope.query || ""}
                    onChange={(e) => setQ({ ...scope, query: e.target.value })}
                  />
                  <input
                    type="date"
                    value={scope.from || ""}
                    onChange={(e) =>
                      setQ({
                        ...scope,
                        from: e.target.value,
                        period: "all",
                        limit: undefined,
                      })
                    }
                  />
                  {msg("至")}
                  <input
                    type="date"
                    value={scope.to || ""}
                    onChange={(e) =>
                      setQ({
                        ...scope,
                        to: e.target.value,
                        period: "all",
                        limit: undefined,
                      })
                    }
                  />
                  <label>
                    <input
                      type="checkbox"
                      checked={!!scope.fav}
                      onChange={(e) =>
                        setQ({ ...scope, fav: e.target.checked })
                      }
                    />
                    {msg("仅收藏")}
                  </label>
                </div>
                {Object.entries(fields).map(([k, label]) => {
                  const options = [
                    ...new Set(
                      sorted.flatMap((b) =>
                        k === "tags"
                          ? b.tags || []
                          : k === "medals"
                            ? medalOptions(b)
                            : [value(b, k, sessions, linked)],
                      ),
                    ),
                  ];
                  const chosen = f[k] || [];
                  return options.length ? (
                    <div key={k} className="row filterRow">
                      <b>{uiLabel(label)}</b>
                      <div>
                        {filterOptions(k, options).map((v) => (
                          <button
                            key={v}
                            aria-pressed={chosen.includes(v)}
                            className={chosen.includes(v) ? "chip" : ""}
                            onClick={() =>
                              setQ({
                                ...scope,
                                fields: {
                                  ...f,
                                  [k]: chosen.includes(v)
                                    ? chosen.filter((x) => x !== v)
                                    : [...chosen, v],
                                },
                              })
                            }
                          >
                            {display(k, v)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null;
                })}
                <button className="btn primary" onClick={() => filters(false)}>
                  {msg("查看 {0} 局", rows.length)}
                </button>
              </div>
            )}
          </div>
        ))}
      {isData && !rows.length && page === "home" && (
        <section className="panel empty inkStart">
          <Database size={44} />
          <h2>
            {sorted.length
              ? msg("当前范围没有匹配的有效对局")
              : msg("建立自己的战绩库")}
          </h2>
          <p>
            {sorted.length
              ? msg("检查模式、时间范围或未纳入统计的原因。")
              : webSyncAvailable()
                ? msg("从 stat.ink、Splashcat 或本地文件导入，或先手记一局。")
                : msg("导入 stat.ink 个人列表 JSON，或从一条手记开始。")}
          </p>
          <div className="row wrap">
            <button className="btn primary" onClick={() => startImport("file")}>
              {msg("导入战绩")}
            </button>
            <button className="btn" onClick={() => goPage("battles")}>
              {msg("查看全部记录")}
            </button>
            <button className="btn" onClick={() => openMedia()}>
              {msg("打开录像")}
            </button>
          </div>
        </section>
      )}
      {page === "home" && !!rows.length && (
        <Home
          a={a}
          stageView={stageView}
          changeStage={setStageView}
          masked={f.result?.length === 1}
          openCoop={() => {
            navigate("battles");
            setRecordKind("coop");
          }}
        />
      )}
      {page === "battles" &&
        (!drilled && recordKind === "coop" ? (
          <CoopView
            a={a}
            openImport={() => startImport("file")}
            initialShiftId={coopTarget?.id}
            initialStage={coopTarget?.stage}
            onClearInitial={() => setCoopTarget(undefined)}
          />
        ) : (
          <Battles
            key={p.id}
            a={a}
            linked={linked}
            append={(b, k, option) => {
              const item = option ?? value(b, k, sessions, linked);
              if (drilled)
                drilling({
                  ...drilled,
                  filters: appendField(drilled.filters ?? {}, k, item),
                });
              else {
                const next = appendField(scope, k, item);
                if (next !== scope) setQ(next);
              }
            }}
            rows={rows}
            sessions={sessions}
            compare={(x, y) => {
              navigate("analysis");
              setQ({ kind: "valid", period: "all" });
              setUndo(undefined);
              comparing({ a: x, b: y, token: Date.now() });
            }}
          />
        ))}
      {page === "analysis" && <Analysis {...a} compare={compare} />}
    </div>
  );

  return (
    <>
      {toolbarImportButton}
      {syncBanner}
      {notesContent}
      {showPageBody && createPortal(pageBody, pageSlot)}
      {focused && (
        <Detail
          a={a}
          key={focused.id + ":" + visit}
          b={focused}
          close={() => focusSet(undefined)}
          step={(n) => {
            const index = rows.indexOf(focused);
            if (index >= 0 && rows[index + n]) detail(rows[index + n].id);
            else notify(msg("已到范围边界"));
          }}
          facet={(k, v) => {
            const event = k === "mode" && isEventBattle(focused);
            drill(
              (rows.includes(focused) ? rows : sorted).filter((b) => {
                if (k === "stage")
                  return battleStageName(b) === battleStageName(focused);
                if (k === "mode") return matchesBattleRule(b, v, event);
                return value(b, k, sessions) === v;
              }),
              k === "stage"
                ? stageLabel(focused)
                : (event ? term(lobbyName("event")) + " · " : "") +
                    display(k, v),
            );
          }}
        />
      )}
      {tool && (
        <DataTools
          key={"tools-" + visit}
          {...a}
          {...tool}
          close={() => open(undefined)}
          openRotations={() => goPage("rotations")}
          openBatch={openBatch}
          autoSyncPrefs={autoSyncPrefs}
          onAutoSyncPrefsChange={updateAutoSyncPrefs}
          onCheckAutoSync={autoSync.checkNow}
          onImported={(batch, count, note) => {
            notify(
              note
                ? msg("已导入 {0} 条，{1}", count, note)
                : msg("已导入 {0} 条", count),
              batch,
            );
          }}
          onCoopImported={(_batch, count) => {
            notifySpecial?.("coop", count);
          }}
        />
      )}
    </>
  );
}

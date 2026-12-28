import { initialStages, stageLabel, StagePhoto } from "./StageGallery";
import { ArtCredits } from "./InkArt";
import { useState, useMemo, useRef, useCallback, useEffect } from "react";
import type { Actions, Profile, Page, Battle } from "./model";
import type { Scope } from "./core";
import {
  filterRows,
  sortRows,
  sessionIndex,
  pages,
  blank,
  backup,
  restore,
  download,
  eligible,
  value,
  searchText,
  example,
} from "./core";
import { day, clock, modeName, lobbyName, duration } from "./labels";
import { coopRuleName } from "./coopImport";
import { Home, Modal, Result } from "./Home";
import { Battles, Detail } from "./Battles";
import { CoopView, shiftSearchText } from "./CoopView";
import { Analysis } from "./Analysis";
import { DataTools, type ImportSite } from "./DataTools";
import { isLoopback } from "./communityHost";
import {
  loadAutoSyncPrefs,
  saveAutoSyncPrefs,
  useAutoSync,
  type AutoSyncPrefs,
} from "./autoSync";
import { MediaLibrary } from "./MediaLibrary";
import { forgetMedia } from "./mediaCore";
import { produce } from "immer";
import { get } from "idb-keyval";
import { Writer, storeKey, type Vault } from "./storage";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Layers3,
  ChartSpline,
  Film,
  BookOpen,
  Settings2,
  FilePlus2,
  Search,
  Upload,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  SlidersHorizontal,
  ArrowLeft,
  Undo2,
  BookmarkPlus,
  CalendarDays,
  ListFilter,
  RotateCcw,
  ArrowRight,
  Bookmark,
  CircleHelp,
  FlaskConical,
  Database,
  ShieldCheck,
  Sun,
  Moon,
  CloudDownload,
  Star,
  X,
} from "lucide-react";
import { Generic, GenericEditor } from "./Generic";
import { GameButton, GamePicker, ThemeSwitch, builtin } from "./GamePicker";
import { AppSettings, upgradeVault, type RailMode } from "./AppSettings";
import { useOnboarding, type Destination } from "./Onboarding";
import { PageHelp } from "./PageHelp";
import { practiceVault } from "./guidePractice";
import type { Guide, Lesson } from "./tourSteps";
import { loadMotionPref, saveMotionPref, type MotionPref } from "./motion";
import { useColorMode } from "./colorMode";
import { activate, gameId, profilesFor, renameGame, gamesIn } from "./games";
import "./app.css";
import "./themes.css";
import "./workspace.css";
import "./navigation.css";
import "./settings.css";
import "./motion.css";
import "./appearance.css";
import "./paper.css";
import "./coopTheme.css";
import "./onboarding.css";

const icons = {
  home: LayoutDashboard,
  battles: Layers3,
  analysis: ChartSpline,
  media: Film,
  notes: BookOpen,
  settings: Settings2,
};

type Compare = { a: string[]; b: string[]; token: number };

function preference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const root = createRoot(document.getElementById("root")!);
function buildFreshDemo(prev: Profile, keepPrefs: readonly string[]): Profile {
  const fresh = example();
  fresh.id = prev.id;
  const prefs: Record<string, unknown> = { ...fresh.prefs };
  for (const key of keepPrefs) {
    if (prev.prefs[key] !== undefined) prefs[key] = prev.prefs[key];
  }
  fresh.prefs = prefs;
  return fresh;
}
function newVault() {
  const demo = example();
  // View preferences can be chosen before the first IndexedDB save.
  demo.id = "demo-splatoon3";
  return { profiles: [blank("我的档案"), demo], current: demo.id, rev: 0 };
}
const fields: Record<string, string> = {
  mode: "规则",
  stage: "场地",
  weapon: "武器",
  lobby: "队列",
  version: "版本",
  result: "结果",
  ko: "结束方式",
  tags: "标签",
  source: "来源",
  status: "状态",
  session: "场次",
};
type Saved = { name: string; q: Scope };
const def: Scope = { period: "latest", kind: "standard" };
const display = (k: string, v: string) =>
  k === "mode"
    ? modeName(v)
    : k === "lobby"
      ? lobbyName(v)
      : k === "result"
        ? v === "win"
          ? "胜"
          : v === "lose"
            ? "负"
            : "其他"
        : v || "未知";
function App({ initial }: { initial: Vault }) {
  const [vault, setDb] = useState(initial),
    current = useRef(initial);
  const [practice, setPractice] = useState<Vault>();
  const [visit, setVisit] = useState(0);
  const db = practice ?? vault;
  const original = vault.profiles.find((x) => x.id === vault.current)!;
  const p = db.profiles.find((x) => x.id === db.current)!;
  const [saveState, saving] = useState("本地存储"),
    [error, fail] = useState("");
  const [toast, show] = useState(
    sessionStorage.getItem("ink-import-pending")
      ? "上次导入可能中断，请检查批次后再导入"
      : "",
  );
  const timeout = useRef(0);
  const [savedBatch, setSavedBatch] = useState<string>();
  const [savedCoop, setSavedCoop] = useState(false);
  const notify = useCallback((s: string, batch?: string) => {
    setSavedCoop(false);
    setSavedBatch(batch);
    show(s);
    window.clearTimeout(timeout.current);
    timeout.current = window.setTimeout(() => show(""), batch ? 9000 : 4200);
  }, []);
  const notifyCoop = useCallback((count: number) => {
    setSavedBatch(undefined);
    setSavedCoop(true);
    show("已导入 " + count + " 条打工记录");
    window.clearTimeout(timeout.current);
    timeout.current = window.setTimeout(() => {
      show("");
      setSavedCoop(false);
    }, 9000);
  }, []);
  const [writer] = useState(() => new Writer());
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (writer.pending) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [writer]);
  function mutate(f: (draft: Vault) => void, afterSave?: () => void) {
    if (practice) {
      setPractice((previous) => previous && produce(previous, f));
      return;
    }
    if (writer.stopped) return;
    const parent = current.current;
    const next = produce(parent, (d) => {
      f(d);
      d.rev++;
      d.commit = crypto.randomUUID();
    });
    current.current = next;
    setDb(next);
    saving("保存中…");
    writer.enqueue(
      parent,
      next,
      () => {
        if (next === current.current) saving("已保存到本地");
        afterSave?.();
      },
      (e) => {
        fail(e.message);
        saving("写入失败");
      },
    );
  }
  const update = useCallback<Actions["update"]>(
    (fn, afterSave) =>
      mutate((d) => {
        const profile = d.profiles.find((x) => x.id === p.id);
        if (profile) fn(profile);
      }, afterSave),
    [p.id],
  );
  const [page, setPage] = useState<Page>((p.prefs.start as Page) || "home");
  const [scope, scopeSet] = useState<Scope>(
    (p.prefs.scope as Scope) ||
      (page === "battles" ? { kind: "archive" } : def),
  );
  const [drilled, drilling] = useState<{
    list: Set<string>;
    label: string;
    scroll: number;
    page: Page;
  }>();
  const [focus, focusSet] = useState<string>(),
    [filter, filters] = useState(false),
    [search, searching] = useState(""),
    [find, searchOpen] = useState(false);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.shiftKey ||
        !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== "k" ||
        document.querySelector("dialog[open]") ||
        error
      )
        return;
      e.preventDefault();
      searchOpen(true);
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [error]);
  const [tool, open] = useState<{
    mode: "edit" | "history" | "import";
    battle?: Battle;
    initialKind?: "vs" | "coop";
    initialSite?: ImportSite;
  }>();
  const [recordKind, setRecordKind] = useState<"vs" | "coop">("vs");
  const [coopTarget, setCoopTarget] = useState<string>();
  const [settingsTab, setSettingsTab] = useState<"profile" | "app">("profile");
  const online =
    Boolean(import.meta.env.LOCAL_SYNC) &&
    location.protocol === "http:" &&
    isLoopback(location.host);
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
  const [compare, comparing] = useState<Compare>(),
    [target, targeting] = useState<{
      id: string;
      time?: number;
      token: number;
    }>();
  const [stageView, setStageView] = useState(initialStages);
  // The old #watch bookmark now opens the ordinary demo library.
  useEffect(() => {
    const enter = () => {
      if (!["#watch", "#demo-media"].includes(location.hash)) return;
      history.replaceState(history.state, "", location.href.split("#")[0]);
      const demo = db.profiles.find((x) => x.demo && !x.game);
      if (demo && demo.id !== p.id) switchTo(demo);
      go("media");
    };
    enter();
    window.addEventListener("hashchange", enter);
    return () => window.removeEventListener("hashchange", enter);
  }, [p.id, db.profiles]);
  const [gameOpen, setGameOpen] = useState(false);
  const [rail, setRail] = useState<RailMode>(() => {
    const pref = preference("matchreel-rail");
    return pref === "compact" || pref === "floating" ? pref : "pinned";
  });
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navigation.current;
    if (!nav) return;
    const reveal = () => {
      const item = nav.querySelector("button[aria-current]");
      if (!item || nav.scrollWidth <= nav.clientWidth) return;
      const box = item.getBoundingClientRect();
      const view = nav.getBoundingClientRect();
      if (box.left < view.left) nav.scrollLeft += box.left - view.left;
      else if (box.right > view.right) nav.scrollLeft += box.right - view.right;
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    reveal();
    return () => observer.disconnect();
  }, [page]);
  function changeRail(mode: RailMode) {
    setRail(mode);
    try {
      localStorage.setItem("matchreel-rail", mode);
    } catch {
      notify("无法记住侧栏偏好");
    }
  }
  const [motion, setMotion] = useState<MotionPref>(() => loadMotionPref());
  useEffect(() => {
    document.documentElement.dataset.motion = motion;
  }, [motion]);
  function changeMotion(next: MotionPref) {
    setMotion(next);
    try {
      saveMotionPref(next);
    } catch {
      notify("无法记住动效偏好");
    }
  }
  const color = useColorMode(notify);
  const switchLabel = color.light ? "切换到深色模式" : "切换到浅色模式";
  const [rich, setRich] = useState(() => preference("ink-theme") !== "simple");
  function toggle(value: boolean) {
    setRich(value);
    try {
      localStorage.setItem("ink-theme", value ? "game" : "simple");
    } catch {
      notify("无法记住外观偏好");
    }
  }
  function resetUiPrefs() {
    toggle(true);
    changeRail("pinned");
    changeMotion("auto");
    notify("已恢复默认界面设置");
    color.change("dark");
  }
  const [sw, swOpen] = useState(false);
  const backupButton = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<(() => void) | undefined>(undefined);
  const destination = useRef<Destination | undefined>(undefined);
  const onboarding = useOnboarding({
    profile: original,
    online,
    enter: enterPractice,
    exit: exitPractice,
    closeSearch: () => searchOpen(false),
  });
  useEffect(() => {
    const to = destination.current;
    if (practice || !to) return;
    if (to === "backup" && (page !== "settings" || settingsTab !== "profile")) {
      go("settings");
      return;
    }
    destination.current = undefined;
    if (to === "manual") edit();
    else if (to === "backup") backupButton.current?.focus();
    else startImport(to);
  }, [practice, page, settingsTab]);
  const [undo, setUndo] = useState<Scope>();
  const sorted = useMemo(() => sortRows(p.battles), [p.battles]);
  const sessions = useMemo(
    () => sessionIndex(sorted, Number(p.prefs.gap) || 30),
    [sorted, p.prefs.gap],
  );

  const hits = useMemo(
    () =>
      drilled
        ? sorted.filter((b) => drilled.list.has(b.id))
        : filterRows(sorted, scope, sessions),
    [sorted, scope, sessions, drilled, page],
  );
  const rows = useMemo(
    () =>
      p.game
        ? drilled
          ? hits
          : sorted
        : page === "battles"
          ? hits
          : hits.filter(eligible),
    [hits, page, p.game, drilled, sorted],
  );
  const views = (p.prefs.views as Saved[]) || [];
  const focused = sorted.find((b) => b.id === focus);
  function dismiss() {
    open(undefined);
    focusSet(undefined);
    searchOpen(false);
    swOpen(false);
    setGameOpen(false);
    filters(false);
  }
  function enterPractice(guide: Guide, step: Lesson) {
    if (!practice) {
      const y = window.scrollY;
      const trigger = (document.activeElement as HTMLElement | null)?.dataset
        .course;
      returnTo.current = () => {
        setPage(page);
        setSettingsTab(settingsTab);
        setRecordKind(recordKind);
        setStageView(stageView);
        filters(filter);
        searching(search);
        scopeSet(scope);
        setUndo(undo);
        comparing(compare);
        drilling(drilled);
        targeting(target);
        setCoopTarget(coopTarget);
        if (!destination.current)
          requestAnimationFrame(() => {
            window.scrollTo(0, y);
            const entry =
              document.querySelector<HTMLElement>(
                '[data-course="' + trigger + '"]',
              ) ??
              document.querySelector<HTMLElement>(".guideEntry") ??
              document.querySelector<HTMLElement>(".toolbar h1");
            entry?.focus({ preventScroll: true });
          });
      };
    }
    const { scene } = step;
    const next =
      practice && guide === "app" ? practice : practiceVault(original, guide);
    const sample = next.profiles[0];
    setPractice(next);
    setVisit((n) => n + 1);
    const coop = ["coop", "failed", "shift", "crew"].includes(scene);
    const pg =
      scene === "analysis" || scene === "matrix"
        ? "analysis"
        : coop || ["battles", "cards", "drill"].includes(scene)
          ? "battles"
          : scene === "settings" || scene === "preferences"
            ? "settings"
            : scene === "media" || scene === "bookmark"
              ? "media"
              : scene === "notes"
                ? "notes"
                : "home";
    go(pg);
    scopeSet(
      step.id === "period" || guide === "app"
        ? def
        : { kind: "standard", period: "all" },
    );
    comparing(undefined);
    setUndo(undefined);
    searching("");
    if (coop) setRecordKind("coop");
    if (scene === "shift" || scene === "crew")
      setCoopTarget(sample.coops?.find((s) => s.cleared === false)?.id);
    if (scene === "battle" || scene === "player")
      focusSet(sample.battles.find((b) => b.result === "lose")?.id);
    if (scene === "drill") {
      const stage = sample.battles[0].stage;
      drilling({
        list: new Set(
          sample.battles.filter((b) => b.stage === stage).map((b) => b.id),
        ),
        label: stage,
        page: "analysis",
        scroll: 0,
      });
    }
    if (scene === "preferences") setSettingsTab("app");
    if (scene === "games") setGameOpen(true);
    if (scene === "profiles") swOpen(true);
    if (scene === "search") searchOpen(true);
    if (scene === "editor") open({ mode: "edit" });
    if (scene === "import" || scene === "review")
      open({ mode: "import", initialSite: "file" });
    if (step.id === "return") {
      const media = sample.media[0];
      targeting({ id: media.id, time: media.marks[0].time, token: Date.now() });
    }
  }
  function exitPractice(to?: Destination) {
    destination.current = to;
    dismiss();
    setPractice(undefined);
    returnTo.current?.();
    returnTo.current = undefined;
  }
  function setQ(q: Scope) {
    setStageView(initialStages);
    setUndo(scope);
    scopeSet(q);
    drilling(undefined);
  }
  function go(pg: Page) {
    setStageView(initialStages);
    dismiss();
    targeting(undefined);
    drilling(undefined);
    setRecordKind("vs");
    setCoopTarget(undefined);
    setSettingsTab("profile");
    setPage(pg);
    window.scrollTo(0, 0);
    if (pg === "battles" && page !== "battles") {
      scopeSet({ kind: "archive" });
      setUndo(undefined);
    }
    if (pg !== "battles" && scope.kind === "archive") {
      scopeSet({ ...scope, kind: "standard" });
      setUndo(undefined);
    }
  }
  function openCoopShift(id: string) {
    setStageView(initialStages);
    dismiss();
    targeting(undefined);
    drilling(undefined);
    setPage("battles");
    setRecordKind("coop");
    setCoopTarget(id);
    window.scrollTo(0, 0);
  }
  function switchTo(next: Profile, add = false) {
    mutate((d) => {
      activate(d, next, add);
    });
    setRecordKind("vs");
    setCoopTarget(undefined);
    go((next.prefs.start as Page) || "home");
    scopeSet(
      (next.prefs.scope as Scope) ||
        (next.prefs.start === "battles" ? { kind: "archive" } : def),
    );
    setUndo(undefined);
    comparing(undefined);
    searching("");
  }
  function personal() {
    const next = profilesFor(db, gameId(p)).find((x) => !x.demo);
    switchTo(next || { ...blank("我的档案"), game: p.game }, !next);
  }
  function drill(list: Battle[], label: string) {
    dismiss();
    setRecordKind("vs");
    setCoopTarget(undefined);
    drilling({
      list: new Set(list.map((b) => b.id)),
      label,
      scroll: drilled?.scroll ?? window.scrollY,
      page: drilled?.page ?? page,
    });
    setPage("battles");
    window.scrollTo(0, 0);
  }
  function openBatch(batch: string) {
    const ids = new Set(
      p.history
        .filter((r) => r.id.startsWith(batch + ":"))
        .map((r) => r.after?.id),
    );
    const list = p.battles.filter((b) => ids.has(b.id));
    if (!list.length) {
      notify("本批对局已移除或撤销。");
      return;
    }
    show("");
    drill(list, "本批导入");
  }
  function detail(id: string) {
    searchOpen(false);
    focusSet(id);
  }
  function edit(b?: Battle) {
    dismiss();
    if (!b && p.demo) personal();
    open({ mode: "edit", battle: b });
  }
  function openMedia(id?: string, time?: number) {
    go("media");
    if (id) targeting({ id, time, token: Date.now() });
  }
  const a: Actions = {
    practice: !!practice,
    profile: p,
    rows,
    update,
    notify: practice ? () => {} : notify,
    detail,
    edit,
    drill,
    goto: go,
    openMedia,
  };
  const isData =
    (!p.game || !!drilled) && ["home", "analysis", "battles"].includes(page);
  const f = scope.fields || {};
  const term = search.trim().toLowerCase();
  const searched = find
    ? sorted.filter(
        (b) =>
          searchText(b, !!p.game).includes(term) ||
          (!p.game && stageLabel(b).toLowerCase().includes(term)),
      )
    : [];
  const shiftHits =
    find && term && !p.game
      ? (p.coops ?? []).filter((c) => shiftSearchText(c).includes(term))
      : [];
  const mediaHits = find
    ? p.media.filter((m) =>
        [m.name, m.notes, m.code].join(" ").toLowerCase().includes(term),
      )
    : [];
  const markHits = find
    ? p.media.flatMap((m) =>
        m.marks
          .filter((k) =>
            [k.title, k.notes, ...(k.tags || [])]
              .join(" ")
              .toLowerCase()
              .includes(term),
          )
          .map((k) => ({ m, k })),
      )
    : [];
  function startImport(initialSite: ImportSite) {
    if (p.demo) personal();
    open({ mode: "import", initialSite });
  }
  function doImport() {
    startImport("file");
  }
  function saveView() {
    const name = prompt("给筛选视图命名，同名将更新")?.trim();
    if (!name) return;
    update((d) => {
      d.prefs.views = [
        { name, q: scope },
        ...views.filter((v) => v.name !== name),
      ];
    });
    notify("视图已保存");
  }
  const changed =
    Object.values(f).flat().length +
    Number(!!scope.fav) +
    Number(!!scope.from || !!scope.to) +
    Number(!!scope.query);
  const qperiod = scope.limit ? "n" + scope.limit : scope.period || "all";
  if (error)
    return (
      <main className="desk">
        <div role="alert" className="panel">
          <h1>本次变更未保存</h1>
          <p>{error}</p>
          <p>
            为防止覆盖其他窗口的修改，本窗口已暂停编辑。可先下载要保留的档案副本，再重新载入已保存的版本。
          </p>
          {db.profiles.map((profile) => (
            <button
              key={profile.id}
              className="btn"
              onClick={() =>
                download("未保存-" + profile.id + ".json", backup(profile))
              }
            >
              备份 {profile.name} · {profile.game?.name || builtin} ·{" "}
              {profile.battles.length} 局
            </button>
          ))}
          <button
            className="btn primary"
            onClick={() => window.location.reload()}
          >
            重新载入已保存版本
          </button>
        </div>
      </main>
    );
  return (
    <div
      className={
        "shell " + (rich ? (p.game ? "game-mode" : "ink-mode") : "simple")
      }
      data-skin={p.game?.style || "ink"}
      data-rail={rail}
      data-motion={motion}
      data-practice={practice ? "" : undefined}
    >
      <aside className="rail">
        <div className="logo">
          <svg width="39" height="39" viewBox="0 0 40 40" aria-hidden="true">
            <g transform="skewX(-12) translate(5,0)">
              <rect
                x="1"
                width="32"
                y="4"
                height="32"
                rx="9"
                fill="var(--solid)"
              />
              <path
                d="M7 21L24 9h5L12 21h15L10 32H6l15-11Z"
                fill="var(--on-solid)"
                stroke="var(--on-solid)"
                strokeWidth="2"
              />
              <circle cx="34" cy="5" r="4" fill="var(--rival)" />
            </g>
          </svg>
          <span>回场</span>
          <span className="brandEn">MatchReel</span>
        </div>
        <GameButton p={p} show={() => setGameOpen(true)} />
        <nav ref={navigation} aria-label="工作区">
          {(Object.keys(pages) as Page[]).map((pg) => {
            const Icon = icons[pg];
            return (
              <button
                key={pg}
                data-guide={"nav-" + pg}
                aria-label={pages[pg]}
                title={rail === "compact" ? pages[pg] : undefined}
                onFocus={(e) => {
                  const b = e.currentTarget;
                  b.style.setProperty(
                    "--hint-y",
                    b.getBoundingClientRect().top + "px",
                  );
                }}
                aria-current={page === pg ? "page" : undefined}
                onClick={() => go(pg)}
              >
                <Icon size={19} />
                <span>{pages[pg]}</span>
              </button>
            );
          })}
        </nav>
        <div className="railBottom">
          <div className="local" aria-live="polite" title={saveState}>
            <ShieldCheck size={16} />
            <span>{practice ? "临时练习" : saveState}</span>
          </div>
          <button
            className="profile"
            title={p.name}
            aria-label={"切换档案 " + p.name}
            onClick={() => swOpen(true)}
          >
            <i>{p.name[0]}</i>
            <span>
              {p.name}
              <small>{sorted.length} 条记录</small>
            </span>
            <ChevronDown size={16} />
          </button>
          <div className="railControls">
            {rail !== "floating" && (
              <button
                className="railPrimary"
                aria-label={rail === "compact" ? "展开侧栏" : "收起侧栏"}
                title={rail === "compact" ? "展开侧栏" : "收起侧栏"}
                aria-expanded={rail !== "compact"}
                onClick={() =>
                  changeRail(rail === "compact" ? "pinned" : "compact")
                }
              >
                {rail === "compact" ? (
                  <PanelLeftOpen size={17} />
                ) : (
                  <PanelLeftClose size={17} />
                )}
              </button>
            )}
            {rail !== "compact" && (
              <button
                className={rail === "floating" ? "railPrimary" : "railAux"}
                aria-label={rail === "floating" ? "固定侧栏" : "取消固定"}
                title={rail === "floating" ? "固定侧栏" : "取消固定"}
                aria-pressed={rail === "pinned"}
                onClick={() =>
                  changeRail(rail === "floating" ? "pinned" : "floating")
                }
              >
                {rail === "floating" ? <Pin size={16} /> : <PinOff size={16} />}
              </button>
            )}
          </div>
        </div>
      </aside>
      <main className="desk">
        <header className="row toolbar" data-page={page}>
          <h1 tabIndex={-1}>{pages[page]}</h1>
          {!practice && <PageHelp page={page} generic={!!p.game} />}
          {p.demo && (
            <button
              className="demo"
              title="正在浏览独立的演示档案，点击切换至个人档案"
              onClick={personal}
            >
              <FlaskConical size={14} />
              退出演示
            </button>
          )}
          <div className="spacer" />
          <button
            type="button"
            className="btn colorToggle"
            aria-label={switchLabel}
            title={switchLabel}
            onClick={() => color.change(color.light ? "dark" : "light")}
          >
            {color.light ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          <button
            title="全局搜索"
            aria-label="搜索对局和素材"
            className="btn search"
            aria-keyshortcuts="Control+k Meta+k"
            onClick={() => searchOpen(true)}
          >
            <Search size={16} />
            <span>搜索对局、素材</span>
            <kbd aria-hidden="true">Ctrl K</kbd>
          </button>
          <button
            data-guide="manual"
            className={p.game ? "btn primary" : "btn"}
            onClick={() => edit()}
          >
            <FilePlus2 size={16} />
            手记一局
          </button>
          {!p.game && (
            <button
              className="btn primary"
              data-guide="import"
              onClick={doImport}
            >
              <Upload size={16} />
              导入
            </button>
          )}
          <button className="compactSwitch" onClick={() => swOpen(true)}>
            档案
          </button>
        </header>

        {page === "home" &&
          (p.demo ||
            (!p.battles.length && !p.coops?.length && !p.media.length)) &&
          onboarding.welcome}
        {p.demo && page !== "home" && page !== "media" && (
          <div className="demoNote">
            <FlaskConical size={15} />
            演示档案中的记录仅供体验。保存个人记录前，请先退出演示。
          </div>
        )}
        {online &&
          !practice &&
          !p.demo &&
          !p.game &&
          (autoSync.unmatched > 0 || autoSync.coopUnmatched > 0) &&
          !autoSync.dismissed && (
            <div className="syncNotice" role="status">
              <CloudDownload size={15} />
              <span>
                stat.ink 检测到{" "}
                {[
                  autoSync.unmatched ? autoSync.unmatched + " 局新记录" : "",
                  autoSync.coopUnmatched
                    ? autoSync.coopUnmatched + " 班新打工"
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
                去同步
              </button>
              <button
                type="button"
                aria-label="忽略新局提醒"
                onClick={autoSync.dismiss}
              >
                <X size={15} />
              </button>
            </div>
          )}
        {!p.game && page === "battles" && !drilled && (
          <div className="recordTabs" role="group" aria-label="记录模式">
            <button
              type="button"
              aria-pressed={recordKind === "vs"}
              onClick={() => setRecordKind("vs")}
            >
              对战
            </button>
            <button
              type="button"
              aria-pressed={recordKind === "coop"}
              data-guide="coop"
              onClick={() => setRecordKind("coop")}
            >
              打工{p.coops?.length ? " " + p.coops.length : ""}
            </button>
          </div>
        )}
        {isData &&
          !(
            !p.game &&
            page === "battles" &&
            !drilled &&
            recordKind === "coop"
          ) &&
          (drilled ? (
            <div className="row wrap scopeBar drillBar">
              <button
                className="btn"
                onClick={() => {
                  setPage(drilled.page);
                  drilling(undefined);
                  requestAnimationFrame(() =>
                    window.scrollTo(0, drilled.scroll),
                  );
                }}
              >
                <ArrowLeft size={16} />
                返回{pages[drilled.page]}
              </button>
              <b>
                {drilled.label} · {rows.length} 局
              </b>
              <button
                className="textBtn"
                onClick={() => setQ({ kind: "archive" })}
              >
                全部记录
              </button>
            </div>
          ) : (
            <div className="scopeBar">
              <div className="row wrap scopeTools">
                <label className="scopeSelect">
                  <CalendarDays size={16} />
                  <select
                    aria-label="时间范围"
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
                    <option value="latest">最近活跃日</option>
                    <option value="today">今天</option>
                    <option value="session">最近一组</option>
                    <option value="n20">最近 20 局</option>
                    <option value="n50">最近 50 局</option>
                    <option value="all">全部日期</option>
                  </select>
                </label>
                <label className="scopeSelect">
                  <ListFilter size={16} />
                  <select
                    aria-label="样本范围"
                    value={scope.kind || "standard"}
                    onChange={(e) =>
                      setQ({ ...scope, kind: e.target.value as Scope["kind"] })
                    }
                  >
                    <option value="standard">标准队列</option>
                    <option value="valid">全部双队</option>
                    {page === "battles" && (
                      <option value="archive">全部记录</option>
                    )}
                  </select>
                </label>
                <button
                  aria-expanded={filter}
                  className={"btn " + (changed || filter ? "active" : "")}
                  onClick={() => filters(!filter)}
                >
                  <SlidersHorizontal size={15} />
                  筛选{changed ? " " + changed : ""}
                </button>
                {views.length > 0 && (
                  <select
                    aria-label="我的视图"
                    value=""
                    onChange={(e) => {
                      if (e.target.value !== "") {
                        const q = views[Number(e.target.value)].q;
                        if (q.kind === "archive") setPage("battles");
                        setQ(q);
                      }
                    }}
                  >
                    <option value="">我的视图</option>
                    {views.map((v, i) => (
                      <option key={i} value={i}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                )}
                <button title="保存视图" onClick={saveView}>
                  <BookmarkPlus size={17} />
                </button>
                {undo && (
                  <button
                    title="撤销筛选"
                    onClick={() => {
                      if (undo.kind === "archive") setPage("battles");
                      scopeSet(undo);
                      setUndo(undefined);
                    }}
                  >
                    <Undo2 size={16} />
                  </button>
                )}
                <div className="spacer" />
                <div className="scopeReadout">
                  {scope.period === "latest" && rows[0]?.time ? (
                    <time>{day(rows[0].time)}</time>
                  ) : null}
                  <span title="当前范围 / 档案总局数">
                    <b>{rows.length}</b> / {sorted.length} 局
                  </span>
                  <button
                    className="textBtn"
                    onClick={() =>
                      setQ({
                        kind: page === "battles" ? "archive" : "standard",
                      })
                    }
                  >
                    <RotateCcw size={14} /> 重置
                  </button>
                </div>
              </div>
              {!!changed && (
                <div className="row wrap">
                  {Object.entries(f).flatMap(([k, values]) =>
                    values.map((v) => (
                      <button
                        key={k + v}
                        className="chip"
                        onClick={() =>
                          setQ({
                            ...scope,
                            fields: {
                              ...f,
                              [k]: values.filter((x) => x !== v),
                            },
                          })
                        }
                      >
                        {display(k, v)} ×
                      </button>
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
                      收藏 ×
                    </button>
                  )}
                  {(scope.from || scope.to) && (
                    <span>
                      {scope.from} 至 {scope.to}
                    </span>
                  )}
                </div>
              )}
              {filter && (
                <div className="panel filters">
                  <div className="row wrap">
                    <input
                      placeholder="筛选标题、日期、武器、笔记"
                      value={scope.query || ""}
                      onChange={(e) =>
                        setQ({ ...scope, query: e.target.value })
                      }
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
                    至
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
                      仅收藏
                    </label>
                  </div>
                  {Object.entries(fields).map(([k, label]) => {
                    const options = [
                      ...new Set(
                        sorted.flatMap((b) =>
                          k === "tags" ? b.tags || [] : [value(b, k, sessions)],
                        ),
                      ),
                    ];
                    const chosen = f[k] || [];
                    return options.length ? (
                      <div key={k} className="row filterRow">
                        <b>{label}</b>
                        <div>
                          {options.map((v) => (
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
                  <button
                    className="btn primary"
                    onClick={() => filters(false)}
                  >
                    查看 {rows.length} 局
                  </button>
                </div>
              )}
            </div>
          ))}
        <div
          key={`${p.id}:${page}:${recordKind}:${settingsTab}:${visit}`}
          className="pageStage"
        >
          {p.game && page !== "media" && page !== "settings" && (
            <Generic key={drilled ? "drill" : "full"} {...a} page={page} />
          )}
          {isData && !rows.length && page !== "battles" && (
            <section className="panel empty inkStart">
              <Database size={44} />
              <h2>
                {sorted.length
                  ? "当前范围没有匹配的有效对局"
                  : "建立自己的战绩库"}
              </h2>
              <p>
                {sorted.length
                  ? "检查队列、时间范围或未纳入统计的原因。"
                  : "导入 stat.ink 个人列表 JSON，或从一条手记开始。"}
              </p>
              <div className="row wrap">
                <button className="btn primary" onClick={doImport}>
                  导入战绩
                </button>
                <button className="btn" onClick={() => go("battles")}>
                  查看全部记录
                </button>
                <button className="btn" onClick={() => openMedia()}>
                  打开录像
                </button>
              </div>
            </section>
          )}
          {!p.game && page === "home" && !!rows.length && (
            <Home
              a={a}
              stageView={stageView}
              changeStage={setStageView}
              masked={f.result?.length === 1}
              openCoop={() => {
                go("battles");
                setRecordKind("coop");
              }}
            />
          )}
          {!p.game &&
            page === "battles" &&
            (!drilled && recordKind === "coop" ? (
              <CoopView
                a={a}
                openImport={doImport}
                initialShiftId={coopTarget}
                onClearInitial={() => setCoopTarget(undefined)}
              />
            ) : (
              <Battles
                a={a}
                rows={rows}
                sessions={sessions}
                compare={(x, y) => {
                  go("analysis");
                  setQ({ kind: "valid", period: "all" });
                  setUndo(undefined);
                  comparing({ a: x, b: y, token: Date.now() });
                }}
              />
            ))}
          {!p.game && page === "analysis" && !!rows.length && (
            <Analysis {...a} compare={compare} />
          )}
          {page === "media" && (
            <MediaLibrary {...a} target={target} openCoopShift={openCoopShift} />
          )}
          {!p.game && page === "notes" && (() => {
            const battleNotes = sorted.filter(
              (b) => b.favorite || b.notes || b.tags?.length,
            );
            const coopNotes = [...(p.coops ?? [])]
              .filter((c) => c.favorite || c.notes || c.tags?.length)
              .sort(
                (x, y) =>
                  (y.time || 0) - (x.time || 0) || x.id.localeCompare(y.id),
              );
            const bookmarks = p.media.flatMap((m) =>
              m.marks.map((k) => ({ m, k })),
            );
            return (
              <div className="stack">
                <section className="panel notePaper">
                  <div className="lockerHead">
                    <h2>笔记与收藏</h2>
                    <p className="muted">
                      从对局详情写下观察，或在媒体中记录带时间的书签。
                    </p>
                    <button className="btn" onClick={() => go("battles")}>
                      选择对局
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
                                modeName(b.mode) + " · " + stageLabel(b)}
                            </strong>
                            {b.favorite && (
                              <Star
                                size={14}
                                className="noteFav"
                                fill="currentColor"
                                aria-label="已收藏"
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
                      还没有对战笔记或收藏，可从对局详情添加。
                    </p>
                  )}
                </section>
                {coopNotes.length > 0 && (
                  <section className="panel coopNotesPanel">
                    <div className="row between wrap">
                      <h2>打工笔记与收藏</h2>
                      <button
                        className="btn"
                        onClick={() => {
                          go("battles");
                          setRecordKind("coop");
                        }}
                      >
                        查看打工记录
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
                                "coopStatus " + (c.cleared == null ? "" : c.cleared ? "clear" : "fail")
                              }
                            >
                              {c.cleared == null ? "结果未知" : c.cleared
                                ? "通关"
                                : c.clearedWaves != null
                                  ? "W" + (c.clearedWaves + 1) + " 失败"
                                  : "失败"}
                            </span>
                            <strong className="noteTitle">{c.stage}</strong>
                            <span className={"coopRuleTag " + c.rule}>
                              {coopRuleName(c.rule)}
                            </span>
                            {c.goldenEggs != null && (
                              <span className="noteMeta">
                                金鲑鱼卵 {c.goldenEggs}
                              </span>
                            )}
                            {c.favorite && (
                              <Star
                                size={14}
                                className="noteFav"
                                fill="currentColor"
                                aria-label="已收藏"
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
                    <h2>片段书签</h2>
                    <button className="btn" onClick={() => go("media")}>
                      打开媒体库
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
                              {k.title || "未命名书签"}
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
                      还没有片段书签，可在媒体库播放或查看回放码时添加。
                    </p>
                  )}
                </section>
              </div>
            );
          })()}
          {page === "settings" && (
            <>
              <div className="recordTabs" role="group" aria-label="设置分类">
                <button
                  type="button"
                  aria-pressed={settingsTab === "profile"}
                  onClick={() => setSettingsTab("profile")}
                >
                  档案资料
                </button>
                <button
                  type="button"
                  aria-pressed={settingsTab === "app"}
                  data-guide="preferences"
                  onClick={() => setSettingsTab("app")}
                >
                  软件设置
                </button>
              </div>
              {settingsTab === "app" ? (
                <AppSettings
                  db={db}
                  guides={onboarding.settings}
                  colorMode={color.mode}
                  onChangeColorMode={color.change}
                  rail={rail}
                  onChangeRail={changeRail}
                  motion={motion}
                  onChangeMotion={changeMotion}
                  onResetUiPrefs={resetUiPrefs}
                  online={online}
                  autoSyncActive={!p.demo && !p.game}
                  autoSyncPrefs={autoSyncPrefs}
                  onAutoSyncPrefsChange={updateAutoSyncPrefs}
                  autoSync={autoSync}
                  onCheckAutoSync={autoSync.checkNow}
                  notify={notify}
                  themeSwitch={<ThemeSwitch rich={rich} toggle={toggle} />}
                  artCredits={<ArtCredits />}
                />
              ) : (
                <div className="settingsPage">
                  <section className="settingsGroup">
                    <h2 className="settingsGroupTitle">
                      {p.game?.name || builtin} · {p.name}
                    </h2>
                    <div className="settingsCard">
                      <div className="settingRow">
                        <div className="settingInfo">
                          <b>当前档案</b>
                          <small>
                            切换档案、修改名称，或检查导入批次与待核对对局
                          </small>
                        </div>
                        <div className="settingControl">
                          <div className="settingActions">
                            <button
                              className="btn settingBtn"
                              onClick={() => swOpen(true)}
                            >
                              管理档案
                            </button>
                            <button
                              className="btn settingBtn"
                              onClick={() => {
                                const name = prompt(
                                  "修改档案名称",
                                  p.name,
                                )?.trim();
                                if (name)
                                  update((d) => {
                                    d.name = name;
                                  });
                              }}
                            >
                              重命名
                            </button>
                            {!p.game && (
                              <>
                                <button
                                  className="btn settingBtn"
                                  onClick={() => open({ mode: "history" })}
                                >
                                  批次与修订
                                </button>
                                <button
                                  className="btn settingBtn"
                                  onClick={() =>
                                    drill(
                                      sorted.filter((b) => !eligible(b)),
                                      "未纳入常规统计",
                                    )
                                  }
                                >
                                  待核对{" "}
                                  {sorted.filter((b) => !eligible(b)).length} 局
                                </button>
                                {p.demo && (
                                  <button
                                    className="btn settingBtn"
                                    onClick={() => {
                                      if (
                                        !confirm(
                                          "恢复最新的完整演示数据？当前演示档案中的手动修改将被清空。",
                                        )
                                      )
                                        return;
                                      mutate((d) => {
                                        const i = d.profiles.findIndex(
                                          (x) => x.id === p.id,
                                        );
                                        if (i >= 0)
                                          d.profiles[i] = buildFreshDemo(p, [
                                            "demoFilms",
                                          ]);
                                      });
                                      setStageView(initialStages);
                                      drilling(undefined);
                                      scopeSet(def);
                                      setUndo(undefined);
                                      comparing(undefined);
                                      notify("演示数据已更新");
                                    }}
                                  >
                                    <RotateCcw size={14} />
                                    重置演示数据
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="settingsGroup">
                    <h2 className="settingsGroupTitle">备份与本机媒体</h2>
                    <div className="settingsCard">
                      <div className="settingRow">
                        <div className="settingInfo">
                          <b>项目备份与恢复</b>
                          <small>
                            仅保存在当前浏览器的本地存储中。备份含私密笔记、回放码、成员信息和自建游戏封面缩略图，不包含原始媒体；恢复后会创建独立档案，需重新连接本地文件。对外分享请选择对局页的脱敏明细。
                          </small>
                        </div>
                        <div className="settingControl">
                          <div className="settingActions">
                            <button
                              ref={backupButton}
                              data-guide="backup"
                              className="btn primary settingBtn"
                              onClick={() =>
                                download(
                                  "MatchReel-" + day(Date.now()) + ".json",
                                  backup(p),
                                )
                              }
                            >
                              备份当前档案
                            </button>
                            <label
                              className="btn settingBtn"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  e.currentTarget
                                    .querySelector("input")
                                    ?.click();
                                }
                              }}
                            >
                              从备份恢复
                              <input
                                hidden
                                type="file"
                                accept=".json"
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  if (!file) return;
                                  try {
                                    const next = restore(await file.text());
                                    const target =
                                      gamesIn(db).find(
                                        (g) => g.id === next.game?.id,
                                      )?.name ||
                                      next.game?.name ||
                                      builtin;
                                    if (
                                      confirm(
                                        "确认恢复至「" +
                                          target +
                                          "」的新档案？共 " +
                                          next.battles.length +
                                          " 条对局、" +
                                          next.media.length +
                                          " 项素材",
                                      )
                                    )
                                      switchTo(next, true);
                                  } catch {
                                    notify("备份文件无效，未写入数据");
                                  }
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      </div>
                      <div className="settingRow">
                        <div className="settingInfo">
                          <b>本机媒体引用</b>
                          <small>
                            清除当前档案中缓存的本机文件引用和访问句柄。录像、图片、关联和书签仍然保留，下次使用时需要重新选择文件。
                          </small>
                        </div>
                        <div className="settingControl">
                          <button
                            className="btn settingBtn"
                            disabled={!p.media.some((m) => m.kind !== "code")}
                            onClick={async () => {
                              const assets = p.media.filter(
                                (m) => m.kind !== "code",
                              );
                              if (
                                !confirm(
                                  "清除 " +
                                    assets.length +
                                    " 个本机媒体引用缓存？将需要手动重连。",
                                )
                              )
                                return;
                              const results = await Promise.allSettled(
                                assets.map((m) => forgetMedia(p.id, m.id)),
                              );
                              notify(
                                results.some((x) => x.status === "rejected")
                                  ? "部分引用未清除，请重试"
                                  : "已清除媒体引用缓存",
                              );
                            }}
                          >
                            清除媒体引用缓存
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="settingsGroup">
                    <h2 className="settingsGroupTitle">显示偏好</h2>
                    <div className="settingsCard">
                      <div className="settingRow">
                        <div className="settingInfo">
                          <b>外观风格</b>
                          <small>在专属插画配色与简洁界面间切换</small>
                        </div>
                        <div className="settingControl">
                          <div className="settingThemeSlot">
                            <ThemeSwitch rich={rich} toggle={toggle} />
                          </div>
                        </div>
                      </div>
                      <div className="settingRow">
                        <div className="settingInfo">
                          <b>启动页</b>
                          <small>打开本档案时默认进入的工作区</small>
                        </div>
                        <div className="settingControl">
                          <label className="settingSelectLabel">
                            <select
                              aria-label="启动页"
                              value={String(p.prefs.start || "home")}
                              onChange={(e) =>
                                update((d) => {
                                  d.prefs.start = e.target.value;
                                  if (
                                    e.target.value !== "battles" &&
                                    (d.prefs.scope as Scope)?.kind === "archive"
                                  )
                                    delete d.prefs.scope;
                                })
                              }
                            >
                              {Object.entries(pages).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </div>
                      {!p.game && (
                        <div className="settingRow">
                          <div className="settingInfo">
                            <b>自动分组间隔</b>
                            <small>两局间隔超过该时长时自动划分为新场次</small>
                          </div>
                          <div className="settingControl">
                            <label className="settingSelectLabel">
                              <select
                                aria-label="自动分组间隔"
                                value={Number(p.prefs.gap || 30)}
                                onChange={(e) =>
                                  update((d) => {
                                    d.prefs.gap = Number(e.target.value);
                                  })
                                }
                              >
                                {[10, 20, 30, 45, 60, 90].map((n) => (
                                  <option key={n} value={n}>
                                    {n} 分钟
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        </div>
                      )}
                      {!p.game && (
                        <div className="settingRow stackRow">
                          <div className="settingInfo">
                            <b>总览显示</b>
                            <small>选择在总览页展示的数据模块</small>
                          </div>
                          <div className="settingChecks">
                            {Object.entries({
                              weapons: "常用武器",
                              chart: "逐局表现",
                              coverage: "录像覆盖",
                              maps: "对战地图",
                            }).map(([k, v]) => {
                              const hidden = (p.prefs.hidden as string[]) || [];
                              return (
                                <label key={k}>
                                  <input
                                    type="checkbox"
                                    checked={!hidden.includes(k)}
                                    onChange={() =>
                                      update((d) => {
                                        d.prefs.hidden = hidden.includes(k)
                                          ? hidden.filter((x) => x !== k)
                                          : [...hidden, k];
                                      })
                                    }
                                  />
                                  {v}
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {!p.game && (
                        <div className="settingRow stackRow">
                          <div className="settingInfo">
                            <b>我的视图</b>
                            <small>
                              {views.length
                                ? "可将常用动态筛选设为默认视图"
                                : "在范围栏点保存图标，新建动态筛选视图。"}
                            </small>
                          </div>
                          {views.length > 0 && (
                            <div className="settingList">
                              {views.map((v, i) => (
                                <div key={i} className="settingListItem">
                                  <b>{v.name}</b>
                                  <div className="settingActions">
                                    <button
                                      className="btn settingBtn"
                                      onClick={() =>
                                        update((d) => {
                                          d.prefs.views = [
                                            v,
                                            ...views.filter((x) => x !== v),
                                          ];
                                          d.prefs.scope = v.q;
                                          d.prefs.start =
                                            v.q.kind === "archive"
                                              ? "battles"
                                              : "home";
                                        })
                                      }
                                    >
                                      设为默认
                                    </button>
                                    <button
                                      className="btn settingBtn"
                                      onClick={() =>
                                        update((d) => {
                                          d.prefs.views = views.filter(
                                            (x) => x !== v,
                                          );
                                          if (
                                            JSON.stringify(v.q) ===
                                            JSON.stringify(d.prefs.scope)
                                          )
                                            delete d.prefs.scope;
                                        })
                                      }
                                    >
                                      删除
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </section>

                  <section className="settingsGroup">
                    <div className="settingsCard settingsAboutCard">
                      <ArtCredits />
                    </div>
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      {onboarding.coach}
      {gameOpen && (
        <GamePicker
          p={p}
          db={db}
          close={dismiss}
          choose={switchTo}
          rich={rich}
          toggle={toggle}
          change={(g) => {
            mutate((d) => renameGame(d, g.id, g.name, g.style, g.cover));
            dismiss();
          }}
          remove={(g, list) => {
            if (
              gameId(p) === g.id ||
              !confirm(
                "永久删除「" +
                  list[0].game!.name +
                  "」及其 " +
                  list.length +
                  " 个档案、" +
                  list.reduce((n, x) => n + x.battles.length, 0) +
                  " 场对局、" +
                  list.reduce((n, x) => n + x.media.length, 0) +
                  " 项素材关联及全部笔记？原始文件保留。",
              )
            )
              return;
            mutate(
              (d) => {
                d.profiles = d.profiles.filter((x) => gameId(x) !== g.id);
                if (d.lastProfiles) delete d.lastProfiles[g.id];
              },
              () => {
                list.forEach((x) =>
                  x.media.forEach(
                    (m) =>
                      void forgetMedia(x.id, m.id).catch(() =>
                        notify("文件授权缓存未清理"),
                      ),
                  ),
                );
              },
            );
            dismiss();
          }}
        />
      )}
      {p.game && (focused || tool?.mode === "edit") && (
        <GenericEditor
          key={focused?.id || tool?.battle?.id || "new"}
          {...a}
          battle={focused || tool?.battle}
          close={dismiss}
        />
      )}
      {!p.game && focused && (
        <Detail
          a={a}
          key={focused.id + ":" + visit}
          b={focused}
          close={() => focusSet(undefined)}
          step={(n) => {
            const index = rows.indexOf(focused);
            if (index >= 0 && rows[index + n]) detail(rows[index + n].id);
            else notify("已到范围边界");
          }}
          facet={(k, v) =>
            drill(
              (rows.includes(focused) ? rows : sorted).filter((b) =>
                k === "stage"
                  ? stageLabel(b) === stageLabel(focused)
                  : value(b, k, sessions) === v,
              ),
              k === "stage" ? stageLabel(focused) : display(k, v),
            )
          }
        />
      )}
      {!p.game && tool && (
        <DataTools
          key={"tools-" + visit}
          {...a}
          {...tool}
          close={() => open(undefined)}
          openBatch={openBatch}
          autoSyncPrefs={autoSyncPrefs}
          onAutoSyncPrefsChange={updateAutoSyncPrefs}
          onCheckAutoSync={autoSync.checkNow}
          onImported={(batch, count, note) => {
            const vault = current.current;
            if (vault.current === p.id)
              notify(
                note
                  ? "已导入 " + count + " 条，" + note
                  : "已导入 " + count + " 条",
                batch,
              );
          }}
          onCoopImported={(_batch, count) => {
            const vault = current.current;
            if (vault.current === p.id) notifyCoop(count);
          }}
        />
      )}
      {find && (
        <Modal title="搜索当前档案" close={() => searchOpen(false)}>
          <div
            className="finder"
            onKeyDown={(e) => {
              if (
                e.nativeEvent.isComposing ||
                !["ArrowDown", "ArrowUp"].includes(e.key)
              )
                return;
              const items = Array.from(
                e.currentTarget.querySelectorAll<HTMLElement>(
                  "input, button:not(:disabled)",
                ),
              );
              const i = items.indexOf(document.activeElement as HTMLElement);
              if (i < 0) return;
              e.preventDefault();
              items[
                Math.min(
                  items.length - 1,
                  Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)),
                )
              ].focus();
            }}
          >
            <label className="findBox">
              <Search size={18} />
              <input
                autoFocus
                data-search-input
                type="text"
                aria-label="搜索当前档案"
                value={search}
                placeholder={
                  p.game
                    ? "日期、角色、场地、笔记或回放码"
                    : "日期、武器、地图、笔记或回放码"
                }
                onChange={(e) => searching(e.target.value)}
              />
            </label>
            <div className="findHits">
              <h3>素材与书签 · {mediaHits.length + markHits.length}</h3>
              {mediaHits.slice(0, 20).map((m) => (
                <button
                  key={m.id}
                  className="item"
                  onClick={() => openMedia(m.id)}
                >
                  <Film size={16} />
                  {m.name}
                </button>
              ))}
              {markHits.slice(0, 20).map(({ m, k }) => (
                <button
                  key={k.id}
                  className="item"
                  onClick={() => openMedia(m.id, k.time)}
                >
                  <Bookmark size={16} />
                  {m.name}　{duration(k.time)}　{k.title}
                </button>
              ))}
              <button
                className="textBtn findAll"
                disabled={!searched.length}
                onClick={() => drill(searched, "搜索结果")}
              >
                全部 {searched.length} 场对局 <ArrowRight size={15} />
              </button>
              {searched.slice(0, 40).map((b) => (
                <button
                  key={b.id}
                  className="item findMatch"
                  onClick={() => detail(b.id)}
                >
                  {!p.game && <StagePhoto b={b} className="findStage" />}
                  <span>
                    <b>
                      {b.title ||
                        (p.game
                          ? b.stage || b.mode || "未命名对局"
                          : stageLabel(b))}
                    </b>
                    <small>
                      {[
                        day(b.time),
                        clock(b.time),
                        b.title ? b.stage : "",
                        b.weapon,
                      ]
                        .filter(Boolean)
                        .join("　")}
                    </small>
                  </span>
                  <Result b={b} />
                </button>
              ))}
              {shiftHits.length > 0 && <h3>打工 · {shiftHits.length}</h3>}
              {shiftHits.slice(0, 40).map((c) => (
                <button
                  key={c.id}
                  className="item"
                  onClick={() => openCoopShift(c.id)}
                >
                  {day(c.time)}　{clock(c.time)}　{c.stage}　{c.king}
                </button>
              ))}
              {!searched.length &&
                !shiftHits.length &&
                !mediaHits.length &&
                !markHits.length && (
                  <p className="findEmpty">
                    <CircleHelp size={24} />
                    {term
                      ? "当前档案中没有匹配项，换个关键词试试。"
                      : "这个档案还没有记录。"}
                  </p>
                )}
            </div>
            <small className="findHint">
              <kbd>↑</kbd>
              <kbd>↓</kbd> 选择 <kbd>Enter</kbd> 打开 <kbd>Esc</kbd> 关闭
            </small>
          </div>
        </Modal>
      )}
      {sw && (
        <Modal title="本地档案" close={() => swOpen(false)}>
          <h3>{p.game?.name || builtin}</h3>
          {profilesFor(db, gameId(p)).map((x) => (
            <div key={x.id} className="row between">
              <button
                className="btn"
                data-guide={p.id === x.id ? "active-profile" : undefined}
                onClick={() =>
                  practice && p.id === x.id ? swOpen(false) : switchTo(x)
                }
              >
                {x.name} · {x.battles.length} 场 {x.id === p.id ? "✓" : ""}
              </button>
              {x.id !== p.id && !x.demo && (
                <button
                  className="danger"
                  onClick={() => {
                    if (
                      confirm(
                        "永久删除档案 " +
                          x.name +
                          " 的 " +
                          x.battles.length +
                          " 局、" +
                          x.media.length +
                          " 条素材关联及全部修订？原片不会删除。",
                      )
                    ) {
                      mutate(
                        (d) => {
                          d.profiles = d.profiles.filter((i) => i.id !== x.id);
                        },
                        () =>
                          x.media.forEach(
                            (m) =>
                              void forgetMedia(x.id, m.id).catch(() =>
                                notify("文件授权缓存未清理"),
                              ),
                          ),
                      );
                    }
                  }}
                >
                  删除
                </button>
              )}
            </div>
          ))}
          <button
            className="btn primary"
            onClick={() => {
              const n = prompt("新档案名称")?.trim();
              if (n)
                switchTo(
                  p.game ? { ...blank(n), game: p.game } : blank(n),
                  true,
                );
            }}
          >
            创建档案
          </button>
        </Modal>
      )}
      {toast &&
        (savedBatch ? (
          p.batches.some(
            (b) => b.id === savedBatch && !b.message?.startsWith("已撤销"),
          ) && (
            <div className="toast import-toast">
              <span role="status">{toast}</span>
              <button onClick={() => openBatch(savedBatch)}>
                查看本批对局 <ArrowRight size={15} />
              </button>
              <button aria-label="关闭导入提示" onClick={() => show("")}>
                <X size={16} />
              </button>
            </div>
          )
        ) : savedCoop ? (
          <div className="toast import-toast">
            <span role="status">{toast}</span>
            <button
              onClick={() => {
                show("");
                setSavedCoop(false);
                go("battles");
                setRecordKind("coop");
              }}
            >
              查看打工记录 <ArrowRight size={15} />
            </button>
            <button
              aria-label="关闭导入提示"
              onClick={() => {
                show("");
                setSavedCoop(false);
              }}
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <button className="toast" role="status" onClick={() => show("")}>
            {toast}
          </button>
        ))}
    </div>
  );
}
get<Vault>(storeKey)
  .then((v) => root.render(<App initial={v ? upgradeVault(v) : newVault()} />))
  .catch(() =>
    root.render(
      <p>
        无法读取本地存储。请在允许本地存储的 Edge 或 Chrome 普通窗口中打开。
      </p>,
    ),
  );

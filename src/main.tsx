import { FilterChip } from "./BattleFilter";
import { medalOptions } from "./medals";
import { localizeImportedProfile } from "./splatTerms";
import { ReviewList } from "./ReviewList";
import { AiLauncher, type LaunchReview } from "./ai/context";
import { initialStages, stageLabel, StagePhoto } from "./StageGallery";
import { isEventBattle, matchesBattleRule } from "./battleRules";
import { ArtCredits } from "./InkArt";
import {
  lazy,
  Suspense,
  useState,
  useMemo,
  useRef,
  useCallback,
  useEffect,
  useLayoutEffect,
} from "react";
import type { RuntimeHost } from "./runtime/session";
import type { Actions, Profile, Page, Battle } from "./model";
import { workspacePages, type WorkspacePage } from "./pages";
import { Rotations } from "./rotations/Rotations";
import type { Scope } from "./core";
import {
  appendField,
  filterRows,
  sortRows,
  sessionIndex,
  pages,
  blank,
  backup,
  download,
  eligible,
  value,
  searchText,
  example,
} from "./core";
import {
  day,
  clock,
  modeName,
  lobbyName,
  duration,
  filterOptions,
} from "./labels";
import { coopRuleName } from "./coopImport";
import { Home, Modal, Result } from "./Home";
import { Battles, Detail } from "./Battles";
import { CoopView, shiftSearchText } from "./CoopView";
import { Analysis } from "./Analysis";
import { DataTools, type ImportSite } from "./DataTools";
import { isLoopback, webSyncAvailable } from "./communityHost";
import { forgetProfileCredentials } from "./webCredentials";
import {
  loadAutoSyncPrefs,
  saveAutoSyncPrefs,
  useAutoSync,
  type AutoSyncPrefs,
} from "./autoSync";
import { MediaLibrary } from "./MediaLibrary";
import { HighlightNotes } from "./HighlightLibrary";
import { matchesHighlight, savedClips, suggestions } from "./highlights";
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
  LockKeyhole,
  Trash2,
  CalendarDays,
  ListFilter,
  RotateCcw,
  ArrowRight,
  Bookmark,
  Clapperboard,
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
import { ProfileSettings } from "./ProfileSettings";
import { builtInView, defaultView, type Saved } from "./savedViews";
import { GameSettings, SettingsNav, type SettingsTab } from "./GameSettings";
import { installed, PluginSettings } from "./plugins/PluginSettings";
import { PluginPage, pluginIcons, PluginShortcuts } from "./plugins/PluginPage";
import { tabRoute, type TabRoute, type PluginTab } from "./plugins/api";
import type { PluginAction } from "./plugins/bridge";
import {
  binding,
  defaults,
  removeProfileDefaults,
  saveState as savePluginState,
  selectPlugin,
  setRecordAccess,
} from "./plugins/settings";
import { AppSettings, upgradeVault, type RailMode } from "./AppSettings";
import { useOnboarding, type Destination } from "./Onboarding";
import { PageHelp } from "./PageHelp";
import {
  practiceAcceptedHighlight,
  practiceSchedule,
  practiceVault,
} from "./guidePractice";
import type { Guide, Lesson } from "./tourSteps";
import { loadMotionPref, saveMotionPref, type MotionPref } from "./motion";
import { useColorMode } from "./colorMode";
import { activate, defaultGameId, gameId, profilesFor, recordCount, renameGame } from "./games";
import "./app.css";
import "./themes.css";
import "./previewTextures.css";
import "./workspace.css";
import "./navigation.css";
import "./settings.css";
import "./motion.css";
import "./appearance.css";
import "./paper.css";
import "./coopTheme.css";
import "./onboarding.css";
import "./rotations/rotations.css";
import "./rotations/shifts.css";

const icons = {
  home: LayoutDashboard,
  battles: Layers3,
  analysis: ChartSpline,
  media: Film,
  notes: BookOpen,
  settings: Settings2,
};

type Workspace = WorkspacePage | TabRoute;
function startPage(profile: Profile): Page {
  const start = profile.prefs.start;
  return typeof start === "string" && Object.hasOwn(pages, start)
    ? (start as Page)
    : "home";
}
const Runtime =
  import.meta.env.RUNTIME_MCP &&
  location.protocol === "http:" &&
  isLoopback(location.host) &&
  window.self === window.top
    ? lazy(() => import("./runtime/Runtime"))
    : null;

function navigationItems(showRotations: boolean, tabs: PluginTab[] = []) {
  const items: {
    page: Workspace;
    guide: string;
    label: string;
    Icon: typeof LayoutDashboard;
    hint?: string;
  }[] = [];
  for (const page of Object.keys(pages) as Page[]) {
    if (page === "settings")
      for (const tab of tabs) {
        items.push({
          page: tabRoute(tab),
          guide: "nav-tab-" + tab.id,
          label: tab.label,
          Icon: pluginIcons[tab.icon],
          hint: tab.hint,
        });
      }
    items.push({
      page,
      guide: "nav-" + page,
      label: pages[page],
      Icon: icons[page],
    });
    if (page === "analysis" && showRotations)
      items.push({
        page: "rotations",
        guide: "nav-rotations",
        label: workspacePages.rotations,
        Icon: CalendarDays,
      });
  }
  return items;
}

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
  lobby: "模式",
  stage: "场地",
  weapon: "武器",
  specialWeapon: "特殊武器",
  version: "版本",
  result: "结果",
  ko: "结束方式",
  medals: "徽章",
  tags: "标签",
  source: "来源",
  status: "状态",
  session: "场次",
};
const def: Scope = { period: "latest", kind: "standard" };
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
  fields: NonNullable<Scope["fields"]>,
  k: string,
  value: string,
  next?: string,
) {
  return {
    ...fields,
    [k]: (fields[k] ?? []).flatMap((x) =>
      x !== value ? [x] : next == null ? [] : [next],
    ),
  };
}
const display = (k: string, v: string) =>
  Object.hasOwn(quickLabels, k)
    ? quickLabels[k] + " " + (v || "未知")
    : k === "mode"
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
  const practiceRef = useRef<Vault | undefined>(undefined);
  const setPracticeState = useCallback((next: Vault | undefined) => {
    practiceRef.current = next;
    setPractice(next);
  }, []);
  const [visit, setVisit] = useState(0);
  const demoSchedule = useMemo(
    () => (practice ? practiceSchedule() : undefined),
    [Boolean(practice), visit],
  );
  const db = practice ?? vault;
  const original = vault.profiles.find((x) => x.id === vault.current)!;
  const p = db.profiles.find((x) => x.id === db.current)!;
  const plugin = installed.find((item) => item.id === binding(vault, original));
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
  function mutate(
    f: (draft: Vault) => void,
    afterSave?: () => void,
    onFailure?: () => void,
  ) {
    if (practiceRef.current) {
      setPracticeState(produce(practiceRef.current, f));
      afterSave?.();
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
        onFailure?.();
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
  const [workspace, setPage] = useState<Workspace>(() => startPage(p));
  const activeTab = plugin?.tabs?.find((tab) => tabRoute(tab) === workspace);
  const showRotations = gameId(p) === defaultGameId;
  const page: WorkspacePage | "plugin" = activeTab
    ? "plugin"
    : showRotations && workspace === "rotations"
      ? workspace
      : Object.hasOwn(pages, workspace)
        ? (workspace as Page)
        : "home";
  const showPlugins = !!p.game && (installed.length > 0 || !!binding(db, p));
  const shortcuts = plugin?.tabs?.filter((tab) => tab.showOnHome);
  const [scope, scopeSet] = useState<Scope>(
    (p.prefs.scope as Scope) ||
      (page === "battles" ? { kind: "archive" } : def),
  );
  const [drilled, drilling] = useState<{
    list: Set<string>;
    filters?: Scope;
    label: string;
    scroll: number;
    page: WorkspacePage;
  }>();
  const [focus, focusSet] = useState<string>(),
    [filter, filters] = useState(false),
    [search, searching] = useState(""),
    [find, searchOpen] = useState(false);
  useLayoutEffect(() => {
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
  const [coopTarget, setCoopTarget] = useState<{
    id?: string;
    stage?: string;
  }>();
  const [runtimeSlot, setRuntimeSlot] = useState<HTMLDivElement | null>(null);
  const launchReview = useRef<LaunchReview>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("profile");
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
      highlight?: string;
      time?: number;
      token: number;
    }>();
  const [stageView, setStageView] = useState(initialStages);
  function manageAi(panel: "mcp" | "ai" = "mcp") {
    go("settings");
    setSettingsTab("app");
    requestAnimationFrame(() =>
      document.getElementById("runtime-" + panel)?.scrollIntoView(),
    );
  }
  useEffect(() => {
    const enter = () => {
      if (location.hash === "#mcp" || location.hash === "#ai") {
        const panel = location.hash === "#mcp" ? "mcp" : "ai";
        history.replaceState(history.state, "", location.href.split("#")[0]);
        if (!practice) manageAi(panel);
        return;
      }
      if (!["#watch", "#demo-media"].includes(location.hash)) return;
      history.replaceState(history.state, "", location.href.split("#")[0]);
      const demo = db.profiles.find((x) => x.demo && !x.game);
      if (demo && demo.id !== p.id) switchTo(demo);
      go("media");
    };
    enter();
    window.addEventListener("hashchange", enter);
    return () => window.removeEventListener("hashchange", enter);
  }, [p.id, db.profiles, practice]);
  const [gameOpen, setGameOpen] = useState<boolean | "edit">(false);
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
      if (!item) return;
      const box = item.getBoundingClientRect();
      const view = nav.getBoundingClientRect();
      if (box.left < view.left) nav.scrollLeft += box.left - view.left;
      else if (box.right > view.right) nav.scrollLeft += box.right - view.right;
      if (box.top < view.top) nav.scrollTop += box.top - view.top;
      else if (box.bottom > view.bottom)
        nav.scrollTop += box.bottom - view.bottom;
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    reveal();
    return () => observer.disconnect();
  }, [workspace, plugin]);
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
    plugin,
    online: online || webSyncAvailable(),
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
    [sorted, scope, sessions, linked, drilled],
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
  const selectedView =
    views.find((v) => v.q === scope) ??
    (p.prefs.scope === scope ? defaultView(views, scope) : undefined);
  const lockedView = selectedView && builtInView(p, selectedView);
  const focused = sorted.find((b) => b.id === focus);
  function dismiss() {
    open(undefined);
    focusSet(undefined);
    searchOpen(false);
    swOpen(false);
    setGameOpen(false);
    filters(false);
  }
  function enterPractice(guide: Guide, step: Lesson, sameCourse: boolean) {
    if (!practice) {
      const y = window.scrollY;
      const trigger = (document.activeElement as HTMLElement | null)?.dataset
        .course;
      returnTo.current = () => {
        setPage(workspace);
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
    let next =
      practiceRef.current && sameCourse && guide !== "splatoon3"
        ? practiceRef.current
        : practiceVault(original, guide);
    const clip = next.profiles[0].media[0];
    let targetHighlight: { id: string; highlight: string } | undefined;
    if (scene === "highlights" && clip) {
      const pending = suggestions(next.profiles[0], clip);
      if (!pending.length) {
        next = produce(next, (draft) => {
          draft.profiles[0].media[0].highlights = [];
        });
      }
      const firstPending = suggestions(
        next.profiles[0],
        next.profiles[0].media[0],
      )[0];
      if (firstPending)
        targetHighlight = { id: clip.id, highlight: firstPending.id };
    }
    if (scene === "reel" && clip) {
      let accepted = clip.highlights?.find((h) => h.state === "accepted");
      if (!accepted) {
        const added = practiceAcceptedHighlight(next.profiles[0]);
        next = produce(next, (draft) => {
          const media = draft.profiles[0].media[0];
          media.highlights = [added, ...(media.highlights ?? [])];
        });
        accepted = added;
      }
      targetHighlight = { id: clip.id, highlight: accepted.id };
    }
    const sample = next.profiles[0];
    if (plugin && next !== practiceRef.current) {
      selectPlugin(next, sample, plugin);
      setRecordAccess(next, sample, plugin, true);
    }
    setPracticeState(next);
    setVisit((n) => n + 1);
    const coop = ["coop", "failed", "shift", "crew"].includes(scene);
    const rotation = ["rotations", "stage-card", "rotations-coop"].includes(
      scene,
    );
    const pg: Workspace = scene.startsWith("tab:")
      ? (scene as TabRoute)
      : rotation
        ? "rotations"
        : scene === "analysis" || scene === "matrix"
          ? "analysis"
          : coop || ["battles", "cards", "drill"].includes(scene)
            ? "battles"
            : scene === "settings" ||
                scene === "preferences" ||
                scene === "plugin-settings" ||
                scene === "game-settings"
              ? "settings"
              : scene === "media" ||
                  scene === "bookmark" ||
                  scene === "highlights" ||
                  scene === "reel"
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
      setCoopTarget({ id: sample.coops?.find((s) => s.cleared === false)?.id });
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
    if (scene === "game-settings") setSettingsTab("game");
    if (scene === "plugin-settings") setSettingsTab("plugin");
    if (scene === "games") setGameOpen(true);
    if (scene === "profiles") swOpen(true);
    if (scene === "search") searchOpen(true);
    if (scene === "editor") open({ mode: "edit" });
    if (scene === "import" || scene === "review")
      open({ mode: "import", initialSite: "file" });
    if (targetHighlight) {
      targeting({ ...targetHighlight, token: Date.now() });
    }
    if (step.id === "return") {
      const media = sample.media[0];
      targeting({ id: media.id, time: media.marks[0].time, token: Date.now() });
    }
  }
  function exitPractice(to?: Destination) {
    destination.current = to;
    dismiss();
    setPracticeState(undefined);
    returnTo.current?.();
    returnTo.current = undefined;
  }
  function setQ(q: Scope) {
    setStageView(initialStages);
    setUndo(scope);
    scopeSet(q);
    drilling(undefined);
  }
  function go(pg: Workspace) {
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
  function openStageRecords(kind: "battle" | "coop", stage: string) {
    go("battles");
    if (kind === "coop") {
      setRecordKind("coop");
      setCoopTarget({ stage });
    } else {
      scopeSet({ kind: "archive", fields: { stage: [stage] } });
    }
  }
  function openCoopShift(id: string) {
    setStageView(initialStages);
    dismiss();
    targeting(undefined);
    drilling(undefined);
    setPage("battles");
    setRecordKind("coop");
    setCoopTarget({ id });
    window.scrollTo(0, 0);
  }
  function switchTo(next: Profile, add = false) {
    mutate((d) => {
      activate(d, next, add);
    });
    setRecordKind("vs");
    setCoopTarget(undefined);
    go(startPage(next));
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
      page: drilled?.page ?? (page === "plugin" ? "home" : page),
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
    openHighlight(id, highlight) {
      go("media");
      targeting({ id, highlight, token: Date.now() });
    },
  };
  function runPluginAction(action: PluginAction) {
    if (!plugin || !activeTab) return;
    switch (action.type) {
      case "navigate":
        go(action.page);
        if (action.pluginSettings) setSettingsTab("plugin");
        break;
      case "create":
        edit();
        break;
      case "open":
        detail(action.id);
        break;
      case "save":
        mutate((d) => savePluginState(d, p, plugin, action.json));
        break;
    }
  }
  const openTab = (tab: PluginTab) => go(tabRoute(tab));
  const runtimeHost: RuntimeHost | undefined =
    Runtime && !practice && !error
      ? {
          current() {
            const v = current.current;
            if (writer.stopped || v.current !== p.id) return;
            return v.profiles.find((profile) => profile.id === v.current);
          },
          tabs: () =>
            plugin?.tabs?.map(({ id, label }) => ({ id, label })) ?? [],
          save: (edit) =>
            new Promise<void>((resolve, reject) => {
              if (writer.stopped || current.current.current !== p.id) {
                reject();
                return;
              }
              mutate(
                (draft) => {
                  const selected = draft.profiles.find(
                    (x) => x.id === draft.current,
                  );
                  if (!selected || selected.id !== p.id) throw new Error();
                  edit(selected);
                },
                resolve,
                reject,
              );
            }),
          open(to) {
            if (
              document.querySelector(
                "dialog[open], .ml-form, .hl-edit[data-dirty=true], [aria-modal=true]",
              ) ||
              document.activeElement?.matches(
                "input, textarea, [contenteditable=true]",
              )
            ) {
              return false;
            }
            switch (to.target) {
              case "record":
                if (to.coop) openCoopShift(to.id!);
                else detail(to.id!);
                break;
              case "coop":
                go("battles");
                setRecordKind("coop");
                break;
              case "media":
                openMedia(to.id, to.time);
                break;
              case "highlight":
                a.openHighlight(to.id!, to.highlight!);
                break;
              case "plugin": {
                const tab = plugin?.tabs?.find((t) => t.id === to.id);
                if (tab) openTab(tab);
                break;
              }
              default:
                go(to.target);
            }
          },
        }
      : undefined;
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
  const clipHits =
    find && term
      ? savedClips(p).filter(({ highlight }) => matchesHighlight(highlight, term))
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
    if (views.some((v) => v.name === name && builtInView(p, v))) {
      notify("内置视图不能覆盖，请换个名称");
      return;
    }
    const q = { ...scope };
    const isDefault =
      defaultView(views, p.prefs.scope as Scope | undefined)?.name === name;
    scopeSet(q);
    update((d) => {
      d.prefs.views = [
        { name, q },
        ...views.filter((v) => v.name !== name),
      ];
      if (isDefault) {
        d.prefs.scope = q;
        if (q.kind === "archive") d.prefs.start = "battles";
      }
    });
    notify("视图已保存");
  }
  function removeView(view: Saved) {
    if (builtInView(p, view) || !views.includes(view)) return;
    const isDefault =
      view === defaultView(views, p.prefs.scope as Scope | undefined);
    if (
      !confirm(
        "删除视图「" +
          view.name +
          "」？" +
          (isDefault ? "将同时取消该默认视图。" : "") +
          "对局记录会保留。",
      )
    )
      return;
    update((d) => {
      d.prefs.views = views.filter((v) => v !== view);
      if (isDefault) delete d.prefs.scope;
    });
    notify("视图已删除");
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
              {recordCount(profile)} 条记录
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
  const shell = (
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
        <div className="logo" role="img" aria-label="Matchstamp">
          <i className="brandMark" aria-hidden="true" />
        </div>
        <GameButton p={p} show={() => setGameOpen(true)} />
        <nav ref={navigation} aria-label="工作区">
          {navigationItems(showRotations, plugin?.tabs).map(
            ({ page: pg, guide, label, Icon, hint }) => {
              return (
                <button
                  key={pg}
                  data-guide={guide}
                  data-plugin-title={hint ? label : undefined}
                  data-plugin-help={hint}
                  aria-label={label}
                  title={rail === "compact" || hint ? label : undefined}
                  onFocus={(e) => {
                    const b = e.currentTarget;
                    b.style.setProperty(
                      "--hint-y",
                      b.getBoundingClientRect().top + "px",
                    );
                  }}
                  aria-current={workspace === pg ? "page" : undefined}
                  onClick={() => go(pg)}
                >
                  <Icon size={19} />
                  <span>{label}</span>
                </button>
              );
            },
          )}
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
              <small>{recordCount(p)} 条记录</small>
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
          <h1 tabIndex={-1}>
            {page === "plugin" ? activeTab?.label : workspacePages[page]}
          </h1>
          {(!practice || onboarding.helpLesson) && (
            <PageHelp
              page={page}
              generic={!!p.game}
              tabId={activeTab?.id}
              onPracticeChange={onboarding.helpLesson}
            />
          )}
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
        {Runtime && runtimeHost && (
          <Suspense fallback={null}>
            <Runtime
              key={JSON.stringify([p.id, gameId(p)])}
              host={runtimeHost}
              slot={runtimeSlot}
              profile={p.name}
              manage={() => manageAi()}
              saved={() => notify("AI 建议已保存到「复盘」")}
            />
          </Suspense>
        )}

        {page === "home" &&
          (p.demo ||
            (!p.battles.length && !p.coops?.length && !p.media.length)) &&
          onboarding.welcome}
        {p.demo && page !== "home" && page !== "media" && page !== "settings" && (
          <div className="demoNote">
            <FlaskConical size={15} />
            演示档案中的记录仅供体验。保存个人记录前，请先退出演示。
          </div>
        )}
        {online &&
          page !== "settings" &&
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
                返回{workspacePages[drilled.page]}
              </button>
              <b>
                {drilled.label} · {rows.length} 局
              </b>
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
                全部记录
              </button>
            </div>
          ) : (
            <div className="scopeBar">
              <div className="row wrap scopeTools">
                <div className="scopeRange" role="group" aria-label="筛选范围">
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
                        setQ({
                          ...scope,
                          kind: e.target.value as Scope["kind"],
                        })
                      }
                    >
                      <option value="standard">常规模式</option>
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
                </div>
                <div className="scopeViews" role="group" aria-label="筛选视图">
                  <select
                    aria-label="我的视图"
                    title={selectedView?.name ?? "我的视图"}
                    disabled={!views.length}
                    value={selectedView ? views.indexOf(selectedView) : ""}
                    onChange={(e) => {
                      const q = views[Number(e.target.value)].q;
                      if (q.kind === "archive") setPage("battles");
                      setQ(q);
                    }}
                  >
                    <option value="" disabled>
                      我的视图
                    </option>
                    {[true, false].map((builtin) => {
                      const options = views.flatMap((v, i) =>
                        builtInView(p, v) === builtin
                          ? [
                              <option key={i} value={i}>
                                {v.name}
                              </option>,
                            ]
                          : [],
                      );
                      return options.length ? (
                        <optgroup
                          key={String(builtin)}
                          label={builtin ? "内置视图（只读）" : "自定义视图"}
                        >
                          {options}
                        </optgroup>
                      ) : null;
                    })}
                  </select>
                  <button title="保存视图" onClick={saveView}>
                    <BookmarkPlus size={17} />
                  </button>
                  <button
                    title={lockedView ? "内置视图不能删除" : "删除视图"}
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
                  <span title="当前范围 / 档案总局数">
                    <b
                      style={{ minWidth: String(sorted.length).length + "ch" }}
                    >
                      {rows.length}
                    </b>{" "}
                    / {sorted.length} 局
                  </span>
                  <button
                    title="撤销筛选"
                    disabled={!undo}
                    onClick={() => {
                      if (!undo) return;
                      if (undo.kind === "archive") setPage("battles");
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
                    <RotateCcw size={14} /> 重置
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
                          setQ({ ...scope, fields: fieldValues(f, k, v, next) })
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
                          k === "tags"
                            ? b.tags || []
                            : k === "medals"
                              ? medalOptions(b)
                              : [value(b, k, sessions)],
                        ),
                      ),
                    ];
                    const chosen = f[k] || [];
                    return options.length ? (
                      <div key={k} className="row filterRow">
                        <b>{label}</b>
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
          key={`${p.id}:${workspace}:${recordKind}:${visit}`}
          className="pageStage"
        >
          {activeTab && plugin && (
            <PluginPage
              db={db}
              profile={p}
              plugin={plugin}
              tab={activeTab}
              practice={!!practice}
              light={color.light}
              motion={motion}
              onAction={runPluginAction}
            />
          )}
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
          {page === "home" && !!shortcuts?.length && (
            <PluginShortcuts tabs={shortcuts} open={openTab} />
          )}
          {page === "notes" && <HighlightNotes {...a} />}
          {page === "notes" && (
            <ReviewList
              {...a}
              open={review => {
                if (review.target === "media")
                  openMedia(review.targetId, review.time);
                else if (review.target === "coop")
                  openCoopShift(review.targetId);
                else detail(review.targetId);
              }}
            />
          )}
          {p.game &&
            page !== "rotations" &&
            page !== "media" &&
            page !== "settings" &&
            page !== "plugin" && (
              <Generic key={drilled ? "drill" : "full"} {...a} page={page} />
            )}
          {isData && !rows.length && page === "home" && (
            <section className="panel empty inkStart">
              <Database size={44} />
              <h2>
                {sorted.length
                  ? "当前范围没有匹配的有效对局"
                  : "建立自己的战绩库"}
              </h2>
              <p>
                {sorted.length
                  ? "检查模式、时间范围或未纳入统计的原因。"
                  : webSyncAvailable()
                    ? "从 stat.ink、Splashcat 或本地文件导入，或先手记一局。"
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
                  go("analysis");
                  setQ({ kind: "valid", period: "all" });
                  setUndo(undefined);
                  comparing({ a: x, b: y, token: Date.now() });
                }}
              />
            ))}
          {!p.game && page === "analysis" && (
            <Analysis {...a} compare={compare} />
          )}
          {page === "media" && (
            <MediaLibrary
              {...a}
              target={target}
              openCoopShift={openCoopShift}
              scopes={(practice ? [p] : [...db.profiles].sort((a,b) =>
                Number(db.lastProfiles?.[gameId(b)]===b.id)-Number(db.lastProfiles?.[gameId(a)]===a.id)
              )).map(x => ({
                id: x.id, name: x.name, game: gameId(x),
                gameName: x.game?.name ?? "斯普拉遁 3",
              }))}
              switchProfile={(id) => {
                const next = db.profiles.find(x => x.id === id);
                if (practice || !next || next.id === p.id) return;
                switchTo(next);
                setPage("media");
                targeting({ id: "", highlight: "", token: Date.now() });
              }}
            />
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
                              {coopRuleName(c)}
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
              <SettingsNav
                tab={settingsTab}
                change={setSettingsTab}
                showPlugins={showPlugins}
              />
              {settingsTab === "app" ? (
                <AppSettings
                  db={db}
                  guides={onboarding.appGuide}
                  colorMode={color.mode}
                  onChangeColorMode={color.change}
                  rail={rail}
                  onChangeRail={changeRail}
                  motion={motion}
                  onChangeMotion={changeMotion}
                  onResetUiPrefs={resetUiPrefs}
                  online={online || !!Runtime}
                  themeSwitch={<ThemeSwitch rich={rich} toggle={toggle} />}
                  artCredits={<ArtCredits />}
                  runtime={
                    !practice && !error && runtimeHost && <div className="runtimeSettings" ref={setRuntimeSlot} />
                  }
                />
              ) : settingsTab === "plugin" && showPlugins ? (
                <PluginSettings
                  db={db}
                  profile={p}
                  plugin={plugin}
                  guide={onboarding.gameGuide}
                  practice={!!practice}
                  mutate={mutate}
                  open={openTab}
                />
              ) : settingsTab === "game" ? (
                <GameSettings
                  db={db}
                  profile={p}
                  guide={p.game ? null : onboarding.gameGuide}
                  edit={() => setGameOpen("edit")}
                  choose={switchTo}
                  rich={rich}
                  online={online}
                  sync={autoSync}
                  prefs={autoSyncPrefs}
                  change={updateAutoSyncPrefs}
                  notify={notify}
                />
              ) : (
                <ProfileSettings
                  db={db}
                  p={p}
                  update={update}
                  notify={notify}
                  views={views}
                  removeView={removeView}
                  backupButton={backupButton}
                  manage={() => swOpen(true)}
                  restoreProfile={(profile) => switchTo(profile, true)}
                  history={() => open({ mode: "history" })}
                  pending={
                    p.game ? 0 : sorted.filter((b) => !eligible(b)).length
                  }
                  review={() =>
                    drill(
                      sorted.filter((b) => !eligible(b)),
                      "未纳入常规统计",
                    )
                  }
                  resetDemo={() => {
                    if (
                      !confirm(
                        "恢复最新的完整演示数据？当前演示档案中的手动修改将被清空。",
                      )
                    )
                      return;
                    mutate((d) => {
                      const i = d.profiles.findIndex((x) => x.id === p.id);
                      if (i >= 0)
                        d.profiles[i] = buildFreshDemo(p, ["demoFilms"]);
                    });
                    setStageView(initialStages);
                    drilling(undefined);
                    scopeSet(def);
                    setUndo(undefined);
                    comparing(undefined);
                    notify("演示数据已更新");
                  }}
                />
              )}
            </>
          )}
        </div>
      </main>
      {onboarding.coach}
      {gameOpen && (
        <GamePicker
          editCurrent={gameOpen === "edit"}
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
                if (d.plugins) delete d.plugins[g.id];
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
          defaults={defaults(db, p, plugin)}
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
          facet={(k, v) => {
            const event = k === "mode" && isEventBattle(focused);
            drill(
              (rows.includes(focused) ? rows : sorted).filter((b) => {
                if (k === "stage") return stageLabel(b) === stageLabel(focused);
                if (k === "mode") return matchesBattleRule(b, v, event);
                return value(b, k, sessions) === v;
              }),
              k === "stage"
                ? stageLabel(focused)
                : (event ? lobbyName("event") + " · " : "") + display(k, v),
            );
          }}
        />
      )}
      {!p.game && tool && (
        <DataTools
          key={"tools-" + visit}
          {...a}
          {...tool}
          close={() => open(undefined)}
          openRotations={() => go("rotations")}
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
                    ? "日期、角色、场地、笔记、高光或回放码"
                    : "日期、武器、地图、笔记、高光或回放码"
                }
                onChange={(e) => searching(e.target.value)}
              />
            </label>
            <div className="findHits">
              {!!clipHits.length && <h3>高光片段 · {clipHits.length}</h3>}
              {clipHits.slice(0, 20).map(({ media, highlight }) => (
                <button
                  key={highlight.id}
                  className="item"
                  onClick={() => a.openHighlight(media.id, highlight.id)}
                >
                  <Clapperboard size={16} />
                  {highlight.title}　{duration(highlight.start)} – {duration(highlight.end)}　{media.name}
                </button>
              ))}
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
                !clipHits.length &&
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
                {x.name} · {recordCount(x)} 条记录 {x.id === p.id ? "✓" : ""}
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
                          recordCount(x) +
                          " 条记录、" +
                          x.media.length +
                          " 条素材关联及全部修订？" +
                          (webSyncAvailable() && !x.game
                            ? "此档案的加密社区凭证也将删除。"
                            : "") +
                          "原片不会删除。",
                      )
                    ) {
                      mutate(
                        (d) => {
                          d.profiles = d.profiles.filter((i) => i.id !== x.id);
                          removeProfileDefaults(d, x);
                        },
                        () => {
                          if (webSyncAvailable() && !x.game)
                            void forgetProfileCredentials(x.id).catch(() =>
                              notify(
                                "未能删除此档案的加密社区凭证，请检查浏览器存储权限",
                              ),
                            );
                          x.media.forEach(
                            (m) =>
                              void forgetMedia(x.id, m.id).catch(() =>
                                notify("文件授权缓存未清理"),
                              ),
                          );
                        },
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
  return (
    <AiLauncher.Provider value={runtimeHost ? launchReview : null}>
      {shell}
    </AiLauncher.Provider>
  );
}
get<Vault>(storeKey)
  .then((v) => {
    v?.profiles.forEach(localizeImportedProfile);
    root.render(<App initial={v ? upgradeVault(v) : newVault()} />);
  })
  .catch(() =>
    root.render(
      <p>
        无法读取本地存储。请在允许本地存储的 Edge 或 Chrome 普通窗口中打开。
      </p>,
    ),
  );

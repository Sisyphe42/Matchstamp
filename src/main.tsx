import "./browserRuntime";
import { BrowserAccessButton } from "./BrowserAccessSettings";
import "./bootstrap";
import { diagnostic, msg, serviceError, type Message } from "./i18n";
import { LanguageSelect, useAppLanguage, useWorkspaceLanguage } from "./i18n/LanguageSelect";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { produce } from "immer";
import { BackupImport } from "./BackupImport";
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CalendarDays,
  ChartSpline,
  ChevronDown,
  CircleHelp,
  Clapperboard,
  FilePlus2,
  Film,
  FlaskConical,
  Layers3,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  Search,
  Settings2,
  ShieldCheck,
  Sun,
  UsersRound,
  X,
} from "lucide-react";
import type {
  GamePluginModule,
  GameWorkspaceBridge,
  GameWorkspaceRouteState,
  SearchHit,
} from "../sdk/v3";
import { samePluginCompatibility, sha256Hex, unpackPluginPackage } from "../sdk/v3";
import { checkHostCompatibility, samePluginAccess } from "./host/registry/compatibility";
import { AiLauncher, type LaunchReview } from "./ai/context";
import { AppSettings, type RailMode } from "./AppSettings";
import { upgradePluginProfiles, upgradeVault } from "./host/vault/upgrade";
import { SoftwareUpdate, supportsUpdates } from "./SoftwareUpdate";
import { useColorMode } from "./colorMode";
import { useTrayStatus } from "./desktopTray";
import { GenericArtCredits } from "./community";
import { isLoopback, webSyncAvailable } from "./communityHost";
import {
  backup,
  blank,
  download,
  pages,
  sortRows,
} from "./core";
import { GameButton, GamePicker, ThemeSwitch } from "./GamePicker";
import { GameSettings, SettingsNav, type SettingsTab } from "./GameSettings";
import {
  activate,
  defaultGameId,
  gameId,
  gamesIn,
  profilesFor,
  recordCount,
  renameGame,
} from "./games";
import { Generic, GenericEditor } from "./Generic";
import { practiceAcceptedHighlight, practiceVault } from "./guidePractice";
import { HighlightNotes } from "./HighlightLibrary";
import { matchesHighlight, savedClips, suggestions } from "./highlights";
import {
  getRegisteredPlugin,
  isBuiltinModuleId,
  listActivePlugins,
  listBuiltinPlugins,
  builtinStartupError,
  setRemovedBuiltins,
  syncDynamicModulePlugins,
} from "./host/registry/builtins";
import {
  loadUnpackedPlugin,
  unstageBundleOnLocalServer,
} from "./host/registry/loader";
import { MissingPluginView } from "./host/registry/MissingPluginView";
import {
  PluginManager,
  type ManagedPluginEntry,
} from "./host/registry/PluginManager";
import {
  deleteInstalledPackage,
  listInstalledPackages,
  markBuiltinRemoved,
  type InstalledPluginRecord,
} from "./host/registry/store";
import { revokePluginReadAccess, type PreparedInstall } from "./host/registry/installers";
import {
  formatHash,
  parseHash,
  resolveRoute,
  type CanonicalRoute,
} from "./host/router";
import { clock, day, duration } from "./labels";
import { forgetMedia } from "./mediaCore";
import { MediaLibrary } from "./MediaLibrary";
import { Modal } from "./Modal";
import type { Actions, Battle, Page, Profile } from "./model";
import { loadMotionPref, saveMotionPref, type MotionPref } from "./motion";
import { useOnboarding, type Destination } from "./Onboarding";
import { PageHelp } from "./PageHelp";
import { pageLabel, type WorkspacePage } from "./pages";
import { tabRoute, type BundledPlugin, type PluginTab, type TabRoute } from "./plugins/api";
import type { PluginAction } from "./plugins/bridge";
import { PluginPage, pluginIcons, PluginShortcuts } from "./plugins/PluginPage";
import { installed, PluginSettings } from "./plugins/PluginSettings";
import {
  binding,
  defaults,
  removeProfileDefaults,
  saveState as savePluginState,
  selectPlugin,
  setRecordAccess,
} from "./plugins/settings";
import { ProfileSettings } from "./ProfileSettings";
import { ReviewList } from "./ReviewList";
import type { RuntimeHost } from "./runtime/session";
import { readVault, storageError, Writer, type Vault } from "./storage";
import { normalizeVaultView } from "./host/vault/open";
import { vaultSchemaVersion } from "./host/vault/schema";
import type { Guide, Lesson } from "./tourSteps";
import { bumpAnalysisGeneration } from "./videoAnalysis";
import { forgetProfileCredentials } from "./webCredentials";
import "./app.css";
import "./themes.css";
import "./workspace.css";
import "./navigation.css";
import "./settings.css";
import "./motion.css";
import "./appearance.css";
import "./onboarding.css";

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

function navigationItems(
  moduleTabs: { id: string; label: string; icon: string; hint?: string; route?: string }[] = [],
  sandboxTabs: PluginTab[] = [],
) {
  const items: {
    page: Workspace;
    guide: string;
    label: string;
    Icon: typeof LayoutDashboard;
    hint?: string;
  }[] = [];
  for (const page of Object.keys(pages) as Page[]) {
    if (page === "settings") {
      for (const tab of sandboxTabs) {
        items.push({
          page: tabRoute(tab),
          guide: "nav-tab-" + tab.id,
          label: tab.label,
          Icon: pluginIcons[tab.icon],
          hint: tab.hint,
        });
      }
    }
    items.push({
      page,
      guide: "nav-" + page,
      label: pageLabel(page),
      Icon: icons[page],
    });
    if (page === "analysis") {
      for (const tab of moduleTabs) {
        const target = tab.route ?? tab.id;
        const Icon =
          tab.icon === "calendar"
            ? CalendarDays
            : Object.hasOwn(pluginIcons, tab.icon)
              ? pluginIcons[tab.icon as keyof typeof pluginIcons]
              : LayoutDashboard;
        items.push({
          page: target,
          guide: "nav-" + target,
          label: tab.label,
          Icon,
        });
      }
    }
  }
  return items;
}

function preference(key: string, session = false) {
  try {
    return (session ? sessionStorage : localStorage).getItem(key);
  } catch {
    return null;
  }
}

const root = createRoot(document.getElementById("root")!);

function newVault(): Vault {
  const defaultPlugin = getRegisteredPlugin(defaultGameId);
  const demo = defaultPlugin?.data?.createDemoProfile?.() as
    | Profile
    | undefined;
  if (demo) {
    // View preferences can be chosen before the first IndexedDB save.
    demo.id = "demo-" + defaultGameId;
    return {
      schemaVersion: vaultSchemaVersion,
      profiles: [blank(msg("我的档案")), demo],
      current: demo.id,
      rev: 0,
    };
  }
  const initial = blank(msg("我的档案"));
  return {
    schemaVersion: vaultSchemaVersion,
    profiles: [initial],
    current: initial.id,
    rev: 0,
  };
}

function App({
  initial,
  firstRun,
  copies,
}: {
  initial: Vault;
  firstRun: boolean;
  copies: Set<string>;
}) {
  const { language, watchLanguage, languageRevision } = useWorkspaceLanguage();
  const [vault, setDb] = useState(initial);
  const [migrationCopies, setMigrationCopies] = useState(copies);
  const setup = firstRun && vault === initial;
  const current = useRef(initial);
  const [practice, setPractice] = useState<Vault>();
  const practiceRef = useRef<Vault | undefined>(undefined);
  const setPracticeState = useCallback((next: Vault | undefined) => {
    practiceRef.current = next;
    setPractice(next);
  }, []);
  const [visit, setVisit] = useState(0);
  const localServer =
    Boolean(import.meta.env.RUNTIME_MCP) &&
    location.protocol === "http:" &&
    isLoopback(location.host);
  const webMode = import.meta.env.MODE === "web";
  const online =
    Boolean(import.meta.env.LOCAL_SYNC) &&
    location.protocol === "http:" &&
    isLoopback(location.host);

  const [dynamicRecords, setDynamicRecords] = useState<
    Omit<InstalledPluginRecord, "packageBytes">[]
  >([]);
  const [dynamicBundled, setDynamicBundled] = useState<BundledPlugin[]>([]);
  const [loadedDynamicModuleIds, setLoadedDynamicModuleIds] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const [pluginErrors, setPluginErrors] = useState<Record<string, string>>({});
  const loadedModulesRef = useRef(
    new Map<
      string,
      { sha256: string; module: GamePluginModule; cleanup?: () => void }
    >(),
  );
  const reloadGenRef = useRef(0);
  const [pluginsLoaded, setPluginsLoaded] = useState(false);

  const disposeEntryList = useCallback(
    async (
      entries: { module: GamePluginModule; cleanup?: () => void }[],
    ) => {
      for (const item of entries) {
        try {
          item.cleanup?.();
        } catch {
          // Ignore plugin cleanup errors during reload/unmount.
        }
        try {
          await item.module.dispose?.();
        } catch {
          // Ignore plugin dispose errors during reload/unmount.
        }
      }
    },
    [],
  );
  const disposeLoadedModules = useCallback(async () => {
    reloadGenRef.current++;
    const entries = [...loadedModulesRef.current.values()];
    loadedModulesRef.current.clear();
    syncDynamicModulePlugins([]);
    bumpAnalysisGeneration();
    await disposeEntryList(entries);
  }, [disposeEntryList]);

  const reloadDynamicPlugins = useCallback(async (prepared?: PreparedInstall): Promise<{
    activeModuleIds: Set<string>;
    errors: Record<string, string>;
  }> => {
    const gen = ++reloadGenRef.current;
    let records: InstalledPluginRecord[];
    try {
      records = await listInstalledPackages();
    } catch {
      if (gen === reloadGenRef.current) setPluginsLoaded(true);
      const existing = new Set<string>();
      for (const [id, entry] of loadedModulesRef.current) {
        if (entry.module.manifest.runtime === "module") existing.add(id);
      }
      return { activeModuleIds: existing, errors: {} };
    }
    if (gen !== reloadGenRef.current) {
      return { activeModuleIds: new Set(), errors: {} };
    }
    const nextModules = new Map<
      string,
      { sha256: string; module: GamePluginModule; cleanup?: () => void }
    >();
    const reusedIds = new Set<string>();
    const bundled: BundledPlugin[] = [];
    const activeModuleIds = new Set<string>();
    const errors: Record<string, string> = {};
    const disposeFreshOnly = async () => {
      const fresh = [...nextModules.entries()]
        .filter(([id]) => !reusedIds.has(id))
        .map(([, entry]) => entry);
      await disposeEntryList(fresh);
    };
    for (const rec of records) {
      if (gen !== reloadGenRef.current) {
        await disposeFreshOnly();
        return { activeModuleIds: new Set(), errors: {} };
      }
      try {
        const existingEntry = loadedModulesRef.current.get(rec.id);
        const fresh = prepared?.record.id === rec.id && prepared.record.sha256 === rec.sha256
          ? prepared
          : undefined;
        const unpacked = fresh
          ? { manifest: fresh.record.manifest, sha256: await sha256Hex(rec.packageBytes) }
          : await unpackPluginPackage(rec.packageBytes);
        if (unpacked.sha256 !== rec.sha256) {
          throw new Error(diagnostic("插件包 SHA-256 与安装记录不一致"));
        }
        if (unpacked.manifest.id !== rec.id) {
          throw new Error(diagnostic("插件 ID 与安装记录不一致"));
        }
        const expectedRuntime =
          rec.manifest.apiVersion === 3 ? rec.manifest.runtime : "sandbox";
        const actualRuntime =
          unpacked.manifest.apiVersion === 3
            ? unpacked.manifest.runtime
            : "sandbox";
        if (expectedRuntime !== actualRuntime) {
          throw new Error(diagnostic("插件运行模式与安装记录不一致"));
        }
        const expectedVersion =
          rec.manifest.apiVersion === 3 ? rec.manifest.version : undefined;
        const actualVersion =
          unpacked.manifest.apiVersion === 3
            ? unpacked.manifest.version
            : undefined;
        if (expectedVersion !== actualVersion) {
          throw new Error(diagnostic("插件版本与安装记录不一致"));
        }
        if (!samePluginCompatibility(rec.manifest, unpacked.manifest))
          throw new Error(diagnostic("插件的接口或兼容范围与安装记录不一致。"));
        if (!samePluginAccess(rec.manifest, unpacked.manifest))
          throw new Error(diagnostic("插件权限或联网声明与安装记录不一致。"));
        checkHostCompatibility(unpacked.manifest, current.current);
        if (
          existingEntry &&
          existingEntry.sha256 === rec.sha256 &&
          existingEntry.module.manifest.runtime === actualRuntime &&
          existingEntry.module.manifest.version === actualVersion &&
          actualRuntime === "module"
        ) {
          reusedIds.add(rec.id);
          nextModules.set(rec.id, existingEntry);
          activeModuleIds.add(rec.id);
          continue;
        }
        const loaded = "files" in unpacked
          ? await loadUnpackedPlugin(unpacked, { localServer })
          : fresh!.loaded;
        if (gen !== reloadGenRef.current) {
          try {
            await loaded.module.dispose?.();
          } catch {
            // Ignore dispose failure on stale generation.
          }
          await disposeFreshOnly();
          return { activeModuleIds: new Set(), errors: {} };
        }
        let cleanup: (() => void) | undefined;
        if (loaded.module.mount) {
          const maybeCleanup = await loaded.module.mount({
            router: {
              current: {
                gameId: gameId(
                  current.current.profiles.find(
                    (x) => x.id === current.current.current,
                  )!,
                ),
                profileId: current.current.current,
                page: "home",
                subpath: [],
                query: {},
              },
              navigate: () => {},
              replace: () => {},
              href: () => location.hash || "#/",
            },
            notify: () => {},
            openMedia: () => {},
          });
          if (typeof maybeCleanup === "function") cleanup = maybeCleanup;
        }
        if (gen !== reloadGenRef.current) {
          try {
            cleanup?.();
          } catch {
            // Ignore cleanup failure on stale generation.
          }
          try {
            await loaded.module.dispose?.();
          } catch {
            // Ignore dispose failure on stale generation.
          }
          await disposeFreshOnly();
          return { activeModuleIds: new Set(), errors: {} };
        }
        nextModules.set(rec.id, {
          sha256: rec.sha256,
          module: loaded.module,
          cleanup,
        });
        if (loaded.module.manifest.runtime === "module") {
          activeModuleIds.add(rec.id);
        }
        if (loaded.sandbox) bundled.push(loaded.sandbox);
      } catch (err) {
        errors[rec.id] = err instanceof Error ? err.message : diagnostic("加载失败");
      }
    }
    if (gen !== reloadGenRef.current) {
      await disposeFreshOnly();
      return { activeModuleIds: new Set(), errors: {} };
    }
    const previous = current.current;
    let next = previous;
    const rejected: { module: GamePluginModule; cleanup?: () => void }[] = [];
    for (const id of activeModuleIds) {
      const entry = nextModules.get(id)!;
      try {
        next = upgradePluginProfiles(next, entry.module);
      } catch (error) {
        errors[id] = error instanceof Error ? error.message : diagnostic("插件升级档案失败，原档案已保留。");
        activeModuleIds.delete(id);
        nextModules.delete(id);
        if (!reusedIds.delete(id)) rejected.push(entry);
      }
    }
    const previousEntries = [...loadedModulesRef.current.entries()]
      .filter(([id]) => !reusedIds.has(id))
      .map(([, entry]) => entry);
    loadedModulesRef.current = nextModules;
    syncDynamicModulePlugins(
      [...nextModules.values()].map((item) => item.module),
    );
    if (firstRun && previous === initial && activeModuleIds.has(defaultGameId))
      next = normalizeVaultView(newVault());
    if (next !== previous) {
      current.current = next;
      setDb(next);
    }
    bumpAnalysisGeneration();
    setDynamicRecords(records.map(({ packageBytes, ...metadata }) => metadata));
    setDynamicBundled(bundled);
    setLoadedDynamicModuleIds(activeModuleIds);
    setPluginErrors(errors);
    setPluginsLoaded(true);
    await disposeEntryList([...rejected, ...previousEntries]);
    return { activeModuleIds, errors };
  }, [localServer, disposeEntryList, firstRun, initial]);

  useEffect(() => {
    void reloadDynamicPlugins();
    return () => {
      void disposeLoadedModules();
    };
  }, [reloadDynamicPlugins, disposeLoadedModules]);

  const removedBuiltins = useMemo(
    () => new Set(vault.pluginState?.removedBuiltins ?? []),
    [vault.pluginState?.removedBuiltins],
  );
  setRemovedBuiltins(removedBuiltins);
  useEffect(() => {
    setRemovedBuiltins(removedBuiltins);
  }, [removedBuiltins]);

  const missingPluginIds = useMemo(() => {
    const missing = new Set<string>();
    for (const id of removedBuiltins) {
      if (!loadedDynamicModuleIds.has(id)) missing.add(id);
    }
    for (const profile of vault.profiles) {
      if (!profile.game && !getRegisteredPlugin(gameId(profile), { removedBuiltins })) {
        missing.add(gameId(profile));
      }
    }
    return missing;
  }, [removedBuiltins, loadedDynamicModuleIds, vault.profiles]);

  const availableGameIds = useMemo(() => {
    const ids = new Set(gamesIn(vault).map((g) => g.id));
    for (const mod of listActivePlugins({ removedBuiltins })) {
      if (mod.manifest.id !== "generic") ids.add(mod.manifest.id);
    }
    return ids;
  }, [vault, removedBuiltins, loadedDynamicModuleIds]);

  const sandboxCatalog = useMemo(() => {
    const map = new Map<string, BundledPlugin>();
    for (const item of installed) {
      if (removedBuiltins.has(item.id)) continue;
      try {
        checkHostCompatibility(item, vault);
        map.set(item.id, item);
      } catch {
        // Keep incompatible bundled pages out of the active sandbox.
      }
    }
    for (const item of dynamicBundled) map.set(item.id, item);
    return [...map.values()];
  }, [removedBuiltins, dynamicBundled, vault.plugins, vault.schemaVersion]);

  const db = practice ?? vault;
  const original = vault.profiles.find((x) => x.id === vault.current)!;
  const p = db.profiles.find((x) => x.id === db.current)!;
  const currentGameId = gameId(p);
  const activePlugin = p.game
    ? undefined
    : getRegisteredPlugin(currentGameId, { removedBuiltins });
  const recordKinds = activePlugin?.workspace?.recordKinds;
  const Surface = activePlugin?.workspace?.surface;
  const isMissingPlugin = !practice && missingPluginIds.has(currentGameId);
  const plugin = sandboxCatalog.find(
    (item) => item.id === binding(vault, original),
  );
  const moduleTabs = !isMissingPlugin
    ? (activePlugin?.manifest.tabs ?? [])
    : [];
  const moduleTabRoutes = useMemo(
    () => new Set(moduleTabs.map((t) => t.route ?? t.id)),
    [moduleTabs],
  );
  const builtinAvailable = !missingPluginIds.has(defaultGameId);

  const [saveStatus, saving] = useState<Message>("本地存储");
  const saveState = msg(saveStatus);
  const [error, fail] = useState("");
  const [toast, show] = useState(
    preference("ink-import-pending", true)
      ? msg("上次导入可能中断，请检查批次后再导入")
      : "",
  );
  const [savedBatch, setSavedBatch] = useState<{
    id: string;
    gameId: string;
    profileId: string;
  }>();
  const [savedNotice, setSavedNotice] = useState<{
    kind: string;
    count: number;
    gameId: string;
    profileId: string;
  }>();
  const timeout = useRef(0);
  const clearToast = useCallback(() => {
    window.clearTimeout(timeout.current);
    show("");
    setSavedBatch(undefined);
    setSavedNotice(undefined);
  }, []);
  const notify = useCallback(
    (text: string, batch?: string) => {
      setSavedBatch(
        batch ? { id: batch, gameId: currentGameId, profileId: p.id } : undefined,
      );
      setSavedNotice(undefined);
      show(text);
      window.clearTimeout(timeout.current);
      if (text) {
        timeout.current = window.setTimeout(
          () => {
            show("");
            setSavedBatch(undefined);
          },
          batch ? 9000 : 3500,
        );
      }
    },
    [currentGameId, p.id],
  );
  const notifySpecial = useCallback(
    (kind: string, count: number) => {
      setSavedBatch(undefined);
      setSavedNotice({ kind, count, gameId: currentGameId, profileId: p.id });
      const label = recordKinds?.find((item) => item.id === kind)?.label ?? "";
      show(msg("已导入 {0} 条{1}记录", count, label));
      window.clearTimeout(timeout.current);
      timeout.current = window.setTimeout(() => {
        show("");
        setSavedNotice(undefined);
      }, 9000);
    },
    [currentGameId, p.id, recordKinds],
  );

  const [writer] = useState(() => new Writer());
  useEffect(() => {
    const canClose = () => !writer.pending && !writer.stopped;
    if (import.meta.env.MODE === "client")
      Object.defineProperty(window, "matchstampCanClose", { configurable:true, value:canClose });
    const warn = (e: BeforeUnloadEvent) => {
      if (writer.pending) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      Reflect.deleteProperty(window, "matchstampCanClose");
    };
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
      !afterSave && !onFailure,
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
  const page: WorkspacePage | "plugin" = activeTab
    ? "plugin"
    : moduleTabRoutes.has(workspace)
      ? workspace
      : Object.hasOwn(pages, workspace)
        ? (workspace as Page)
        : "home";
  const showPlugins =
    !!p.game && (sandboxCatalog.length > 0 || !!binding(db, p));
  const shortcuts = plugin?.tabs?.filter((tab) => tab.showOnHome);

  const [search, searching] = useState("");
  const [find, searchOpen] = useState(false);
  const [target, targeting] = useState<{
    id: string;
    highlight?: string;
    time?: number;
    token: number;
  }>();
  const [runtimeSlot, setRuntimeSlot] = useState<HTMLDivElement | null>(null);
  const [pageSlot, setPageSlot] = useState<HTMLElement | null>(null);
  const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
  const [bannerSlot, setBannerSlot] = useState<HTMLElement | null>(null);
  const [notesSlot, setNotesSlot] = useState<HTMLElement | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("profile");
  const [gameOpen, setGameOpen] = useState<boolean | "edit">(false);
  const [sw, swOpen] = useState(false);
  const [genericFocus, setGenericFocus] = useState<string>();
  const [genericEditor, setGenericEditor] = useState<Battle | true>();
  const [genericDrill, setGenericDrill] = useState<{
    ids: Set<string>;
  }>();
  const [workspaceRoute, setWorkspaceRoute] = useState<GameWorkspaceRouteState>(
    {},
  );
  const [, setSyncTick] = useState<Record<string, unknown>>({});
  const handleSyncStateChange = useCallback(
    (next: Record<string, unknown>) => {
      setSyncTick((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(next);
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((key) => Object.is(prev[key], next[key]))
        ) {
          return prev;
        }
        return next;
      });
    },
    [],
  );
  const workspaceBridgeRef = useRef<GameWorkspaceBridge | null>(null);
  const registerBridge = useCallback((bridge: GameWorkspaceBridge | null) => {
    workspaceBridgeRef.current = bridge;
  }, []);
  const [, setRouteApplyTick] = useState(0);
  const pendingRouteRef = useRef<
    | {
        gameId: string;
        profileId: string;
        page: string;
        subpath: string[];
        query: Record<string, string>;
      }
    | undefined
  >(undefined);
  const pendingRestoreViewRef = useRef<
    | {
        gameId: string;
        profileId: string;
        snapshot: unknown;
      }
    | undefined
  >(undefined);
  const pendingPracticeSceneRef = useRef<
    { profileId: string; scene: string; guide: Guide; stepId: string } | undefined
  >(undefined);
  useEffect(() => {
    const pendingRoute = pendingRouteRef.current;
    if (
      pendingRoute &&
      workspaceBridgeRef.current &&
      currentGameId === pendingRoute.gameId &&
      p.id === pendingRoute.profileId
    ) {
      pendingRouteRef.current = undefined;
      workspaceBridgeRef.current.applyRoute(
        pendingRoute.page,
        pendingRoute.subpath,
        pendingRoute.query,
      );
    }
    const pendingRestore = pendingRestoreViewRef.current;
    if (
      !practice &&
      pendingRestore &&
      workspaceBridgeRef.current &&
      currentGameId === pendingRestore.gameId &&
      p.id === pendingRestore.profileId
    ) {
      pendingRestoreViewRef.current = undefined;
      workspaceBridgeRef.current.restoreViewState?.(pendingRestore.snapshot);
    }
    const pending = pendingPracticeSceneRef.current;
    if (pending && workspaceBridgeRef.current && p.id === pending.profileId) {
      pendingPracticeSceneRef.current = undefined;
      workspaceBridgeRef.current.applyPracticeScene(
        pending.scene,
        pending.guide,
        pending.stepId,
      );
    }
  });
  const launchReview = useRef<LaunchReview>(null);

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
        error ||
        isMissingPlugin
      )
        return;
      e.preventDefault();
      searchOpen(true);
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [error, isMissingPlugin]);

  function manageAi(panel: "mcp" | "ai" | "plugins" = "mcp") {
    go("settings");
    setSettingsTab("app");
    requestAnimationFrame(() =>
      document.getElementById("runtime-" + panel)?.scrollIntoView(),
    );
  }

  const managedEntries = useMemo<ManagedPluginEntry[]>(() => {
    const list: ManagedPluginEntry[] = [];
    for (const mod of listBuiltinPlugins()) {
      const id = mod.manifest.id;
      if (id === "generic") continue;
      if (!removedBuiltins.has(id) && !loadedDynamicModuleIds.has(id)) {
        list.push({
          id,
          name: mod.manifest.name,
          apiVersion: mod.manifest.apiVersion,
          version: mod.manifest.version,
          runtime: mod.manifest.runtime,
          source: "builtin",
          loadError: builtinStartupError(mod),
        });
      }
    }
    for (const rec of dynamicRecords) {
      list.push({
        id: rec.id,
        name: rec.manifest.name,
        apiVersion: rec.manifest.apiVersion,
        version:
          rec.manifest.apiVersion === 3
            ? rec.manifest.version
            : `0.0.0-v${rec.manifest.apiVersion}`,
        runtime:
          rec.manifest.apiVersion === 3 ? rec.manifest.runtime : "sandbox",
        source: rec.source,
        sha256: rec.sha256,
        sourceUrl: rec.sourceUrl,
        loadError: pluginErrors[rec.id],
      });
    }
    return list;
  }, [removedBuiltins, loadedDynamicModuleIds, dynamicRecords, pluginErrors]);

  async function handleRemovePlugin(entry: ManagedPluginEntry) {
    if (entry.source !== "builtin") {
      await deleteInstalledPackage(entry.id);
      if (localServer) await unstageBundleOnLocalServer(entry.id);
    }
    const removeBuiltin =
      entry.source === "builtin" || isBuiltinModuleId(entry.id);
    if (removeBuiltin) {
      setRemovedBuiltins([...removedBuiltins, entry.id]);
    }
    mutate((d) => {
      revokePluginReadAccess(d, entry.id);
      if (removeBuiltin) markBuiltinRemoved(d, entry.id);
    });
    bumpAnalysisGeneration();
    await reloadDynamicPlugins();
  }

  const lastWrittenHash = useRef("");
  const prePracticeHash = useRef<string | undefined>(undefined);
  const routeReady = useRef(false);

  const currentHash = useMemo(() => {
    const subpath: string[] = [];
    const query: Record<string, string | undefined> = {};
    let hashPage: string = page;
    if (page === "plugin" && activeTab) {
      hashPage = "tab";
      subpath.push(activeTab.id);
    } else if (page === "settings") {
      subpath.push(settingsTab);
    } else if (page === "battles" && workspaceRoute.recordKind &&
      recordKinds?.some((item) => item.id === workspaceRoute.recordKind && item.collection)) {
      subpath.push(workspaceRoute.recordKind);
      if (workspaceRoute.shiftId) query.shift = workspaceRoute.shiftId;
    } else if (page === "media" && target?.id) {
      subpath.push(target.id);
      if (target.time != null && Number.isFinite(target.time)) {
        query.t = String(Math.round(target.time * 10) / 10);
      }
    }
    const detailId = p.game ? genericFocus : workspaceRoute.detailId;
    if (detailId) query.detail = detailId;
    try {
      return formatHash({
        gameId: gameId(p),
        profileId: p.id,
        page: hashPage,
        subpath,
        query,
      });
    } catch {
      return "";
    }
  }, [p, page, activeTab, settingsTab, recordKinds, workspaceRoute, target?.id, target?.time, genericFocus]);

  function dismissHostModals() {
    searchOpen(false);
    swOpen(false);
    setGameOpen(false);
    setGenericFocus(undefined);
    setGenericEditor(undefined);
  }

  function resetProfileViewState() {
    dismissHostModals();
    targeting(undefined);
    searching("");
    setGenericDrill(undefined);
    workspaceBridgeRef.current?.resetViewState();
  }

  const applyCanonicalRoute = useCallback(
    (route: CanonicalRoute) => {
      const resolved = resolveRoute(route, current.current, {
        availableGameIds,
        removedBuiltins: missingPluginIds,
      });
      if (resolved.status === "missing-plugin") {
        const nextProfile =
          resolved.profiles.find((x) => x.id === route.profileId) ??
          resolved.profiles[0];
        if (nextProfile && nextProfile.id !== current.current.current) {
          mutate((d) => activate(d, nextProfile));
          resetProfileViewState();
        }
        setPage("home");
        return;
      }
      if (resolved.status !== "ok") return;
      if (resolved.profile.id !== current.current.current) {
        mutate((d) => activate(d, resolved.profile));
        resetProfileViewState();
      }
      const nextSub = route.subpath[0];
      const nextPlugin = resolved.profile.game
        ? undefined
        : getRegisteredPlugin(gameId(resolved.profile), { removedBuiltins });
      const nextTabs = new Set(
        (nextPlugin?.manifest.tabs ?? []).map((t) => t.route ?? t.id),
      );
      if (route.page === "tab" && nextSub) {
        setPage(`tab:${nextSub}` as TabRoute);
      } else if (nextTabs.has(route.page)) {
        setPage(route.page);
      } else if (route.page === "settings") {
        setPage("settings");
        if (
          nextSub === "profile" ||
          nextSub === "game" ||
          nextSub === "plugin" ||
          nextSub === "app"
        ) {
          setSettingsTab(nextSub);
          if (nextSub === "app" && route.query.panel) {
            const panel = route.query.panel;
            requestAnimationFrame(() =>
              document.getElementById("runtime-" + panel)?.scrollIntoView(),
            );
          }
        } else {
          setSettingsTab("profile");
        }
      } else if (Object.hasOwn(pages, route.page)) {
        setPage(route.page as Page);
        if (route.page === "media") {
          if (nextSub) {
            const time =
              route.query.t !== undefined &&
              Number.isFinite(Number(route.query.t))
                ? Number(route.query.t)
                : undefined;
            targeting({ id: nextSub, time, token: Date.now() });
          } else {
            targeting(undefined);
          }
        }
      }
      if (resolved.profile.game) {
        pendingRouteRef.current = undefined;
        setGenericFocus(route.query.detail);
      } else if (
        resolved.profile.id === current.current.current &&
        workspaceBridgeRef.current &&
        currentGameId === gameId(resolved.profile)
      ) {
        pendingRouteRef.current = undefined;
        workspaceBridgeRef.current.applyRoute(
          route.page,
          route.subpath,
          route.query,
        );
      } else {
        pendingRouteRef.current = {
          gameId: gameId(resolved.profile),
          profileId: resolved.profile.id,
          page: route.page,
          subpath: route.subpath,
          query: route.query,
        };
        setRouteApplyTick((n) => n + 1);
      }
    },
    [availableGameIds, removedBuiltins, missingPluginIds, currentGameId],
  );

  const applyCanonicalRouteRef = useRef(applyCanonicalRoute);
  applyCanonicalRouteRef.current = applyCanonicalRoute;

  useEffect(() => {
    if (!pluginsLoaded || setup) return;
    const enter = () => {
      if (practice) return;
      const rawHash = location.hash;
      if (rawHash && rawHash === lastWrittenHash.current) return;
      const parsed = parseHash(rawHash);
      if (parsed.kind === "legacy") {
        if (parsed.name === "mcp" || parsed.name === "ai") {
          manageAi(parsed.name);
        } else {
          const demo = db.profiles.find((x) => x.demo);
          if (demo && demo.id !== p.id) switchTo(demo);
          go("media");
        }
        return;
      }
      if (parsed.kind === "canonical") {
        lastWrittenHash.current = rawHash;
        applyCanonicalRouteRef.current(parsed);
        return;
      }
      if (!routeReady.current && currentHash) {
        lastWrittenHash.current = currentHash;
        history.replaceState(history.state, "", currentHash);
      }
    };
    enter();
    routeReady.current = true;
    window.addEventListener("hashchange", enter);
    return () => window.removeEventListener("hashchange", enter);
  }, [practice, pluginsLoaded, setup]);

  useEffect(() => {
    if (
      practice ||
      error ||
      writer.stopped ||
      pendingRouteRef.current ||
      !routeReady.current ||
      !pluginsLoaded ||
      !currentHash
    )
      return;
    if (location.hash === currentHash) {
      lastWrittenHash.current = currentHash;
      return;
    }
    const prev = parseHash(lastWrittenHash.current || location.hash);
    const next = parseHash(currentHash);
    const major =
      prev.kind !== "canonical" ||
      next.kind !== "canonical" ||
      prev.gameId !== next.gameId ||
      prev.profileId !== next.profileId ||
      prev.page !== next.page ||
      prev.subpath[0] !== next.subpath[0];
    lastWrittenHash.current = currentHash;
    if (major && prev.kind === "canonical") {
      history.pushState(history.state, "", currentHash);
    } else {
      history.replaceState(history.state, "", currentHash);
    }
  }, [practice, pluginsLoaded, currentHash]);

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
      notify(msg("无法记住侧栏偏好"));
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
      notify(msg("无法记住动效偏好"));
    }
  }
  const color = useColorMode(notify);
  useTrayStatus(pluginsLoaded ? managedEntries.length : null, language, color);
  const switchLabel = color.light ? msg("切换到深色模式") : msg("切换到浅色模式");
  const [rich, setRich] = useState(() => preference("ink-theme") !== "simple");
  function toggle(value: boolean) {
    setRich(value);
    try {
      localStorage.setItem("ink-theme", value ? "game" : "simple");
    } catch {
      notify(msg("无法记住外观偏好"));
    }
  }
  function resetUiPrefs() {
    toggle(true);
    changeRail("pinned");
    changeMotion("auto");
    notify(msg("已恢复默认界面设置"));
    color.change("system");
  }

  const backupButton = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<(() => void) | undefined>(undefined);
  const destination = useRef<Destination | undefined>(undefined);
  const onboarding = useOnboarding({
    languageRevision,
    profile: original,
    plugin,
    activePlugin: getRegisteredPlugin(gameId(original), { removedBuiltins }),
    online: online || webSyncAvailable(),
    notify,
    enter: enterPractice,
    exit: exitPractice,
    closeSearch: () => searchOpen(false),
  });

  function navigateLocal(pg: Workspace) {
    dismissHostModals();
    targeting(undefined);
    setSettingsTab("profile");
    setPage(pg);
    window.scrollTo(0, 0);
  }
  function go(pg: Workspace) {
    setGenericDrill(undefined);
    workspaceBridgeRef.current?.onExternalNavigate(pg);
    navigateLocal(pg);
  }
  function switchTo(next: Profile, add = false) {
    clearToast();
    pendingRouteRef.current = undefined;
    pendingRestoreViewRef.current = undefined;
    mutate((d) => {
      activate(d, next, add);
    });
    resetProfileViewState();
    go(startPage(next));
  }
  function restoreProfiles(profiles: Profile[]) {
    if (!profiles.length || writer.stopped) return;
    clearToast();
    pendingRouteRef.current = undefined;
    pendingRestoreViewRef.current = undefined;
    const fresh = setup && current.current === initial;
    mutate((draft) => {
      if (fresh) draft.profiles = [];
      for (const profile of profiles) activate(draft, profile, true);
      if (profiles.length > 1) activate(draft, profiles[0]);
    });
    resetProfileViewState();
    go(startPage(profiles[0]));
  }
  function personal() {
    const next = profilesFor(db, gameId(p)).find((x) => !x.demo);
    switchTo(next || { ...blank(msg("我的档案")), game: p.game }, !next);
  }
  function ensurePersonalPreserveTool() {
    const next = profilesFor(db, gameId(p)).find((x) => !x.demo);
    const chosen = next || { ...blank(msg("我的档案")), game: p.game };
    mutate((d) => {
      activate(d, chosen, !next);
    });
    dismissHostModals();
    targeting(undefined);
    searching("");
    setSettingsTab("profile");
    setPage(startPage(chosen));
    window.scrollTo(0, 0);
  }
  function detail(id: string) {
    searchOpen(false);
    if (p.game) setGenericFocus(id);
    else workspaceBridgeRef.current?.openDetail(id, "battle");
  }
  function edit(b?: Battle) {
    dismissHostModals();
    if (p.game) {
      if (!b && p.demo) personal();
      setGenericEditor(b ?? true);
    } else {
      workspaceBridgeRef.current?.openEditor(b);
    }
  }
  function openMedia(id?: string, time?: number) {
    go("media");
    if (id) targeting({ id, time, token: Date.now() });
  }
  function openRecordKind(kind: string, id?: string) {
    navigateLocal("battles");
    workspaceBridgeRef.current?.openRecordKind(kind, id);
  }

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
    else workspaceBridgeRef.current?.openImport(to);
  }, [practice, page, settingsTab]);

  function enterPractice(guide: Guide, step: Lesson, sameCourse: boolean) {
    if (!practice) {
      clearToast();
      prePracticeHash.current = location.hash;
      const y = window.scrollY;
      const savedGameId = currentGameId;
      const savedProfileId = p.id;
      const savedSnapshot = workspaceBridgeRef.current?.captureViewState?.();
      const trigger = (document.activeElement as HTMLElement | null)?.dataset
        .course;
      returnTo.current = () => {
        setPage(workspace);
        setSettingsTab(settingsTab);
        searching(search);
        targeting(target);
        if (savedSnapshot !== undefined) {
          pendingRestoreViewRef.current = {
            gameId: savedGameId,
            profileId: savedProfileId,
            snapshot: savedSnapshot,
          };
        }
        if (!destination.current) {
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
        }
      };
    }
    const { scene } = step;
    let next =
      practiceRef.current && sameCourse && guide === "app"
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
      if (firstPending) {
        targetHighlight = { id: clip.id, highlight: firstPending.id };
      }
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
    const pluginPage = activePlugin?.onboarding?.pageForScene?.(scene);
    const pg: Workspace = scene.startsWith("tab:")
      ? (scene as TabRoute)
      : pluginPage
        ? pluginPage
        : scene === "analysis" || scene === "matrix"
          ? "analysis"
          : ["battles", "cards", "drill"].includes(scene)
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
    navigateLocal(pg);
    searching("");
    if (sample.game) {
      pendingPracticeSceneRef.current = undefined;
      if (scene === "battle" || scene === "player") {
        setGenericFocus(sample.battles.find((b) => b.result === "lose")?.id);
      }
      if (scene === "editor") setGenericEditor(true);
    } else {
      pendingPracticeSceneRef.current = {
        profileId: sample.id,
        scene,
        guide,
        stepId: step.id,
      };
    }
    if (scene === "preferences") setSettingsTab("app");
    if (scene === "game-settings") setSettingsTab("game");
    if (scene === "plugin-settings") setSettingsTab("plugin");
    if (scene === "games") setGameOpen(true);
    if (scene === "profiles") swOpen(true);
    if (scene === "search") searchOpen(true);
    if (targetHighlight) {
      targeting({ ...targetHighlight, token: Date.now() });
    }
    if (step.id === "return") {
      const media = sample.media[0];
      targeting({ id: media.id, time: media.marks[0].time, token: Date.now() });
    }
  }

  function exitPractice(to?: Destination) {
    pendingPracticeSceneRef.current = undefined;
    if (to) pendingRestoreViewRef.current = undefined;
    destination.current = to;
    dismissHostModals();
    const restoreHash = prePracticeHash.current;
    prePracticeHash.current = undefined;
    if (restoreHash !== undefined) {
      lastWrittenHash.current = restoreHash;
      history.replaceState(history.state, "", restoreHash || "#");
    }
    setPracticeState(undefined);
    returnTo.current?.();
    returnTo.current = undefined;
  }

  const sorted = useMemo(() => sortRows(p.battles), [p.battles]);
  const a: Actions = {
    practice: !!practice,
    profile: p,
    rows: sorted,
    update,
    notify: practice ? () => {} : notify,
    detail,
    edit,
    drill: () => go("battles"),
    goto: (pg) => go(pg),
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
    Runtime && !practice && !error && !isMissingPlugin
      ? {
          current() {
            const v = current.current;
            if (writer.stopped || v.current !== p.id) return;
            return v.profiles.find((profile) => profile.id === v.current);
          },
          tabs: () =>
            plugin?.tabs?.map(({ id, label }) => ({ id, label })) ?? [],
          save: (fn) =>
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
                  fn(selected);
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
                if (to.coop) openRecordKind("coop", to.id);
                else detail(to.id!);
                break;
              case "coop":
                openRecordKind("coop");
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

  const term = search.trim().toLowerCase();
  const pluginSearchHits: SearchHit[] = find
    ? (activePlugin?.workspace?.search?.(p, term, {
        openDetail: (id, kind) => {
          if (kind && kind !== "battle") openRecordKind(kind, id);
          else detail(id);
        },
        openRecordKind,
      }) ??
        sorted
          .filter(
            (b) =>
              !term ||
              [
                b.title,
                b.stage,
                b.mode,
                b.weapon,
                b.source,
                day(b.time),
                clock(b.time),
                b.result === "win"
                  ? "胜 win"
                  : b.result === "lose"
                    ? "负 lose"
                    : "未定 other",
                b.notes,
                ...(b.tags ?? []),
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(term),
          )
          .map((b) => ({
            id: b.id,
            kind: "battle",
            title: b.title || b.stage || b.mode || msg("未命名对局"),
            subtitle: [b.stage, b.weapon].filter(Boolean).join(" · "),
            time: b.time,
            open: () => detail(b.id),
          })))
    : [];
  const battleHits = pluginSearchHits.filter((h) => h.kind === "battle");
  const otherHitsByKind = new Map<string, SearchHit[]>();
  for (const hit of pluginSearchHits) {
    if (hit.kind === "battle") continue;
    const list = otherHitsByKind.get(hit.kind);
    if (list) list.push(hit);
    else otherHitsByKind.set(hit.kind, [hit]);
  }
  const mediaHits = find
    ? p.media.filter((m) =>
        [m.name, m.notes, m.code].join(" ").toLowerCase().includes(term),
      )
    : [];
  const clipHits =
    find && term
      ? savedClips(p).filter(({ highlight }) =>
          matchesHighlight(highlight, term),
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

  const isEmpty = activePlugin?.data?.isEmptyProfile
    ? activePlugin.data.isEmptyProfile(p)
    : !p.battles.length && !p.media.length;

  const combinedArtCredits = (
    <>
      <GenericArtCredits />
      {listActivePlugins({ removedBuiltins }).map((mod) => {
        const ExtraCredits = mod.appearance?.artCredits;
        return ExtraCredits ? <ExtraCredits key={mod.manifest.id} /> : null;
      })}
    </>
  );

  if (!pluginsLoaded) {
    return (
      <main className="desk">
        <div className="panel" role="status">
          <p>{msg("正在加载已安装的插件…")}</p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="desk">
        <div role="alert" className="panel">
          <h1>{msg("本次变更未保存")}</h1>
          <p>{error}</p>
          <p>
            {msg("为防止覆盖其他窗口的修改，本窗口已暂停编辑。可先下载要保留的档案副本，再重新载入已保存的版本。")}
          </p>
          {db.profiles.map((profile) => {
            const name =
              profile.game?.name ??
              getRegisteredPlugin(gameId(profile))?.manifest.name ??
              gameId(profile);
            return (
              <button
                key={profile.id}
                className="btn"
                onClick={() =>
                  download(msg("未保存-{0}.json", profile.id), backup(profile))
                }
              >
                {msg("备份 {0} · {1} · {2} 条记录", profile.name, name, recordCount(profile))}
              </button>
            );
          })}
          <button
            className="btn primary"
            onClick={() => {
              history.replaceState(
                null,
                "",
                location.pathname + location.search,
              );
              window.location.reload();
            }}
          >
            {msg("重新载入已保存版本")}
          </button>
        </div>
      </main>
    );
  }

  const pluginManager = !practice && (
    <PluginManager
      getVault={() => current.current}
      entries={managedEntries}
      localServer={localServer}
      webMode={webMode}
      onCreateGame={setup ? () => setGameOpen(true) : undefined}
      mutateVault={setup ? () => {} : mutate}
      onInstalled={async (prepared) => {
        const { record } = prepared;
        const { activeModuleIds, errors } = await reloadDynamicPlugins(prepared);
        const requiresModule =
          record.manifest.apiVersion === 3 && record.manifest.runtime === "module";
        if ((requiresModule && !activeModuleIds.has(record.id)) || errors[record.id]) {
          throw new Error(
            errors[record.id]
              ? msg("插件挂载失败：{0}", serviceError(errors[record.id]))
              : msg("插件未能成功挂载"),
          );
        }
        if (!setup && record.source === "catalog" && isMissingPlugin && currentGameId === record.id) go("home");
      }}
      onRollback={async () => {
        await reloadDynamicPlugins();
      }}
      onRemove={handleRemovePlugin}
      notify={setup ? () => {} : notify}
    />
  );

  const softwareUpdate = supportsUpdates() && (
    <SoftwareUpdate
      installed={dynamicRecords.map((record) => record.manifest)}
      blocked={() => {
        if (practiceRef.current) return msg("请先退出临时练习，再更新软件。");
        if (writer.stopped || error) return msg("档案尚未保存，请先备份并处理保存错误。");
        if (writer.pending) return msg("正在保存档案，请稍后再试。");
        return "";
      }}
    />
  );

  if (setup) {
    return (
      <main className="pluginSetup" data-motion={motion}>
        <header>
          <div role="img" aria-label="Matchstamp" className="setupBrand" />
          <LanguageSelect notify={notify} />
          {import.meta.env.MODE === "client" && document.documentElement.dataset.desktop && <BrowserAccessButton />}
          {softwareUpdate}
          <button
            className="btn colorToggle"
            aria-label={switchLabel}
            onClick={() => color.change(color.light ? "dark" : "light")}
          >
            {color.light ? <Moon size={18} /> : <Sun size={18} />}
          </button>
        </header>
        <div className="setupTitle">
          <h1>{msg("选择游戏")}</h1>
          <BackupImport
            db={db}
            restoreProfiles={restoreProfiles}
            notify={notify}
            setup
          />
        </div>
        <p>
          {webMode
            ? msg("上传游戏插件，或直接创建自己的游戏。")
            : msg("下载游戏插件以使用专属功能，或直接创建自己的游戏。")}
        </p>
        {pluginManager}
        {toast && (
          <button className="toast" role="status" onClick={clearToast}>
            {toast}
          </button>
        )}
        <small>
          {import.meta.env.MODE === "client" && document.documentElement.dataset.desktop
            ? msg("插件和档案保存在桌面窗口中。要找回旧版档案，请从上方的「浏览器访问」复制本机链接，在原浏览器打开。")
            : msg("插件和档案保存在当前浏览器。同一地址的旧档案会自动迁移。浏览器可能自动清理站点数据，请定期备份档案。")}
        </small>
        {gameOpen && (
          <GamePicker
            p={p}
            db={db}
            createOnly
            close={dismissHostModals}
            choose={(profile) => {
              mutate((draft) => {
                draft.profiles = [profile];
                draft.current = profile.id;
              });
              dismissHostModals();
            }}
            rich={rich}
            toggle={toggle}
            change={() => {}}
            remove={() => {}}
          />
        )}
      </main>
    );
  }

  const themeClass = rich
    ? (activePlugin?.appearance?.themeClass ?? "game-mode")
    : "simple";
  const shellSkin = p.game?.style ?? activePlugin?.appearance?.skin ?? "arena";
  const headingText =
    isMissingPlugin && page !== "settings"
      ? msg("缺少插件")
      : page === "plugin"
        ? activeTab?.label
        : pageLabel(page, moduleTabs);

  const genericFocused = p.game
    ? sorted.find((b) => b.id === genericFocus)
    : undefined;

  const shell = (
    <div
      ref={watchLanguage}
      className={"shell " + themeClass}
      data-skin={shellSkin}
      data-rail={rail}
      data-motion={motion}
      data-practice={practice ? "" : undefined}
    >
      <aside className="rail">
        <div className="logo" role="img" aria-label="Matchstamp">
          <i className="brandMark" aria-hidden="true" />
        </div>
        <GameButton
          p={p}
          show={() => setGameOpen(true)}
          missing={isMissingPlugin}
        />
        <nav ref={navigation} aria-label={msg("工作区")}>
          {navigationItems(moduleTabs, plugin?.tabs).map(
            ({ page: pg, guide, label, Icon, hint }) => (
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
            ),
          )}
        </nav>
        <div className="railBottom">
          <div className="local" aria-live="polite" title={saveState}>
            <ShieldCheck size={16} />
            <span>{practice ? msg("临时练习") : saveState}</span>
          </div>
          <button
            className="profile"
            title={p.name}
            aria-label={msg("切换档案 {0}", p.name)}
            onClick={() => swOpen(true)}
          >
            <i>{p.name[0]}</i>
            <span>
              {p.name}
              <small>{msg("{0} 条记录", recordCount(p))}</small>
            </span>
            <ChevronDown size={16} />
          </button>
          <div className="railControls">
            {rail !== "floating" && (
              <button
                className="railPrimary"
                aria-label={rail === "compact" ? msg("展开侧栏") : msg("收起侧栏")}
                title={rail === "compact" ? msg("展开侧栏") : msg("收起侧栏")}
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
                aria-label={rail === "floating" ? msg("固定侧栏") : msg("取消固定")}
                title={rail === "floating" ? msg("固定侧栏") : msg("取消固定")}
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
          <h1 tabIndex={-1}>{headingText}</h1>
          {(!practice || onboarding.helpLesson) && (
            <PageHelp
              languageRevision={languageRevision}
              page={page}
              gameId={currentGameId}
              tabId={activeTab?.id}
              onPracticeChange={onboarding.helpLesson}
            />
          )}
          {!isMissingPlugin && p.demo && (
            <button
              className="demo"
              title={msg("正在浏览独立的演示档案，点击切换至个人档案")}
              onClick={personal}
            >
              <FlaskConical size={14} />
              {msg("退出演示")}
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
          {!isMissingPlugin && (
            <>
              <button
                title={msg("全局搜索")}
                aria-label={msg("搜索对局和素材")}
                className="btn search"
                aria-keyshortcuts="Control+k Meta+k"
                onClick={() => searchOpen(true)}
              >
                <Search size={16} />
                <span>{msg("搜索对局、素材")}</span>
                <kbd aria-hidden="true">Ctrl K</kbd>
              </button>
              <button
                data-guide="manual"
                className={Surface ? "btn" : "btn primary"}
                onClick={() => edit()}
              >
                <FilePlus2 size={16} />
                {msg("手记一局")}
              </button>
              <span ref={setToolbarSlot} style={{ display: "contents" }} />
            </>
          )}
          <button
            className="compactSwitch"
            aria-label={msg("档案")}
            title={msg("档案")}
            onClick={() => swOpen(true)}
          >
            <UsersRound size={18} aria-hidden="true" />
            <span>{msg("档案")}</span>
          </button>
        </header>
        {Runtime && runtimeHost && (
          <Suspense fallback={null}>
            <Runtime
              key={JSON.stringify([p.id, currentGameId])}
              host={runtimeHost}
              slot={runtimeSlot}
              profile={p.name}
              manage={() => manageAi()}
              saved={() => notify(msg("AI 建议已保存到「复盘」"))}
            />
          </Suspense>
        )}
        {!isMissingPlugin &&
          page === "home" &&
          (p.demo || isEmpty) &&
          onboarding.welcome}
        {p.demo &&
          page !== "home" &&
          page !== "media" &&
          page !== "settings" && (
            <div className="demoNote">
              <FlaskConical size={15} />
              {msg("演示档案中的记录仅供体验。保存个人记录前，请先退出演示。")}
            </div>
          )}
        <div ref={setBannerSlot} style={{ display: "contents" }} />
        {Surface && !isMissingPlugin && (
          <Surface
            key={`${currentGameId}:${practice ? "p" : "l"}`}
            profile={p}
            page={page}
            practice={!!practice}
            online={online}
            visit={visit}
            searchOpen={find}
            pageSlot={pageSlot}
            toolbarSlot={toolbarSlot}
            bannerSlot={bannerSlot}
            notesSlot={notesSlot}
            update={update}
            notify={notify}
            notifySpecial={notifySpecial}
            navigate={navigateLocal}
            openMedia={openMedia}
            openHighlight={a.openHighlight}
            ensurePersonal={ensurePersonalPreserveTool}
            dismissHostModals={dismissHostModals}
            registerBridge={registerBridge}
            onRouteStateChange={setWorkspaceRoute}
            onSyncStateChange={handleSyncStateChange}
          />
        )}
        {Surface && !isMissingPlugin && (
          <div ref={setPageSlot} style={{ display: "contents" }} />
        )}
        {(isMissingPlugin ||
          !Surface ||
          page === "media" ||
          page === "settings" ||
          page === "plugin" ||
          page === "notes") && (
          <div
            key={`${p.id}:${workspace}:${visit}`}
            className="pageStage"
          >
          {isMissingPlugin && page !== "settings" ? (
            <MissingPluginView
              gameId={currentGameId}
              profiles={profilesFor(vault, currentGameId)}
              onBackup={(profile) =>
                download("Matchstamp-" + profile.id + ".json", backup(profile))
              }
              onOpenManager={() => manageAi("plugins")}
              onSwitchGame={() => setGameOpen(true)}
            />
          ) : (
            <>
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
              {page === "home" && !!shortcuts?.length && (
                <PluginShortcuts tabs={shortcuts} open={openTab} />
              )}
              {page === "notes" && <HighlightNotes {...a} />}
              {page === "notes" && (
                <ReviewList
                  {...a}
                  open={(review) => {
                    if (review.target === "media") {
                      openMedia(review.targetId, review.time);
                    } else if (review.target === "battle") {
                      detail(review.targetId);
                    } else {
                      openRecordKind(review.target, review.targetId);
                    }
                  }}
                />
              )}
              {!Surface &&
                page !== "media" &&
                page !== "settings" &&
                page !== "plugin" && (
                  <Generic
                    key={page}
                    {...a}
                    drilled={page === "battles" ? genericDrill : undefined}
                    clearDrill={() => setGenericDrill(undefined)}
                    page={
                      (Object.hasOwn(pages, page) ? page : "home") as
                        | "home"
                        | "battles"
                        | "analysis"
                        | "notes"
                    }
                  />
                )}
              {Surface && page === "notes" && (
                <div ref={setNotesSlot} style={{ display: "contents" }} />
              )}
              {page === "media" && (
                <MediaLibrary
                  {...a}
                  target={target}
                  openRecordKind={openRecordKind}
                  scopes={(practice
                    ? [p]
                    : [...db.profiles].sort(
                        (x, y) =>
                          Number(db.lastProfiles?.[gameId(y)] === y.id) -
                          Number(db.lastProfiles?.[gameId(x)] === x.id),
                      )
                  ).map((x) => {
                    const id = gameId(x);
                    return {
                      id: x.id,
                      name: x.name,
                      game: id,
                      gameName:
                        x.game?.name ??
                        getRegisteredPlugin(id, { removedBuiltins })?.manifest
                          .name ??
                        id,
                    };
                  })}
                  switchProfile={(id) => {
                    const next = db.profiles.find((x) => x.id === id);
                    if (practice || !next || next.id === p.id) return;
                    switchTo(next);
                    setPage("media");
                    targeting({ id: "", highlight: "", token: Date.now() });
                  }}
                />
              )}
              {page === "settings" && (
                <>
                  <SettingsNav
                    tab={settingsTab}
                    change={setSettingsTab}
                    showPlugins={showPlugins}
                  />
                  {settingsTab === "app" ? (
                    <AppSettings
                      notify={notify}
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
                      artCredits={combinedArtCredits}
                      missingRuntimePlugin={localServer && isMissingPlugin}
                      runtime={
                        !practice &&
                        !error &&
                        runtimeHost && (
                          <div className="runtimeSettings" ref={setRuntimeSlot} />
                        )
                      }
                      pluginManager={pluginManager}
                      softwareUpdate={softwareUpdate}
                    />
                  ) : settingsTab === "plugin" && showPlugins ? (
                    <PluginSettings
                      db={db}
                      profile={p}
                      plugin={plugin}
                      catalog={sandboxCatalog}
                      guide={onboarding.gameGuide}
                      practice={!!practice}
                      mutate={mutate}
                      open={openTab}
                    />
                  ) : settingsTab === "game" ? (
                    isMissingPlugin ? (
                      <MissingPluginView
                        gameId={currentGameId}
                        profiles={profilesFor(vault, currentGameId)}
                        onBackup={(profile) =>
                          download(
                            "Matchstamp-" + profile.id + ".json",
                            backup(profile),
                          )
                        }
                        onOpenManager={() => manageAi("plugins")}
                        onSwitchGame={() => setGameOpen(true)}
                      />
                    ) : (
                      <GameSettings
                        db={db}
                        profile={p}
                        guide={p.game ? null : onboarding.gameGuide}
                        edit={() => setGameOpen("edit")}
                        choose={switchTo}
                        rich={rich}
                        online={online}
                        notify={notify}
                        practice={!!practice}
                        workspaceApi={workspaceBridgeRef.current}
                      />
                    )
                  ) : (
                    <ProfileSettings
                      db={db}
                      p={p}
                      missingPlugin={isMissingPlugin}
                      update={update}
                      notify={notify}
                      backupButton={backupButton}
                      manage={() => swOpen(true)}
                      restoreProfiles={restoreProfiles}
                      hasCopy={migrationCopies.has(p.id)}
                      removeCopy={() =>
                        setMigrationCopies((previous) => {
                          const next = new Set(previous);
                          next.delete(p.id);
                          return next;
                        })
                      }
                      workspaceApi={workspaceBridgeRef.current}
                      practice={!!practice}
                      resetDemo={() => {
                        const resetFn = activePlugin?.data?.resetDemoProfile;
                        if (!resetFn) return;
                        if (
                          !confirm(
                            msg("恢复最新的完整演示数据？当前演示档案中的手动修改将被清空。"),
                          )
                        )
                          return;
                        mutate((d) => {
                          const i = d.profiles.findIndex((x) => x.id === p.id);
                          if (i >= 0) d.profiles[i] = resetFn(p) as Profile;
                        });
                        workspaceBridgeRef.current?.resetViewState();
                        notify(msg("演示数据已更新"));
                      }}
                    />
                  )}
                </>
              )}
            </>
          )}
          </div>
        )}
      </main>
      {onboarding.coach}
      {gameOpen && (
        <GamePicker
          editCurrent={gameOpen === "edit"}
          builtinInstalled={builtinAvailable}
          missingPluginIds={missingPluginIds}
          p={p}
          db={db}
          close={dismissHostModals}
          choose={switchTo}
          rich={rich}
          toggle={toggle}
          change={(g) => {
            mutate((d) => renameGame(d, g.id, g.name, g.style, g.cover));
            dismissHostModals();
          }}
          remove={(g, list) => {
            if (
              !confirm(
                msg("删除游戏「{0}」及其 {1} 个档案和全部记录？此操作不可撤销。", g.name, list.length),
              )
            )
              return;
            mutate((d) => {
              const ids = new Set(list.map((x) => x.id));
              d.profiles = d.profiles.filter((x) => !ids.has(x.id));
              if (d.lastProfiles) delete d.lastProfiles[g.id];
              if (d.plugins) delete d.plugins[g.id];
              if (ids.has(d.current)) d.current = d.profiles[0].id;
            });
            for (const item of list) {
              forgetProfileCredentials(item.id);
              for (const m of item.media) {
                void forgetMedia(item.id, m.id).catch(() => {});
              }
            }
            dismissHostModals();
          }}
        />
      )}
      {p.game && (genericFocused || genericEditor) && (
        <GenericEditor
          defaults={defaults(db, p, plugin)}
          key={
            genericFocused?.id ||
            (typeof genericEditor === "object" ? genericEditor.id : undefined) ||
            "new"
          }
          {...a}
          battle={
            genericFocused ||
            (typeof genericEditor === "object" ? genericEditor : undefined)
          }
          close={dismissHostModals}
        />
      )}
      {find && (
        <Modal title={msg("搜索当前档案")} close={() => searchOpen(false)}>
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
                aria-label={msg("搜索当前档案")}
                value={search}
                placeholder={msg("日期、角色、场地、笔记、高光或回放码")}
                onChange={(e) => searching(e.target.value)}
              />
            </label>
            <div className="findHits">
              {!!clipHits.length && <h3>{msg("高光片段 · {0}", clipHits.length)}</h3>}
              {clipHits.slice(0, 20).map(({ media, highlight }) => (
                <button
                  key={highlight.id}
                  className="item"
                  onClick={() => a.openHighlight(media.id, highlight.id)}
                >
                  <Clapperboard size={16} />
                  {highlight.title}　{duration(highlight.start)} –{" "}
                  {duration(highlight.end)}　{media.name}
                </button>
              ))}
              <h3>{msg("素材与书签 · {0}", mediaHits.length + markHits.length)}</h3>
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
                disabled={!battleHits.length}
                onClick={() => {
                  searchOpen(false);
                  if (workspaceBridgeRef.current?.drill) {
                    workspaceBridgeRef.current.drill(
                      battleHits.map((h) => h.id),
                      msg("搜索结果"),
                    );
                  } else {
                    setGenericDrill({
                      ids: new Set(battleHits.map((h) => h.id)),
                    });
                    navigateLocal("battles");
                  }
                }}
              >
                {msg("全部 {0} 场对局", battleHits.length)} <ArrowRight size={15} />
              </button>
              {battleHits.slice(0, 40).map((hit) => (
                <button
                  key={hit.kind + ":" + hit.id}
                  className="item findMatch"
                  onClick={hit.open}
                >
                  {hit.leading}
                  <span>
                    <b>{hit.title}</b>
                    <small>
                      {[day(hit.time), clock(hit.time), hit.subtitle]
                        .filter(Boolean)
                        .join("　")}
                    </small>
                  </span>
                  {hit.trailing}
                </button>
              ))}
              {[...otherHitsByKind.entries()].map(([kind, list]) => {
                const label =
                  activePlugin?.workspace?.recordKinds?.find(
                    (k) => k.id === kind,
                  )?.label ?? kind;
                return (
                  <div key={kind} style={{ display: "contents" }}>
                    <h3>
                      {label} · {list.length}
                    </h3>
                    {list.slice(0, 40).map((hit) => (
                      <button
                        key={hit.kind + ":" + hit.id}
                        className="item"
                        onClick={hit.open}
                      >
                        <span>
                          <b>{hit.title}</b>
                          <small>
                            {[day(hit.time), clock(hit.time), hit.subtitle]
                              .filter(Boolean)
                              .join("　")}
                          </small>
                        </span>
                      </button>
                    ))}
                  </div>
                );
              })}
              {!pluginSearchHits.length &&
                !mediaHits.length &&
                !clipHits.length &&
                !markHits.length && (
                  <p className="findEmpty">
                    <CircleHelp size={24} />
                    {term
                      ? msg("当前档案中没有匹配项，换个关键词试试。")
                      : msg("这个档案还没有记录。")}
                  </p>
                )}
            </div>
            <small className="findHint">
              <kbd>↑</kbd> <kbd>↓</kbd> {msg("选择")} <kbd>Enter</kbd> {msg("打开")} <kbd>Esc</kbd> {msg("关闭")}
            </small>
          </div>
        </Modal>
      )}
      {sw && (
        <Modal title={msg("本地档案")} close={() => swOpen(false)}>
          <h3>
            {isMissingPlugin && !p.game
              ? currentGameId
              : p.game?.name || activePlugin?.manifest.name || currentGameId}
          </h3>
          {profilesFor(db, gameId(p)).map((x) => (
            <div key={x.id} className="row between">
              <button
                className="btn"
                data-guide={p.id === x.id ? "active-profile" : undefined}
                onClick={() =>
                  practice && p.id === x.id ? swOpen(false) : switchTo(x)
                }
              >
                {msg("{0} · {1} 条记录", x.name, recordCount(x))} {x.id === p.id ? "✓" : ""}
              </button>
              {x.id !== p.id && !x.demo && (
                <button
                  className="danger"
                  onClick={() => {
                    if (
                      confirm(
                        msg(
                          "永久删除档案 {0} 的 {1} 条记录、{2} 条素材关联及全部修订？",
                          x.name,
                          recordCount(x),
                          x.media.length,
                        ) +
                          (webSyncAvailable()
                            ? msg("此档案的加密社区凭证也将删除。")
                            : "") +
                          msg("原片不会删除。"),
                      )
                    ) {
                      mutate(
                        (d) => {
                          d.profiles = d.profiles.filter((i) => i.id !== x.id);
                          removeProfileDefaults(d, x);
                        },
                        () => {
                          if (webSyncAvailable())
                            void forgetProfileCredentials(x.id).catch(() =>
                              notify(
                                msg("未能删除此档案的加密社区凭证，请检查浏览器存储权限"),
                              ),
                            );
                          x.media.forEach(
                            (m) =>
                              void forgetMedia(x.id, m.id).catch(() =>
                                notify(msg("文件授权缓存未清理")),
                              ),
                          );
                        },
                      );
                    }
                  }}
                >
                  {msg("删除")}
                </button>
              )}
            </div>
          ))}
          {!isMissingPlugin && (
            <button
              className="btn primary"
              onClick={() => {
                const n = prompt(msg("新档案名称"))?.trim();
                if (n)
                  switchTo(
                    p.game ? { ...blank(n), game: p.game } : blank(n),
                    true,
                  );
              }}
            >
              {msg("创建档案")}
            </button>
          )}
        </Modal>
      )}
      {toast &&
        (savedBatch ? (
          !practice &&
          savedBatch.gameId === currentGameId &&
          savedBatch.profileId === p.id &&
          p.batches.some(
            (b) => b.id === savedBatch.id && !b.message?.startsWith("已撤销"),
          ) && (
            <div className="toast import-toast">
              <span role="status">{toast}</span>
              <button
                onClick={() => {
                  const batchId = savedBatch.id;
                  clearToast();
                  workspaceBridgeRef.current?.openBatch(batchId);
                }}
              >
                {msg("查看本批对局")} <ArrowRight size={15} />
              </button>
              <button
                aria-label={msg("关闭导入提示")}
                onClick={clearToast}
              >
                <X size={16} />
              </button>
            </div>
          )
        ) : savedNotice ? (
          !practice &&
          savedNotice.gameId === currentGameId &&
          savedNotice.profileId === p.id && (
            <div className="toast import-toast">
              <span role="status">{toast}</span>
              <button
                onClick={() => {
                  const notice = savedNotice;
                  clearToast();
                  openRecordKind(notice.kind);
                }}
              >
                {msg(
                  "查看{0}记录",
                  recordKinds?.find((kind) => kind.id === savedNotice.kind)?.label,
                )}{" "}
                <ArrowRight size={15} />
              </button>
              <button
                aria-label={msg("关闭导入提示")}
                onClick={clearToast}
              >
                <X size={16} />
              </button>
            </div>
          )
        ) : (
          <button className="toast" role="status" onClick={clearToast}>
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

function StartupError({ error }: { error: unknown }) {
  useAppLanguage();
  const [notice, setNotice] = useState("");
  return (
    <main className="pluginSetup">
      <header>
        <div role="img" aria-label="Matchstamp" className="setupBrand" />
        <LanguageSelect notify={setNotice} />
        {supportsUpdates() && <SoftwareUpdate blocked={() => ""} />}
      </header>
      <h1>{msg("无法打开本地档案")}</h1>
      <p role="alert">
        {msg("{0} 已暂停写入，请保留此浏览器的站点数据。", storageError(error))}
      </p>
      <button
        type="button"
        className="btn primary"
        onClick={() => location.reload()}
      >
        {msg("重新载入")}
      </button>
      {notice && <button className="toast" role="status" onClick={() => setNotice("")}>{notice}</button>}
    </main>
  );
}

readVault()
  .then(({ vault: v, copies }) => {
    setRemovedBuiltins(v?.pluginState?.removedBuiltins ?? []);
    const loaded = v ? upgradeVault(v) : normalizeVaultView(newVault());
    const firstRun = !v && !getRegisteredPlugin(defaultGameId);
    root.render(<App initial={loaded} firstRun={firstRun} copies={copies} />);
  })
  .catch((error) => root.render(<StartupError error={error} />));

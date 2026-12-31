import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { coopUploadCoverage } from "./coopImport";
import type { Battle, CoopShift } from "../../../sdk/compat";
import {
  readCommunity,
  recentUploads,
  recentCoopUploads,
  statConfig,
  uploadCoverage,
} from "./communitySync";

export type AutoSyncInterval = 5 | 10 | 30;

export type AutoSyncPrefs = {
  enabled: boolean;
  intervalMin: AutoSyncInterval;
};

export const DEFAULT_AUTO_SYNC_PREFS: AutoSyncPrefs = {
  enabled: true,
  intervalMin: 10,
};

const AUTO_SYNC_STORAGE_KEY = "matchreel-auto-sync";
const VALID_INTERVALS = new Set<number>([5, 10, 30]);

function sanitizePrefs(raw: unknown): AutoSyncPrefs {
  if (typeof raw !== "object" || raw === null)
    return { ...DEFAULT_AUTO_SYNC_PREFS };
  const rec = raw as Record<string, unknown>;
  const enabled =
    typeof rec.enabled === "boolean"
      ? rec.enabled
      : DEFAULT_AUTO_SYNC_PREFS.enabled;
  const intervalMin =
    typeof rec.intervalMin === "number" && VALID_INTERVALS.has(rec.intervalMin)
      ? (rec.intervalMin as AutoSyncInterval)
      : DEFAULT_AUTO_SYNC_PREFS.intervalMin;
  return { enabled, intervalMin };
}

export function loadAutoSyncPrefs(): AutoSyncPrefs {
  try {
    const raw = globalThis.localStorage?.getItem(AUTO_SYNC_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUTO_SYNC_PREFS };
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_AUTO_SYNC_PREFS };
  }
}

export function saveAutoSyncPrefs(prefs: AutoSyncPrefs): void {
  try {
    globalThis.localStorage?.setItem(
      AUTO_SYNC_STORAGE_KEY,
      JSON.stringify(sanitizePrefs(prefs)),
    );
  } catch {
    // Ignore storage unavailable or quota errors.
  }
}

export type AutoSyncState = {
  configured: boolean;
  username: string;
  total: number;
  known: number;
  unmatched: number;
  coopUnmatched: number;
  checkedAt: number | null;
  checking: boolean;
  error: string;
};

export function computeAutoSyncCoverage(
  ids: Set<string> | null,
  battles: Battle[],
) {
  if (!ids) return { total: 0, known: 0, unmatched: 0 };
  return uploadCoverage(ids, battles);
}

export type AutoSyncCheckDeps = {
  getConfig?: (
    signal: AbortSignal,
  ) => Promise<{ configured: boolean; username: string }>;
  getUploads?: (signal: AbortSignal) => Promise<Set<string>>;
  getCoopUploads?: (signal: AbortSignal) => Promise<Set<string>>;
};

export type AutoSyncCheckResult = {
  configured: boolean;
  username: string;
  ids: Set<string> | null;
  coopIds: Set<string> | null;
  error: string;
  coverage: { total: number; known: number; unmatched: number };
  checkedAt: number;
};

// Always check /__matchstamp/stat-config first; only touch /__matchstamp/read
// when the local server confirms a local stat.ink key is configured.
export async function runAutoSyncCheck(
  signal: AbortSignal,
  battles: Battle[],
  deps?: AutoSyncCheckDeps,
): Promise<AutoSyncCheckResult> {
  const getConfig = deps?.getConfig ?? statConfig;
  const config = await getConfig(signal);
  const get = (path: string) =>
    readCommunity("stat.ink", path, { local: true }, signal);
  const errors: string[] = [];
  async function read(kind: string, request: () => Promise<Set<string>>) {
    if (!config.configured) return null;
    try {
      return await request();
    } catch {
      signal.throwIfAborted();
      errors.push(kind + "检查失败");
      return null;
    }
  }
  const ids = await read(
    "对战",
    () => deps?.getUploads?.(signal) ?? recentUploads(get),
  );
  const coopIds = await read(
    "打工",
    () => deps?.getCoopUploads?.(signal) ?? recentCoopUploads(get),
  );
  return {
    ...config,
    ids,
    coopIds,
    error: errors.join(" · "),
    coverage: computeAutoSyncCoverage(ids, battles),
    checkedAt: Date.now(),
  };
}

export type UseAutoSyncOptions = {
  online: boolean;
  active: boolean;
  paused: boolean;
  battles: Battle[];
  coops?: CoopShift[];
  profileId?: string;
  prefs: AutoSyncPrefs;
};

export type UseAutoSyncReturn = AutoSyncState & {
  checkNow: () => void;
  dismissed: boolean;
  dismiss: () => void;
};

type MetaState = {
  configured: boolean;
  username: string;
  checkedAt: number | null;
  checking: boolean;
  error: string;
};

const IDLE_META: MetaState = {
  configured: false,
  username: "",
  checkedAt: null,
  checking: false,
  error: "",
};

export function useAutoSync({
  online,
  active,
  paused,
  battles,
  coops,
  profileId,
  prefs,
}: UseAutoSyncOptions): UseAutoSyncReturn {
  const [meta, setMeta] = useState<MetaState>(IDLE_META);
  const [idsVersion, setIdsVersion] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [visible, setVisible] = useState(() =>
    typeof document === "undefined"
      ? true
      : document.visibilityState !== "hidden",
  );

  const coopIds = useRef<Set<string> | null>(null);
  const battlesRef = useRef(battles);
  battlesRef.current = battles;
  const idsRef = useRef<Set<string> | null>(null);
  const checkedAtRef = useRef<number | null>(null);
  const checkingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastUnmatchedRef = useRef(0);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => {
      setVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const abortInFlight = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    checkingRef.current = false;
  }, []);

  const performCheck = useCallback(
    async (manual: boolean) => {
      if (!online || !active || paused || checkingRef.current) return;
      if (!manual && !visible) return;
      const controller = new AbortController();
      abortRef.current = controller;
      checkingRef.current = true;
      setMeta((prev) => ({ ...prev, checking: true, error: "" }));
      if (manual) setDismissed(false);
      try {
        const signal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(15000),
        ]);
        const result = await runAutoSyncCheck(signal, battlesRef.current);
        if (controller.signal.aborted) return;
        idsRef.current = result.ids;
        coopIds.current = result.coopIds;
        checkedAtRef.current = result.checkedAt;
        setIdsVersion((v) => v + 1);
        setMeta({
          configured: result.configured,
          username: result.username,
          checkedAt: result.checkedAt,
          checking: false,
          error: result.error,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : "自动检查失败";
        setMeta((prev) => ({
          ...prev,
          checking: false,
          error: message,
        }));
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          checkingRef.current = false;
        }
      }
    },
    [online, active, paused, visible],
  );

  // Clear cached state when leaving local online mode or active profile.
  useEffect(() => {
    abortInFlight();
    coopIds.current = null;
    idsRef.current = null;
    checkedAtRef.current = null;
    lastUnmatchedRef.current = 0;
    setIdsVersion((v) => v + 1);
    setMeta(IDLE_META);
    setDismissed(false);
  }, [online, active, profileId, abortInFlight]);

  // Abort any in-flight check immediately when paused or hidden so we never
  // contend with manual sync over communityServer.ts's readingStat lock.
  useEffect(() => {
    if (!paused && visible) return;
    abortInFlight();
    setMeta((prev) => (prev.checking ? { ...prev, checking: false } : prev));
  }, [paused, visible, abortInFlight]);

  // Schedule foreground polling when enabled and active.
  useEffect(() => {
    if (!online || !active || paused || !visible || !prefs.enabled) return;
    const intervalMs = prefs.intervalMin * 60_000;
    const last = checkedAtRef.current;
    if (last === null || Date.now() - last >= intervalMs) {
      void performCheck(false);
    }
    const timer = setInterval(() => {
      void performCheck(false);
    }, intervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [
    online,
    active,
    profileId,
    paused,
    visible,
    prefs.enabled,
    prefs.intervalMin,
    performCheck,
  ]);

  // Abort on unmount.
  useEffect(() => () => abortInFlight(), [abortInFlight]);

  const coverage = useMemo(
    () => computeAutoSyncCoverage(idsRef.current, battles),
    [battles, idsVersion],
  );

  const coopUnmatched = useMemo(
    () => coopUploadCoverage(coopIds.current, coops ?? []).unmatched,
    [coops, idsVersion],
  );
  useEffect(() => {
    const total = coverage.unmatched + coopUnmatched;
    if (!total || total > lastUnmatchedRef.current) setDismissed(false);
    lastUnmatchedRef.current = total;
  }, [coverage.unmatched, coopUnmatched]);

  const checkNow = useCallback(() => {
    void performCheck(true);
  }, [performCheck]);

  const dismiss = useCallback(() => {
    setDismissed(true);
  }, []);

  return useMemo(
    () => ({
      configured: meta.configured,
      username: meta.username,
      total: coverage.total,
      known: coverage.known,
      unmatched: coverage.unmatched,
      coopUnmatched,
      checkedAt: meta.checkedAt,
      checking: meta.checking,
      error: meta.error,
      checkNow,
      dismissed,
      dismiss,
    }),
    [
      meta.configured,
      meta.username,
      coverage.total,
      coverage.known,
      coverage.unmatched,
      coopUnmatched,
      meta.checkedAt,
      meta.checking,
      meta.error,
      checkNow,
      dismissed,
      dismiss,
    ],
  );
}

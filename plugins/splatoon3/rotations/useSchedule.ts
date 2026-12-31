import { msg } from "../i18n";
import { useEffect, useState } from "react";
import { cacheKey, type Snapshot } from "./cache";
import { canReadSchedule, scheduleCache } from "./client";

export function useSchedule(practice?: Snapshot) {
  const [state, setState] = useState(scheduleCache.current);
  const [now, tick] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [fileError, setFileError] = useState("");
  const [revision, check] = useState(0);
  useEffect(() => {
    if (practice) return;
    let active = true;
    let timer: number;
    function sync() {
      if (!active) return;
      window.clearTimeout(timer);
      if (document.hidden) return;
      const time = Date.now(),
        current = scheduleCache.current();
      tick(time);
      setOffline(!navigator.onLine);
      setState(current);
      if (canReadSchedule && navigator.onLine && time >= current.retry) {
        setBusy(true);
        void scheduleCache.refresh().then(sync);
        return;
      }
      setBusy(false);
      let next = time + (60_000 - (time % 60_000));
      if (current.retry > time) next = Math.min(next, current.retry);
      for (const slot of current.snapshot?.slots ?? []) {
        if (slot.start > time) next = Math.min(next, slot.start);
        if (slot.end > time) next = Math.min(next, slot.end);
      }
      timer = window.setTimeout(sync, Math.max(1, next - Date.now()));
    }
    function changed(event: StorageEvent) {
      if (event.key === cacheKey) sync();
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("storage", changed);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener("storage", changed);
    };
  }, [practice, revision]);
  async function restore(file: File) {
    if (practice || canReadSchedule) return;
    try {
      if (file.size > 1024 * 1024) throw Error();
      const data = JSON.parse(await file.text());
      if (data.format !== "Matchstamp-schedules-v1") throw Error();
      scheduleCache.restore(data.snapshot);
      setFileError("");
      check((n) => n + 1);
    } catch {
      setFileError(
        msg(
          "无法读取这份排班。请使用 Matchstamp 导出的有效文件，且不能早于已有缓存。",
        ),
      );
    }
  }
  if (practice) {
    return {
      now: practice.updated,
      snapshot: practice,
      retry: 0,
      error: undefined,
      failures: 0,
      busy: false,
      offline: false,
      fileError: "",
      restore,
    };
  }
  return {
    now,
    ...state,
    busy,
    offline,
    fileError,
    restore,
  };
}

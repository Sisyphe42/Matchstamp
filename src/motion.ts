export type MotionPref = "auto" | "on" | "off";

export const MOTION_KEY = "matchreel-motion";

const VALID_MOTION_PREFS = new Set<MotionPref>(["auto", "on", "off"]);

export function loadMotionPref(): MotionPref {
  try {
    const raw = globalThis.localStorage?.getItem(MOTION_KEY);
    if (raw && VALID_MOTION_PREFS.has(raw as MotionPref)) {
      return raw as MotionPref;
    }
    return "auto";
  } catch {
    return "auto";
  }
}

export function saveMotionPref(pref: MotionPref): void {
  try {
    globalThis.localStorage?.setItem(MOTION_KEY, pref);
  } catch {
    // Ignore storage failures (private mode, blocked storage, quota exceeded).
  }
}

export function prefersReducedMotion(): boolean {
  try {
    return (
      globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ??
      false
    );
  } catch {
    return false;
  }
}

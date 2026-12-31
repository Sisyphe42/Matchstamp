import { msg } from "../i18n";
import { type Battle, duration } from "../../../sdk/compat";
import { weaponKit } from "./weaponKits";

export function specialWeapon(b: Battle) {
  const me = b.players?.flat().find((p) => p.me);
  return weaponKit(b.weapon, me?.sub, me?.special)?.special ?? "";
}

export function scoreOption(b: Battle, includeThird = true) {
  if (b.ours == null || b.theirs == null) return "";
  const scores = [b.ours, b.theirs];
  if (includeThird && b.third != null) scores.push(b.third);
  return scores.map((n) => n + (b.scoreUnit ?? "")).join(" : ");
}

export const margins = [0, 5, 10, 15, 30, 60];
export const defaultMargin = 15;

export function durationOption(seconds: number, margin = defaultMargin) {
  return margin ? seconds + "±" + margin : String(seconds);
}

// Saved views created before range selection contain just the second count.
export function readDuration(option: string) {
  const match = /^(\d+)(?:±(\d+))?$/.exec(option);
  if (!match) return;
  const seconds = Number(match[1]);
  const margin = Number(match[2] ?? 0);
  if (!Number.isSafeInteger(seconds) || !margins.includes(margin)) return;
  const from = Math.max(0, seconds - margin);
  const to = seconds + margin;
  return { seconds, margin, from, to };
}

export function durationLabel(seconds: number, margin = defaultMargin) {
  return margin
    ? msg(
        "{0} 至 {1}",
        duration(Math.max(0, seconds - margin)),
        duration(seconds + margin),
      )
    : duration(seconds);
}

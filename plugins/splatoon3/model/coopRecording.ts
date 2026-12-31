import type { CoopShift, Profile } from "../../../sdk/compat";

export function kingNames(king?: string): readonly string[] {
  if (!king?.trim()) return [];
  return /头目联合|triumvirate/i.test(king) ? ["横纲", "辰龙", "巨颚"] : [king];
}

export function recordedHealth(shift: CoopShift) {
  const hp = shift.recording?.kingHp;
  if (!hp) return [];
  return kingNames(shift.king).flatMap((name) =>
    Object.hasOwn(hp, name) ? [{ name, percent: hp[name] }] : [],
  );
}

export function shiftsByVideo(shifts: CoopShift[] = []) {
  const linked = new Map<string, CoopShift[]>();
  for (const shift of shifts) {
    const id = shift.recording?.mediaId;
    if (!id) continue;
    const group = linked.get(id);
    if (group) group.push(shift);
    else linked.set(id, [shift]);
  }
  return linked;
}

export function detachRecording(profile: Profile, mediaId: string) {
  for (const shift of profile.coops ?? []) {
    if (shift.recording?.mediaId === mediaId) delete shift.recording;
  }
}

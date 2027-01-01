import { msg } from "./i18n";
import { backupV2 } from "./host/vault/migrate";
import { validateBackup } from "./validation";
import type { Profile } from "./model";
import { uid } from "../sdk/compat/records";
export * from "../sdk/compat/records";
export { pages } from "./pages";

export function backup(p: Profile) {
  if (
    (p.collections && Object.keys(p.collections).length > 0) ||
    p.battles.some((b) => b.ext && Object.keys(b.ext).length > 0)
  ) {
    return backupV2(p, p.game);
  }
  return JSON.stringify({ type: "ink-archive", version: 1, profile: p });
}
let profileNormalizer: ((p: Profile) => void) | undefined;
export function setProfileNormalizer(fn: (p: Profile) => void): void {
  profileNormalizer = fn;
}
export function restore(
  json: string,
  options?: { normalize?: (p: Profile) => void },
): Profile {
  const p = validateBackup(json);
  (options?.normalize ?? profileNormalizer)?.(p);
  return { ...p, id: uid(), name: msg("{0} · 恢复", p.name) };
}

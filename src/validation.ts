import type { Profile } from "./model";
import {
  hasUnsafeKeyDeep,
  projectProfileV2ToLegacy,
  validateBackupV2,
  validateProfileV1,
} from "./host/vault/migrate";

export { validateProfileV1 };

// Only versioned project backups are accepted here. External records have
// separate adapters and must not be cast to internal profile objects.
export function validateBackup(json: string): Profile {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw Error("备份结构或引用无效，未写入任何数据");
  }
  if (
    data === null ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    hasUnsafeKeyDeep(data)
  ) {
    throw Error("备份结构或引用无效，未写入任何数据");
  }
  const obj = data as Record<string, unknown>;
  if (obj.version === 2) {
    const res = validateBackupV2(json);
    return projectProfileV2ToLegacy(
      res.profile,
      res.game ? { [res.profile.gameId]: res.game } : undefined,
    );
  }
  if (
    obj.type !== "ink-archive" ||
    obj.version !== 1 ||
    !validateProfileV1(obj.profile)
  ) {
    throw Error("备份结构或引用无效，未写入任何数据");
  }
  return obj.profile;
}

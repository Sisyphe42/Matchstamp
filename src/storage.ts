import { hostLabel, msg } from "./i18n";
import { createStore, del, get } from "idb-keyval";
import {
  assertVaultVersion,
  openStoredVault,
  VaultOpenError,
} from "./host/vault/open";
import type { vaultSchemaVersion } from "./host/vault/schema";
import type { Game, Profile } from "./model";
import type { PluginSettingsByGame } from "./plugins/settings";
export type Vault = {
  schemaVersion?: typeof vaultSchemaVersion;
  games?: Record<string, Game>;
  profiles: Profile[];
  current: string;
  lastProfiles?: Record<string, string>;
  plugins?: PluginSettingsByGame;
  pluginState?: { removedBuiltins?: string[] };
  rev: number;
  commit?: string;
};
export const storeKey = "inkarchive.v1";

const store = createStore("keyval-store", "keyval");
const copyPrefix = storeKey + ".before-migration.";

export function readMigrationCopy(id: string) {
  return get<string>(copyPrefix + id, store);
}

export function deleteMigrationCopy(id: string) {
  return del(copyPrefix + id, store);
}

function transact<T>(
  apply: (old: unknown, db: IDBObjectStore) => T,
): Promise<T> {
  return store(
    "readwrite",
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction;
        let result: T;
        let failure: unknown;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () =>
          reject(failure ?? tx.error ?? new Error(msg("本地写入中止")));
        const read = db.get(storeKey);
        read.onsuccess = () => {
          try {
            result = apply(read.result, db);
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
      }),
  );
}

export async function readVault() {
  return transact((old, db) => {
    const opened = old === undefined ? undefined : openStoredVault(old);
    if (opened?.copies.size) {
      for (const [id, json] of opened.copies) db.add(json, copyPrefix + id);
      db.put(opened.vault, storeKey);
    }
    const ids = new Set<string>();
    const keys = db.getAllKeys(
      IDBKeyRange.bound(copyPrefix, copyPrefix + "\uffff"),
    );
    keys.onsuccess = () => {
      for (const key of keys.result)
        ids.add(String(key).slice(copyPrefix.length));
    };
    return { vault: opened?.vault, copies: ids };
  });
}

export function storageError(error: unknown) {
  if (error instanceof VaultOpenError) return hostLabel(error.message);
  if (error instanceof DOMException && error.name === "QuotaExceededError")
    return msg("浏览器存储空间不足，无法保存升级前的副本。请释放空间后重试。");
  return msg("无法读取或迁移本地档案，请检查浏览器存储权限后重试。");
}

// A revision number alone can coincide in two tabs. Compare the parent
// identity in the same transaction that writes the new snapshot.
export function replaceParent(
  old: Vault | undefined,
  parent: Vault,
  next: Vault,
): Vault {
  assertVaultVersion(old?.schemaVersion);
  assertVaultVersion(parent.schemaVersion);
  assertVaultVersion(next.schemaVersion);
  if ((old?.rev ?? 0) !== parent.rev || old?.commit !== parent.commit) {
    throw Error(msg("另一窗口已保存更新，本窗口已停止写入。"));
  }
  return next;
}
export class Writer {
  private queue: Promise<void> = Promise.resolve();
  stopped = false;
  pending = 0;
  enqueue(
    parent: Vault,
    next: Vault,
    done: () => void,
    failed: (err: Error) => void,
  ) {
    if (this.stopped) return;
    this.pending++;
    this.queue = this.queue
      .then(async () => {
        if (this.stopped) return;
        try {
          await transact((old, db) => {
            const checked = replaceParent(
              old as Vault | undefined,
              parent,
              next,
            );
            const retained = new Set(
              checked.profiles.map((profile) => profile.id),
            );
            for (const profile of parent.profiles) {
              if (!retained.has(profile.id)) db.delete(copyPrefix + profile.id);
            }
            db.put(checked, storeKey);
          });
          done();
        } catch (error) {
          this.stopped = true;
          failed(error instanceof Error ? error : new Error(String(error)));
        }
      })
      .finally(() => {
        this.pending--;
      });
  }
}

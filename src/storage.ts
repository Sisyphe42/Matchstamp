import { hostLabel, msg } from "./i18n";
import { del, get, type UseStore } from "idb-keyval";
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

const revisionIndex = "vaultRevision";
const collection = "keyval";
let connection: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("keyval-store", 2);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new VaultOpenError("请关闭其他运行旧版 Matchstamp 的窗口，然后重试。"));
    };
    request.onupgradeneeded = () => {
      const db = request.result;
      const records = db.objectStoreNames.contains(collection)
        ? request.transaction!.objectStore(collection)
        : db.createObjectStore(collection);
      records.createIndex(revisionIndex, ["schemaVersion", "rev", "commit"]);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) return db.close();
      db.onversionchange = db.onclose = () => {
        connection = undefined;
        db.close();
      };
      resolve(db);
    };
  });
}

const store: UseStore = async (mode, callback) => {
  const db = await (connection ??= openDatabase().catch((error) => {
    connection = undefined;
    throw error;
  }));
  return callback(db.transaction(collection, mode).objectStore(collection));
};

const copyPrefix = storeKey + ".before-migration.";

export function readMigrationCopy(id: string) {
  return get<string>(copyPrefix + id, store);
}

export function deleteMigrationCopy(id: string) {
  return del(copyPrefix + id, store);
}

function transact<T>(
  apply: (old: unknown, db: IDBObjectStore) => T,
  parent?: Vault,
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
        const run = (old: unknown) => {
          try {
            result = apply(old, db);
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
        const readSnapshot = () => {
          const read = db.get(storeKey);
          read.onsuccess = () => run(read.result);
        };
        // An index maintained by IndexedDB also sees writes from older clients.
        if (parent?.schemaVersion !== undefined && parent.commit !== undefined) {
          const match = db.index(revisionIndex).getKey([
            parent.schemaVersion, parent.rev, parent.commit,
          ]);
          match.onsuccess = () =>
            match.result === storeKey ? run(parent) : readSnapshot();
        } else readSnapshot();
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

type Save = {
  parent: Vault;
  next: Vault;
  done: () => void;
  failed: (err: Error) => void;
};

export class Writer {
  private buffered?: Save[];
  private queue: Promise<void> = Promise.resolve();
  private failure?: Error;
  get stopped() {
    return this.failure !== undefined;
  }
  pending = 0;
  enqueue(
    parent: Vault,
    next: Vault,
    done: () => void,
    failed: (err: Error) => void,
    combine = false,
  ) {
    if (this.failure) return failed(this.failure);
    this.pending++;
    const save = { parent, next, done, failed };
    if (combine && this.buffered?.at(-1)?.next === parent) {
      this.buffered.push(save);
      return;
    }
    const batch = [save];
    this.buffered = combine ? batch : undefined;
    this.queue = this.queue
      .then(async () => {
        if (this.buffered === batch) this.buffered = undefined;
        try {
          if (this.failure) throw this.failure;
          await transact((old, db) => {
            let checked = old as Vault | undefined;
            for (const item of batch) {
              checked = replaceParent(checked, item.parent, item.next);
              const retained = new Set(checked.profiles.map((p) => p.id));
              for (const profile of item.parent.profiles) {
                if (!retained.has(profile.id)) db.delete(copyPrefix + profile.id);
              }
            }
            db.put(checked, storeKey);
          }, parent);
          for (const item of batch) item.done();
        } catch (error) {
          this.failure = error instanceof Error ? error : new Error(String(error));
          for (const item of batch) item.failed(this.failure);
        }
      })
      .finally(() => {
        this.pending -= batch.length;
      });
  }
}

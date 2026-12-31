import { update as atomic } from "idb-keyval";
import type { Game, Profile } from "./model";
import type { PluginSettingsByGame } from "./plugins/settings";
export type Vault = {
  schemaVersion?: 2;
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

// A revision number alone can coincide in two tabs. Compare the parent
// identity in the same transaction that writes the new snapshot.
export function replaceParent(
  old: Vault | undefined,
  parent: Vault,
  next: Vault,
): Vault {
  if ((old?.rev ?? 0) !== parent.rev || old?.commit !== parent.commit) {
    throw Error("另一窗口已保存更新，本窗口已停止写入。");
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
          await atomic<Vault>(storeKey, (old) =>
            replaceParent(old, parent, next),
          );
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

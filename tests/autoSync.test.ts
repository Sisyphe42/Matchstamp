import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeAutoSyncCoverage,
  DEFAULT_AUTO_SYNC_PREFS,
  loadAutoSyncPrefs,
  runAutoSyncCheck,
  saveAutoSyncPrefs,
} from "../plugins/splatoon3/import/autoSync";
import type { Battle } from "../src/model";

function makeBattle(id: string, uploadUuid?: string): Battle {
  return {
    id,
    mode: "nawabari",
    lobby: "regular",
    stage: "Test Stage",
    weapon: "Test Weapon",
    version: "9.0.0",
    result: "win",
    source: "stat.ink",
    sourceId: id,
    ...(uploadUuid ? { extra: { 上传编号: uploadUuid } } : {}),
  };
}

function withMockStorage(
  storage: Storage | undefined,
  fn: () => void | Promise<void>,
) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: storage,
  });
  const restore = () => {
    if (original) {
      Object.defineProperty(globalThis, "localStorage", original);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  };
  try {
    const res = fn();
    if (res && typeof (res as Promise<void>).finally === "function") {
      return (res as Promise<void>).finally(restore);
    }
    restore();
  } catch (err) {
    restore();
    throw err;
  }
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

test("loadAutoSyncPrefs and saveAutoSyncPrefs persist valid settings and tolerate errors", () => {
  const store = createMemoryStorage();
  withMockStorage(store, () => {
    assert.deepEqual(loadAutoSyncPrefs(), DEFAULT_AUTO_SYNC_PREFS);
    saveAutoSyncPrefs({ enabled: false, intervalMin: 5 });
    assert.deepEqual(loadAutoSyncPrefs(), { enabled: false, intervalMin: 5 });
    saveAutoSyncPrefs({ enabled: true, intervalMin: 30 });
    assert.deepEqual(loadAutoSyncPrefs(), { enabled: true, intervalMin: 30 });

    // Invalid interval falls back to default 10 min
    store.setItem(
      "matchreel-auto-sync",
      JSON.stringify({ enabled: false, intervalMin: 99 }),
    );
    assert.deepEqual(loadAutoSyncPrefs(), { enabled: false, intervalMin: 10 });

    // Malformed JSON falls back to defaults without throwing
    store.setItem("matchreel-auto-sync", "{bad json");
    assert.deepEqual(loadAutoSyncPrefs(), DEFAULT_AUTO_SYNC_PREFS);
  });

  // Missing localStorage
  withMockStorage(undefined, () => {
    assert.deepEqual(loadAutoSyncPrefs(), DEFAULT_AUTO_SYNC_PREFS);
    assert.doesNotThrow(() =>
      saveAutoSyncPrefs({ enabled: false, intervalMin: 5 }),
    );
  });

  // Throwing localStorage (e.g. quota exceeded / privacy mode)
  const brokenStorage = {
    ...createMemoryStorage(),
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("quota");
    },
  };
  withMockStorage(brokenStorage, () => {
    assert.deepEqual(loadAutoSyncPrefs(), DEFAULT_AUTO_SYNC_PREFS);
    assert.doesNotThrow(() =>
      saveAutoSyncPrefs({ enabled: true, intervalMin: 10 }),
    );
  });
});

test("computeAutoSyncCoverage handles null ids and drops unmatched to zero after local import", () => {
  assert.deepEqual(computeAutoSyncCoverage(null, [makeBattle("1", "aaa")]), {
    total: 0,
    known: 0,
    unmatched: 0,
  });

  const ids = new Set(["uuid-1", "uuid-2", "uuid-3"]);
  const before = [makeBattle("r1", "UUID-1")];
  assert.deepEqual(computeAutoSyncCoverage(ids, before), {
    total: 3,
    known: 1,
    unmatched: 2,
  });

  const after = [
    ...before,
    makeBattle("r2", "uuid-2"),
    makeBattle("r3", "UUID-3"),
  ];
  assert.deepEqual(computeAutoSyncCoverage(ids, after), {
    total: 3,
    known: 3,
    unmatched: 0,
  });
});

test("runAutoSyncCheck never calls /__matchstamp/read when configured is false", async (t) => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url === "/__matchstamp/stat-config") {
      return Response.json({ configured: false, username: "" });
    }
    assert.fail("should not call " + url);
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await runAutoSyncCheck(
    new AbortController().signal,
    [makeBattle("r1", "uuid-1")],
  );
  assert.deepEqual(requestedUrls, ["/__matchstamp/stat-config"]);
  assert.equal(result.configured, false);
  assert.equal(result.username, "");
  assert.equal(result.ids, null);
  assert.deepEqual(result.coverage, { total: 0, known: 0, unmatched: 0 });
});

test("runAutoSyncCheck computes unmatched when configured and recomputes to zero locally after import", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; headers: Headers }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, headers: new Headers(init?.headers) });
    if (url === "/__matchstamp/stat-config") {
      return Response.json({ configured: true, username: "alice" });
    }
    if (url === "/__matchstamp/read") {
      return Response.json([
        "00000000-0000-0000-0000-000000000001",
        "00000000-0000-0000-0000-000000000002",
        "00000000-0000-0000-0000-000000000003",
      ]);
    }
    return new Response("null", { status: 404 });
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const existing = [makeBattle("b1", "00000000-0000-0000-0000-000000000001")];
  const result = await runAutoSyncCheck(new AbortController().signal, existing);

  assert.equal(requests.length, 3);
  assert.equal(
    requests[2].headers.get("X-Matchstamp-Path"),
    "/api/v3/salmon/uuid-list",
  );
  assert.equal(requests[2].headers.get("X-Matchstamp-Local-Key"), "stat.ink");
  assert.equal(requests[2].headers.get("Authorization"), null);
  assert.equal(requests[0].url, "/__matchstamp/stat-config");
  assert.equal(requests[1].url, "/__matchstamp/read");
  assert.equal(requests[1].headers.get("X-Matchstamp-Site"), "stat.ink");
  assert.equal(
    requests[1].headers.get("X-Matchstamp-Path"),
    "/api/v3/s3s/uuid-list",
  );
  assert.equal(requests[1].headers.get("X-Matchstamp-Local-Key"), "stat.ink");
  assert.equal(requests[1].headers.get("Authorization"), null);

  assert.equal(result.configured, true);
  assert.equal(result.username, "alice");
  assert.deepEqual(result.coverage, { total: 3, known: 1, unmatched: 2 });
  assert.ok(result.ids instanceof Set);

  // Simulate importing the 2 remaining battles locally: unmatched drops to 0 with 0 extra fetches
  const afterImport = [
    ...existing,
    makeBattle("b2", "00000000-0000-0000-0000-000000000002"),
    makeBattle("b3", "00000000-0000-0000-0000-000000000003"),
  ];
  assert.deepEqual(computeAutoSyncCoverage(result.ids, afterImport), {
    total: 3,
    known: 3,
    unmatched: 0,
  });
  assert.equal(requests.length, 3);
});

test("a failed battle request does not hide a new shift", async () => {
  const result = await runAutoSyncCheck(new AbortController().signal, [], {
    getConfig: async () => ({ configured: true, username: "test" }),
    getUploads: async () => {
      throw Error("offline");
    },
    getCoopUploads: async () => new Set(["shift"]),
  });
  assert.equal(result.ids, null);
  assert.ok(result.coopIds?.has("shift"));
  assert.match(result.error, /对战/);
});

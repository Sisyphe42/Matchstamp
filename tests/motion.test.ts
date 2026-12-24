import assert from "node:assert/strict";
import test from "node:test";
import {
  MOTION_KEY,
  loadMotionPref,
  prefersReducedMotion,
  saveMotionPref,
} from "../src/motion";

function withMockStorage(storage: Storage | undefined, fn: () => void) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: storage,
  });
  try {
    fn();
  } finally {
    if (original) {
      Object.defineProperty(globalThis, "localStorage", original);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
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

test("loadMotionPref defaults to auto and rejects invalid stored values", () => {
  const store = createMemoryStorage();
  withMockStorage(store, () => {
    assert.equal(loadMotionPref(), "auto");

    for (const invalid of ["", "reduce", "true", "ON", "disabled", "123"]) {
      store.setItem(MOTION_KEY, invalid);
      assert.equal(loadMotionPref(), "auto");
    }
  });
});

test("saveMotionPref persists on, off, and auto values cleanly", () => {
  const store = createMemoryStorage();
  withMockStorage(store, () => {
    saveMotionPref("on");
    assert.equal(store.getItem(MOTION_KEY), "on");
    assert.equal(loadMotionPref(), "on");

    saveMotionPref("off");
    assert.equal(store.getItem(MOTION_KEY), "off");
    assert.equal(loadMotionPref(), "off");

    saveMotionPref("auto");
    assert.equal(store.getItem(MOTION_KEY), "auto");
    assert.equal(loadMotionPref(), "auto");
  });
});

test("motion preference helpers tolerate missing or throwing localStorage", () => {
  withMockStorage(undefined, () => {
    assert.equal(loadMotionPref(), "auto");
    assert.doesNotThrow(() => saveMotionPref("off"));
  });

  const brokenStorage: Storage = {
    ...createMemoryStorage(),
    getItem() {
      throw new Error("SecurityError: storage blocked");
    },
    setItem() {
      throw new Error("QuotaExceededError: storage full");
    },
  };

  withMockStorage(brokenStorage, () => {
    assert.equal(loadMotionPref(), "auto");
    assert.doesNotThrow(() => saveMotionPref("on"));
  });
});

test("prefersReducedMotion safely reads matchMedia and falls back to false", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
  const restore = () => {
    if (original) {
      Object.defineProperty(globalThis, "matchMedia", original);
    } else {
      delete (globalThis as Record<string, unknown>).matchMedia;
    }
  };

  try {
    Object.defineProperty(globalThis, "matchMedia", {
      configurable: true,
      writable: true,
      value: undefined,
    });
    assert.equal(prefersReducedMotion(), false);

    Object.defineProperty(globalThis, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
      }),
    });
    assert.equal(prefersReducedMotion(), true);

    Object.defineProperty(globalThis, "matchMedia", {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error("matchMedia failed");
      },
    });
    assert.equal(prefersReducedMotion(), false);
  } finally {
    restore();
  }
});

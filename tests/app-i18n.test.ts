import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { getLanguage, hostLabel, msg, setLanguage, subscribeLanguage } from "../src/i18n";
import { pages, pageLabel } from "../src/pages";
import { storageError } from "../src/storage";
import { VaultOpenError } from "../src/host/vault/open";

test("app catalogs preserve placeholders and ship with the web build", () => {
  const ignore = readFileSync(".vercelignore", "utf8").split(/\r?\n/);
  const seen = new Set<string>();
  const tokens = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort();
  for (const file of readdirSync("src/i18n").filter((f) => f.endsWith(".json"))) {
    const path = "src/i18n/" + file;
    assert.ok(ignore.includes("!" + path), path);
    const messages: Record<string, string> = JSON.parse(readFileSync(path, "utf8"));
    for (const [key, en] of Object.entries(messages)) {
      assert.ok(!seen.has(key), key);
      seen.add(key);
      assert.ok(key.trim() && en.trim(), key);
      assert.doesNotMatch(en, /\p{Script=Han}/u, key);
      assert.deepEqual(tokens(en), tokens(key), key);
      for (const [, i] of en.matchAll(/\{(\d+):e?s\}/g)) {
        assert.ok(key.includes("{" + i + "}"), key);
      }
      assert.doesNotMatch(en.replace(/\{\d+(?::e?s)?\}/g, ""), /[{}]/, key);
    }
  }
  for (const label of Object.values(pages)) assert.ok(seen.has(label), label);
});

test("app language follows same-origin changes and survives unavailable storage", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  const stored = new Map<string, string>();
  const target = new EventTarget();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(target, {
      localStorage: {
        getItem: (k: string) => stored.get(k) ?? null,
        setItem: (k: string, v: string) => stored.set(k, v),
      },
    }),
  });
  const changes: string[] = [];
  const stop = subscribeLanguage(() => changes.push(getLanguage()));
  t.after(() => {
    stop();
    setLanguage("zh-CN");
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  });
  const dispatch = (key: string | null) =>
    target.dispatchEvent(Object.assign(new Event("storage"), { key }));
  const key = "matchstamp:language";
  assert.equal(getLanguage(), "zh-CN");
  assert.equal(msg("关闭|motion"), "关闭");
  assert.equal(setLanguage("en"), true);
  setLanguage("en");
  assert.deepEqual([...stored], [[key, "en"]]);
  assert.equal(msg("{0} 条记录", 0), "0 records");
  assert.equal(msg("{0} 条记录", 1), "1 record");
  assert.equal(msg("{0} · {1} 条记录", "$& {1} 胜", 2), "$& {1} 胜 · 2 records");
  assert.equal(msg("关闭|motion"), "Off");
  assert.equal(msg("关闭"), "Close");
  assert.equal(hostLabel("constructor"), "constructor");
  assert.equal(pageLabel("home"), "Overview");
  assert.equal(pageLabel("custom", [{ id: "custom", label: "总览" }]), "总览");
  const error = new VaultOpenError("本地档案结构或关联异常，无法安全打开。");
  assert.match(storageError(error), /profile/);
  stored.set(key, "unknown");
  dispatch("unrelated");
  assert.equal(getLanguage(), "en");
  dispatch(key);
  assert.equal(storageError(error), error.message);
  stored.set(key, "en");
  dispatch(key);
  stored.clear();
  dispatch(null);
  Object.defineProperty(target, "localStorage", {
    get() {
      throw Error("access denied");
    },
  });
  assert.equal(setLanguage("en"), false);
  assert.equal(msg("总览"), "Overview");
  stop();
  dispatch(key);
  assert.equal(getLanguage(), "en");
  assert.deepEqual(changes, ["en", "zh-CN", "en", "zh-CN", "en"]);
});

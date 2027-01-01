import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import {
  diagnostic,
  getLanguage,
  hostLabel,
  msg,
  serviceError,
  setLanguage,
  subscribeLanguage,
} from "../src/i18n";
import { pages, pageLabel } from "../src/pages";
import { storageError } from "../src/storage";
import { VaultOpenError } from "../src/host/vault/open";
import { clipTitle, cueEvidence, cueTitle } from "../src/highlights";
import { appCourse } from "../src/tourSteps";
import { blank, backup } from "../src/core";
import { genericCsv } from "../src/genericCore";
import type { Highlight } from "../src/model";

test("app catalogs are registered, preserve placeholders and reach the build", (t) => {
  setLanguage("en");
  t.after(() => setLanguage("zh-CN"));
  const ignore = readFileSync(".vercelignore", "utf8").split(/\r?\n/);
  const seen = new Set<string>();
  const tokens = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort();
  for (const file of readdirSync("src/i18n").filter((f) =>
    f.endsWith(".json"),
  )) {
    const path = "src/i18n/" + file;
    assert.ok(ignore.includes("!" + path), path);
    const messages: Record<string, string> = JSON.parse(
      readFileSync(path, "utf8"),
    );
    for (const [key, en] of Object.entries(messages)) {
      assert.ok(!seen.has(key), key);
      seen.add(key);
      assert.ok(key.trim() && en.trim(), key);
      assert.equal(hostLabel(key), en, path + " · " + key);
      if (file === "errors.json" || file === "aiErrors.json") {
        const sample = (s: string) =>
          s.replace(/\{(\d+)\}/g, (_, index) => "item-" + index + ".js");
        assert.equal(serviceError(sample(key)), sample(en), key);
      }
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

test("a saved plugin diagnostic follows the current language and keeps its filename", (t) => {
  t.after(() => setLanguage("zh-CN"));
  setLanguage("en");
  const text = diagnostic("缺少模块入口文件 {0}", "user/{0}-$&.js");
  assert.equal(serviceError(text), "Missing module entry file · user/{0}-$&.js");
  setLanguage("zh-CN");
  assert.equal(serviceError(text), "缺少模块入口文件 user/{0}-$&.js");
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
  assert.equal(
    msg("{0} · {1} 条记录", "$& {1} 胜", 2),
    "$& {1} 胜 · 2 records",
  );
  assert.equal(msg("关闭|motion"), "Off");
  assert.equal(msg("关闭"), "Close");
  assert.equal(
    serviceError("插件包魔数不匹配"),
    "Unrecognized plugin package signature",
  );
  assert.equal(
    serviceError("插件包 包含非法路径 插件包"),
    "Invalid path in Plugin package · 插件包",
  );
  assert.equal(
    serviceError("插件包文件完整性校验失败 插件包"),
    "Integrity check failed for 插件包",
  );
  assert.equal(
    serviceError("插件包文件完整性校验失败 $&{0}.js"),
    "Integrity check failed for $&{0}.js",
  );
  assert.equal(
    serviceError("tabs[0] 页面 ID 冲突 record"),
    "Page ID conflict in tabs[0] · record",
  );
  assert.match(
    serviceError("此插件需要 Matchstamp v3.2.1 或更高版本，请先更新软件。"),
    /requires Matchstamp v3\.2\.1/,
  );
  assert.equal(serviceError("插件自定义消息 {0}"), "插件自定义消息 {0}");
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

test("app lessons and media cues change language without rewriting records", (t) => {
  t.after(() => setLanguage("zh-CN"));
  const profile = blank("我的档案");
  const cue = {
    kind: "cut",
    title: "画面切换",
    evidence: "画面变化线索，需要人工核对",
    time: 4,
  } as const;
  const h: Highlight = {
    id: "draft:1",
    start: 1,
    end: 8,
    title: cue.title,
    triggers: [cue],
    state: "pending",
    source: "local",
  };
  profile.media.push({
    id: "video",
    name: "录像",
    kind: "video",
    duration: 10,
    marks: [],
    links: [],
    highlightSignals: [cue],
  });
  const before = backup(profile);
  const steps = appCourse.map(({ id, target, scene }) => ({
    id,
    target,
    scene,
  }));
  const first = appCourse[0];
  assert.equal(first.title, "先打开游戏库");
  setLanguage("en");
  assert.equal(first.title, "Open the game library");
  for (const step of appCourse)
    for (const text of [step.title, step.text, step.chapter, step.next ?? ""])
      assert.doesNotMatch(text, /\p{Script=Han}/u);
  assert.deepEqual(
    appCourse.map(({ id, target, scene }) => ({ id, target, scene })),
    steps,
  );
  assert.match(genericCsv([]), /Start time \(UTC\)/);
  assert.equal(cueTitle(cue), "Scene change");
  assert.equal(clipTitle(h), "Scene change");
  assert.equal(clipTitle({ ...h, state: "accepted" }), cue.title);
  assert.equal(cueTitle({ ...cue, kind: "bookmark" }), cue.title);
  assert.equal(cueEvidence({ ...cue, kind: "review" }), cue.evidence);
  assert.equal(backup(profile), before);
  setLanguage("zh-CN");
  assert.equal(clipTitle(h), cue.title);
  assert.equal(first.title, "先打开游戏库");
});

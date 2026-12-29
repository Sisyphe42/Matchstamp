import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  advice,
  createPlugin,
  examplePath,
  loadPlugins,
  readPlugin,
  readBundle,
} from "../scripts/plugin-catalog";
import { schema, schemaFile, targets } from "../scripts/plugin-schema";
import { backup, blank, restore } from "../src/core";
import { activate, renameGame } from "../src/games";
import { practiceVault } from "../src/guidePractice";
import type { Profile } from "../src/model";
import {
  checkPluginId,
  compileSteps,
  parseGamePlugin,
} from "../src/plugins/api";
import {
  binding,
  defaults,
  removeProfileDefaults,
  selectPlugin,
  setDefault,
  preferences,
  setPreference,
  recordAccess,
  setRecordAccess,
  saveState,
  readState,
} from "../src/plugins/settings";
import { snapshot, resolveAction } from "../src/plugins/bridge";
import type { Vault } from "../src/storage";

const sample = readPlugin(examplePath);
const settings = sample.settings!;
const guide = sample.guide!;
const core = { apiVersion: 1, id: "club", name: "周赛助手" };
const step = (target: string, id = target.replace(".", "-")) => ({
  id,
  target,
  chapter: "练习",
  title: "开始",
  text: "操作高亮控件",
});
const route = (steps: unknown[]) => ({ ...sample, guide: { ...guide, steps } });
const end = step("finish");

test("the schema, example, developer guide and host agree on targets", () => {
  assert.deepEqual(JSON.parse(readFileSync(schemaFile, "utf8")), schema);
  const article = readFileSync("docs/game-plugins.md", "utf8");
  const minimal = JSON.parse(article.split("```json")[1].split("```")[0]);
  assert.equal(parseGamePlugin(minimal).settings?.[0].scope, "profile");
  for (const target of targets)
    assert.ok(article.includes("`" + target + "`"), target);
  assert.ok(
    guide.steps.every(
      (s) =>
        targets.includes(s.target) ||
        sample.tabs?.some((t) => s.target === "tab." + t.id),
    ),
  );
  assert.ok(
    compileSteps(sample).every((lesson) =>
      lesson.target.startsWith("[data-guide="),
    ),
  );
  assert.deepEqual(compileSteps(parseGamePlugin({ ...core, settings })), []);
  assert.equal(
    compileSteps(
      parseGamePlugin({
        ...core,
        guide: { ...guide, steps: [step("nav.battles"), end] },
      }),
    ).length,
    2,
  );
});

test("scaffolding validates names before writing and never overwrites a manifest", (t) => {
  const root = mkdtempSync(join(tmpdir(), "matchstamp-plugin-"));
  t.after(() => {
    for (const { entry } of sample.tabs ?? []) {
      const path = join(root, "club", entry);
      if (existsSync(path)) unlinkSync(path);
    }
    const manifest = join(root, "club", "plugin.json");
    if (existsSync(manifest)) unlinkSync(manifest);
    if (existsSync(join(root, "club"))) rmdirSync(join(root, "club"));
    rmdirSync(root);
  });
  assert.deepEqual(loadPlugins(join(root, "absent")), []);
  assert.throws(() => createPlugin(root, "club", ""), /name/);
  assert.equal(existsSync(join(root, "club")), false);
  const path = createPlugin(root, "club", "周赛助手");
  const source = readFileSync(path, "utf8");
  assert.equal(loadPlugins(root)[0].guide?.title, "周赛助手入门");
  assert.deepEqual(
    loadPlugins(root)[0].documents,
    readBundle(examplePath).documents,
  );
  assert.throws(() => createPlugin(root, "club", "改名"), /已存在/);
  assert.equal(readFileSync(path, "utf8"), source);
  writeFileSync(path, JSON.stringify(sample));
  assert.throws(() => loadPlugins(root), /目录名/);
  writeFileSync(path, source);
  const html = join(root, "club", sample.tabs![0].entry);
  writeFileSync(html, "  ");
  assert.throws(() => loadPlugins(root), /页面为空/);
  unlinkSync(html);
  assert.throws(() => loadPlugins(root), /tabs\[0\].entry/);
  writeFileSync(path, "{");
  assert.throws(() => loadPlugins(root), /plugin.json/);
});

test("only registered game fields and scopes are accepted", () => {
  for (const id of [
    "app",
    "splatoon3",
    "generic",
    "prototype",
    "constructor",
    "__proto__",
    "../club",
    "A",
    "two words",
    "a--b",
  ])
    assert.throws(() => checkPluginId(id));
  for (const invalid of [
    core,
    { ...core, settings: [] },
    { ...sample, apiVersion: 3 },
    { ...sample, $schema: "unrecognized" },
    { ...sample, script: "unrecognized" },
    {
      ...sample,
      settings: [settings[0], { ...settings[0], scope: "profile" }],
    },
    { ...sample, guide: { ...guide, steps: null } },
    ...[
      { scope: "app" },
      { field: "sync" },
      { label: " " },
      { hint: "a\nb" },
      { options: [] },
      { options: ["x", "x"] },
      { options: [3] },
      { onChange: "save" },
    ].map((patch) => ({ ...core, settings: [{ ...settings[0], ...patch }] })),
  ])
    assert.throws(() => parseGamePlugin(invalid));
});

test("the guide compiler validates the live settings path and editor state", () => {
  for (const steps of [
    [end],
    [step("nav.media")],
    [end, step("nav.media"), end],
    [step("manual"), end],
    [step("title"), end],
    [step("nav.settings"), step("default.mode"), end],
    [step("nav.settings"), step("settings.game"), step("default.weapon"), end],
    [step("nav.settings"), step("default.stage"), end],
    [step("settings.game"), end],
    [step("nav.import", "open"), end],
    [step("button", "query"), end],
    [step("nav.home", "same"), step("nav.media", "same"), end],
    [step("nav.home"), { ...step("nav.media"), chapter: "下一章" }, end],
  ])
    assert.throws(() => parseGamePlugin(route(steps)));
  const lessons = compileSteps(sample);
  assert.deepEqual(
    lessons.filter((s) => s.action === "select").map((s) => s.scene),
    ["plugin-settings", "plugin-settings"],
  );
  assert.equal(lessons.find((s) => s.action === "write")?.scene, "editor");
  assert.equal(lessons.at(-1)?.action, "finish");
});

function vault() {
  const create = (id: string): Profile => ({
    ...blank("个人"),
    game: { id, name: id, style: "arena" },
  });
  const first = create("game-a"),
    second = create("game-a"),
    other = create("game-b"),
    builtin = blank("内置");
  const db: Vault = {
    current: first.id,
    profiles: [first, second, other, builtin],
    rev: 1,
  };
  return { db, first, second, other, builtin };
}

test("binding, defaults and practice stay isolated by game, plugin and profile", () => {
  const { db, first, second, other, builtin } = vault();
  const before = backup(first);
  selectPlugin(db, first, sample);
  setDefault(db, first, sample, "mode", "排位赛");
  setDefault(db, first, sample, "weapon", "中场");
  setDefault(db, first, sample, "stage", "球场");
  setDefault(db, first, sample, "mode", "不存在");
  setDefault(db, second, sample, "mode", "友谊赛");
  assert.equal(backup(first), before);
  assert.deepEqual(defaults(db, first, sample), {
    mode: "排位赛",
    weapon: "中场",
  });
  assert.deepEqual(defaults(db, second, sample), { mode: "排位赛" });
  assert.equal(binding(db, other), undefined);
  const renamed = structuredClone(db);
  renameGame(renamed, "game-a", "新名称", "arcade");
  assert.deepEqual(
    defaults(renamed, renamed.profiles[0], sample),
    defaults(db, first, sample),
  );
  const local = restore(backup(first));
  activate(db, local, true);
  assert.deepEqual(defaults(db, local, sample), { mode: "排位赛" });
  const practice = practiceVault(first, "plugin:league-kit:game-a");
  const demo = practice.profiles[0];
  selectPlugin(practice, demo, sample);
  setDefault(practice, demo, sample, "mode", "友谊赛");
  assert.deepEqual(defaults(practice, demo, sample), { mode: "友谊赛" });
  assert.equal(defaults(db, first, sample).mode, "排位赛");
  activate(db, other);
  selectPlugin(db, other, sample);
  assert.deepEqual(defaults(db, other, sample), {});
  activate(db, builtin);
  selectPlugin(db, builtin, sample);
  assert.equal(binding(db, builtin), undefined);
  assert.deepEqual(defaults(db, builtin, sample), {});
});

test("disabled or changed plugins cannot reuse unsupported options", () => {
  const { db, first } = vault();
  const next = { ...sample, id: "other" };
  selectPlugin(db, first, sample);
  setDefault(db, first, sample, "weapon", "中场");
  selectPlugin(db, first, next);
  assert.deepEqual(defaults(db, first, next), {});
  setDefault(db, first, sample, "weapon", "前锋");
  setDefault(db, first, next, "weapon", "后卫");
  selectPlugin(db, first);
  assert.deepEqual(defaults(db, first, next), {});
  selectPlugin(db, first, sample);
  assert.deepEqual(defaults(db, first, sample), { weapon: "中场" });
  assert.deepEqual(
    defaults(db, first, {
      ...sample,
      settings: [{ ...settings[1], options: ["新选项"] }],
    }),
    {},
  );
  setDefault(db, first, sample, "weapon", "");
  assert.deepEqual(defaults(db, first, sample), {});
  removeProfileDefaults(db, first);
  selectPlugin(db, first, next);
  assert.deepEqual(defaults(db, first, next), {});
});

test("v2 pages have unique routes, local files, and explicit capabilities", () => {
  const base = { ...core, apiVersion: 2 };
  const tab = sample.tabs![0];
  const pref = sample.preferences![0];
  const page = { ...base, tabs: [tab] };
  assert.deepEqual(parseGamePlugin(page), page);
  for (const invalid of [
    { ...core, tabs: [tab] },
    { ...base, tabs: [] },
    { ...base, tabs: [tab, tab] },
    { ...base, tabs: [tab, { ...tab, id: "next" }] },
    ...[
      { id: "media" },
      { label: "资 料与设置" },
      { entry: "../tab.html" },
      { entry: "test.js" },
      { icon: "unknown" },
      { showOnHome: 1 },
      { hint: "" },
      { id: "prototype" },
    ].map((changes) => ({ ...base, tabs: [{ ...tab, ...changes }] })),
    { ...page, permissions: ["records:write"] },
    { ...page, permissions: ["records:read", "records:read"] },
    { ...page, preferences: [pref, pref] },
    { ...page, preferences: [{ ...pref, scope: "app" }] },
    { ...page, preferences: [{ ...pref, type: "toggle", default: 1 }] },
    {
      ...page,
      preferences: [{ ...pref, type: "select", default: "A", options: ["B"] }],
    },
    { ...page, preferences: [{ ...pref, key: "constructor" }] },
    route([step("tab.missing", "test"), end]),
    route([step("settings.plugin", "open"), end]),
  ])
    assert.throws(() => parseGamePlugin(invalid));
  const optional = parseGamePlugin({
    ...base,
    tabs: [tab, { ...tab, id: "other", label: "这是一个很长的可用页面名称" }],
  });
  assert.ok(advice(optional).length >= 3);
  assert.deepEqual(advice(sample), []);
});

test("v1 guides keep progress IDs and lead users to the new plugin tab", () => {
  const legacy = parseGamePlugin({
    ...core,
    settings,
    guide: {
      ...guide,
      steps: [
        step("nav.settings"),
        step("default.weapon"),
        step("settings.game"),
        step("default.mode"),
        end,
      ],
    },
  });
  const lessons = compileSteps(legacy);
  assert.deepEqual(
    lessons.map((s) => s.id),
    [
      "plugin-nav-settings",
      "legacy-plugin-default-weapon",
      "plugin-default-weapon",
      "plugin-settings-game",
      "legacy-plugin-default-mode",
      "plugin-default-mode",
      "plugin-finish",
    ],
  );
  assert.equal(lessons.at(-1)?.scene, "plugin-settings");
  assert.throws(() =>
    parseGamePlugin({
      ...legacy,
      guide: {
        ...guide,
        steps: [step("nav.settings"), step("default.mode"), end],
      },
    }),
  );
  assert.equal(compileSteps(sample).at(-1)?.scene, "tab:training");
});

test("plugin options, permission grants and page data follow the active profile", () => {
  const { db, first, second, other } = vault();
  selectPlugin(db, first, sample);
  const original = backup(first);
  setPreference(db, first, sample, "team", "联合队");
  setPreference(db, first, sample, "window", "最近 10 局");
  setPreference(db, first, sample, "window", "不可用");
  setPreference(db, first, sample, "difference", false);
  setPreference(db, first, sample, "difference", "true");
  setRecordAccess(db, first, sample, true);
  saveState(db, first, sample, '{"done":1}');
  saveState(db, first, sample, "invalid");
  saveState(db, first, sample, JSON.stringify("球".repeat(23000)));
  assert.deepEqual(readState(db, first, sample), { done: 1 });
  assert.equal(backup(first), original);
  assert.deepEqual(preferences(db, first, sample), {
    team: "联合队",
    window: "最近 10 局",
    difference: false,
  });
  assert.deepEqual(preferences(db, second, sample), {
    team: "联合队",
    window: "全部对局",
    difference: true,
  });
  assert.equal(recordAccess(db, second, sample), false);
  assert.equal(readState(db, second, sample), null);
  assert.equal(recordAccess(db, first, { ...sample, permissions: [] }), false);
  assert.equal(readState(db, first, { ...sample, permissions: [] }), null);
  const next = { ...sample, id: "alternative" };
  selectPlugin(db, first, next);
  assert.equal(readState(db, first, next), null);
  assert.equal(recordAccess(db, first, next), false);
  saveState(db, first, sample, "null");
  selectPlugin(db, first, sample);
  assert.deepEqual(readState(db, first, sample), { done: 1 });
  activate(db, other);
  selectPlugin(db, other, sample);
  assert.equal(preferences(db, other, sample).team, "周末联赛");
  assert.equal(readState(db, other, sample), null);
  removeProfileDefaults(db, first);
  assert.equal(recordAccess(db, first, sample), false);
  assert.equal(readState(db, first, sample), null);
  assert.equal(preferences(db, first, sample).team, "联合队");
});

test("the page API projects only opted-in summaries and validates every destination", () => {
  const { db, first, second } = vault();
  first.battles = [
    {
      id: "local",
      result: "win",
      mode: "联赛",
      stage: "主场",
      weapon: "守门员",
      lobby: "",
      version: "",
      source: "手录",
      notes: "私密笔记",
      title: "私密标题",
    },
  ];
  selectPlugin(db, first, sample);
  const ui = { theme: "dark" as const, reducedMotion: true, practice: false };
  assert.throws(() => snapshot(db, second, sample, "report", ui));
  assert.throws(() => snapshot(db, first, sample, "unknown", ui));
  const denied = snapshot(db, first, sample, "report", ui);
  assert.equal(denied.records, null);
  assert.equal(denied.summary, null);
  assert.equal(
    snapshot(db, first, sample, "report", { ...ui, practice: true }).records,
    null,
  );
  assert.equal(
    resolveAction({ type: "open", value: "local" }, sample, denied),
    undefined,
  );
  setRecordAccess(db, first, sample, true);
  const context = snapshot(db, first, sample, "report", ui);
  assert.equal(context.records?.[0].id, "local");
  assert.equal(context.summary?.wins, 1);
  assert.equal(context.summary?.rate, 100);
  assert.doesNotMatch(
    JSON.stringify(context),
    /私密|notes|title|media|lobby|version/,
  );
  assert.deepEqual(
    resolveAction({ type: "open", value: "local" }, sample, context),
    { type: "open", id: "local" },
  );
  assert.deepEqual(
    resolveAction({ type: "navigate", value: "tab.training" }, sample, context),
    { type: "navigate", page: "tab:training" },
  );
  for (const message of [
    { type: "import" },
    { type: "navigate", value: "tab.unknown" },
    { type: "navigate", value: "settings.app" },
    { type: "open", value: "other" },
    null,
  ])
    assert.equal(resolveAction(message, sample, context), undefined);
  assert.equal(
    resolveAction({ type: "create" }, sample, { ...context, practice: true }),
    undefined,
  );
  assert.equal(
    resolveAction({ type: "save", value: "{}" }, sample, {
      ...context,
      canSave: false,
    }),
    undefined,
  );
});

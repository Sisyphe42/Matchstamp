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
  createPlugin,
  examplePath,
  loadPlugins,
  readPlugin,
} from "../scripts/plugin-catalog";
import { schema, schemaFile } from "../scripts/plugin-schema";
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
} from "../src/plugins/settings";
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
  const targets =
    schema.properties.guide.properties.steps.items.properties.target.enum;
  for (const target of targets)
    assert.ok(article.includes("`" + target + "`"), target);
  assert.ok(guide.steps.every((s) => targets.includes(s.target)));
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
  const root = mkdtempSync(join(tmpdir(), "matchreel-plugin-"));
  t.after(() => {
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
  assert.throws(() => createPlugin(root, "club", "改名"), /已存在/);
  assert.equal(readFileSync(path, "utf8"), source);
  writeFileSync(path, JSON.stringify(sample));
  assert.throws(() => loadPlugins(root), /目录名/);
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
    { ...sample, apiVersion: 2 },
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
    ["settings", "game-settings"],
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

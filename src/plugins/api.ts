import { defaultGameId } from "../games";
import type { Lesson, Scene } from "../tourSteps";

export const pluginApiVersion = 1;
export const pluginSchema = "../../docs/game-plugin.schema.json";
export const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const reservedIds = [
  "app",
  defaultGameId,
  "generic",
  "prototype",
  "constructor",
];
export const fields = ["mode", "stage", "weapon"] as const;
export type Field = (typeof fields)[number];
export type Scope = "profile" | "game";
export type Defaults = Partial<Record<Field, string>>;
export type PluginSetting = {
  scope: Scope;
  field: Field;
  label: string;
  hint: string;
  options: string[];
};

export const pages = [
  "home",
  "settings",
  "battles",
  "analysis",
  "media",
  "notes",
] as const;
export type PluginTarget =
  | `nav.${(typeof pages)[number]}`
  | `settings.${Scope}`
  | `default.${Field}`
  | "manual"
  | "title"
  | "finish";
export type PluginStep = Pick<Lesson, "id" | "chapter" | "title" | "text"> & {
  target: PluginTarget;
};
export type GamePlugin = {
  $schema?: typeof pluginSchema;
  apiVersion: typeof pluginApiVersion;
  id: string;
  name: string;
  settings?: PluginSetting[];
  guide?: { title: string; summary: string; steps: PluginStep[] };
};

function check(valid: unknown, message: string): asserts valid {
  if (!valid) throw new Error(message);
}
function object(
  value: unknown,
  keys: string[],
  path: string,
): asserts value is Record<string, unknown> {
  check(
    value && typeof value === "object" && !Array.isArray(value),
    path + " 应为对象",
  );
  for (const key of Object.keys(value))
    check(keys.includes(key), path + " 不支持字段 " + key);
}
function text(value: unknown, path: string): asserts value is string {
  check(
    typeof value === "string" &&
      value.length &&
      value.trim() === value &&
      !/[\u0000-\u001f]/.test(value),
    path + " 应为非空单行文字，首尾不能有空格",
  );
}
function slug(value: unknown, path: string): asserts value is string {
  text(value, path);
  check(
    idPattern.test(value),
    path + " 需要小写字母开头，只允许小写字母、数字和连字符",
  );
}
export function checkPluginId(id: unknown): asserts id is string {
  slug(id, "插件 ID");
  check(!reservedIds.includes(id), "保留的插件 ID " + id);
}

// Only the host resolves targets to controls and decides how a step advances.
export function compileSteps(plugin: GamePlugin): Lesson[] {
  if (!plugin.guide) return [];
  const steps = plugin.guide.steps;
  const ids = new Set<string>();
  const chapters = new Set<string>();
  let scene: Scene = "home";
  check(
    Array.isArray(steps) && steps.length >= 2,
    "guide.steps 需要操作步骤和结束步骤",
  );
  return steps.map((step, index): Lesson => {
    const path = "guide.steps[" + index + "]";
    object(step, ["id", "chapter", "title", "text", "target"], path);
    for (const key of ["chapter", "title", "text", "target"] as const)
      text(step[key], path + "." + key);
    slug(step.id, path + ".id");
    check(!ids.has(step.id), path + " 重复步骤 " + step.id);
    ids.add(step.id);
    if (steps[index - 1]?.chapter !== step.chapter) {
      check(!chapters.has(step.chapter), path + " 同一章节的步骤必须相邻");
      chapters.add(step.chapter);
    }
    const target = step.target;
    const at = (
      name: string,
      action?: Lesson["action"],
      next: Scene = scene,
    ): Lesson => {
      const current = scene;
      scene = next;
      return {
        ...step,
        id: "plugin-" + step.id,
        scene: current,
        action,
        target: '[data-guide="' + name + '"]',
      };
    };
    check(
      (target === "finish") === (index === steps.length - 1),
      path + " 仅最后一步必须使用 finish",
    );
    if (scene === "editor") {
      check(target === "title", path + " 打开手记后请用 title 填写标题");
      return { ...at("match-title", "write", "home"), next: "保存对局" };
    }
    if (target === "finish") return at("manual", "finish");
    const page = pages.find((p) => target === "nav." + p);
    if (page) return at("nav-" + page, undefined, page);
    if (target === "manual" && scene === "home")
      return at("manual", undefined, "editor");
    if (scene === "settings" || scene === "game-settings") {
      if (target === "settings.game")
        return at("game-settings", undefined, "game-settings");
      if (target === "settings.profile")
        return at("profile-settings", undefined, "settings");
      const setting = plugin.settings?.find(
        (s) => target === "default." + s.field,
      );
      if (setting && (setting.scope === "game") === (scene === "game-settings"))
        return at("plugin-" + setting.field, "select");
    }
    throw new Error(path + " 在 " + scene + " 无法操作 " + target);
  });
}

export function parseGamePlugin(raw: unknown): GamePlugin {
  object(
    raw,
    ["$schema", "apiVersion", "id", "name", "settings", "guide"],
    "插件",
  );
  check(
    raw.$schema === undefined || raw.$schema === pluginSchema,
    "请使用项目内的游戏插件 Schema",
  );
  check(raw.apiVersion === pluginApiVersion, "不支持的 apiVersion");
  checkPluginId(raw.id);
  text(raw.name, "name");
  const used = new Set<string>();
  if (raw.settings !== undefined) {
    check(Array.isArray(raw.settings), "settings 应为数组");
    for (const [index, item] of raw.settings.entries()) {
      const path = "settings[" + index + "]";
      object(item, ["scope", "field", "label", "hint", "options"], path);
      check(
        item.scope === "game" || item.scope === "profile",
        path + ".scope 仅支持 game 或 profile",
      );
      const field = fields.find((f) => item.field === f);
      check(field, path + " 未知的手记字段");
      check(!used.has(field), path + " 重复设置 " + field);
      used.add(field);
      text(item.label, path + ".label");
      text(item.hint, path + ".hint");
      const options = item.options;
      check(
        Array.isArray(options) && options.length,
        path + " 需要至少一项可选值",
      );
      for (const option of options) text(option, path + ".options");
      check(new Set(options).size === options.length, path + " 存在重复选项");
    }
  }
  if (raw.guide !== undefined) {
    object(raw.guide, ["title", "summary", "steps"], "guide");
    text(raw.guide.title, "guide.title");
    text(raw.guide.summary, "guide.summary");
  }
  check(used.size || raw.guide, "插件需要提供设置或入门引导");
  const plugin = raw as GamePlugin;
  compileSteps(plugin);
  return plugin;
}

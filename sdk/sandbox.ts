import { defaultGameId } from "./compat/games";
import { validateCompatibility, type PluginCompatibility } from "./versions";
import { pages as hostPages } from "./compat/pages";
import type { Page } from "./compat/model";
import type { Lesson, Scene } from "./compat/onboarding";

export const pluginApiVersion = 2;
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

export const pages = Object.keys(hostPages) as Page[];
export const tabIcons = [
  "activity",
  "calendar",
  "chart",
  "clipboard",
  "flag",
  "grid",
  "map",
  "notebook",
  "puzzle",
  "target",
  "timer",
  "trophy",
  "users",
] as const;
export const entryPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.html$/;
export type PluginTab = {
  id: string;
  label: string;
  icon: (typeof tabIcons)[number];
  hint: string;
  entry: string;
  showOnHome?: boolean;
};
export type PluginPreference = {
  key: string;
  label: string;
  hint: string;
  scope: Scope;
} & (
  | { type: "toggle"; default: boolean }
  | { type: "text"; default: string }
  | { type: "select"; options: string[]; default: string }
);
export type TabRoute = `tab:${string}`;
export function tabRoute(tab: PluginTab): TabRoute {
  return `tab:${tab.id}`;
}
export type PluginTarget =
  | `nav.${(typeof pages)[number]}`
  | `tab.${string}`
  | `settings.${Scope | "plugin"}`
  | `default.${Field}`
  | "manual"
  | "title"
  | "finish";
export type PluginStep = Pick<Lesson, "id" | "chapter" | "title" | "text"> & {
  target: PluginTarget;
};
export type GamePlugin = {
  $schema?: typeof pluginSchema;
  apiVersion: 1 | typeof pluginApiVersion;
  compatibility?: PluginCompatibility;
  id: string;
  name: string;
  settings?: PluginSetting[];
  tabs?: PluginTab[];
  preferences?: PluginPreference[];
  permissions?: ("records:read" | "state:write")[];
  guide?: { title: string; summary: string; steps: PluginStep[] };
};
export type BundledPlugin = GamePlugin & {
  documents?: Record<string, string>;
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
      !/[\u0000-\u001f\u007f\u2028\u2029]/.test(value),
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

function options(value: unknown, path: string): asserts value is string[] {
  check(Array.isArray(value) && value.length, path + " 需要至少一项可选值");
  for (const option of value) text(option, path + ".options");
  check(new Set(value).size === value.length, path + " 存在重复选项");
}

function validateWorkspace(raw: Record<string, unknown>) {
  if (raw.tabs !== undefined) {
    check(Array.isArray(raw.tabs) && raw.tabs.length, "tabs 需要至少一个页面");
    const used = new Set<string>(pages);
    const labelKey = (s: string) =>
      s
        .normalize("NFKC")
        .replace(/[\s\u200b-\u200f]/gu, "")
        .toLowerCase();
    const labels = new Set(Object.values(hostPages).map(labelKey));
    for (const [i, tab] of raw.tabs.entries()) {
      const path = "tabs[" + i + "]";
      object(tab, ["id", "label", "hint", "icon", "entry", "showOnHome"], path);
      slug(tab.id, path + ".id");
      check(
        !used.has(tab.id) && !reservedIds.includes(tab.id),
        path + " 页面 ID 冲突 " + tab.id,
      );
      used.add(tab.id);
      text(tab.label, path + ".label");
      const label = labelKey(tab.label);
      check(
        label && !labels.has(label),
        path + " 导航名称为空或重复 " + tab.label,
      );
      labels.add(label);
      text(tab.hint, path + ".hint");
      check(
        tabIcons.some((icon) => icon === tab.icon),
        path + ".icon 不是已注册图标",
      );
      text(tab.entry, path + ".entry");
      check(
        entryPattern.test(tab.entry),
        path + ".entry 应为插件目录内的小写 HTML 文件名",
      );
      check(
        tab.showOnHome === undefined || typeof tab.showOnHome === "boolean",
        path + ".showOnHome 应为布尔值",
      );
    }
  }
  if (raw.permissions !== undefined) {
    const values = raw.permissions;
    check(
      !!raw.tabs &&
        Array.isArray(values) &&
        values.every((v) => v === "records:read" || v === "state:write") &&
        new Set(values).size === values.length,
      "permissions 仅支持页面使用 records:read 和 state:write，不能重复",
    );
  }
  if (raw.preferences === undefined) return;
  check(
    !!raw.tabs && Array.isArray(raw.preferences),
    "preferences 需要页面和偏好数组",
  );
  const keys = new Set<string>();
  for (const [i, pref] of raw.preferences.entries()) {
    const path = "preferences[" + i + "]";
    object(
      pref,
      ["key", "type", "scope", "label", "hint", "default", "options"],
      path,
    );
    slug(pref.key, path + ".key");
    check(
      !keys.has(pref.key) && !reservedIds.includes(pref.key),
      path + " 偏好键重复或保留",
    );
    keys.add(pref.key);
    text(pref.label, path + ".label");
    text(pref.hint, path + ".hint");
    check(
      pref.scope === "game" || pref.scope === "profile",
      path + ".scope 应为 game 或 profile",
    );
    if (pref.type === "select") {
      options(pref.options, path);
      text(pref.default, path + ".default");
      check(pref.options.includes(pref.default), path + ".default 不在选项中");
    } else {
      check(pref.options === undefined, path + " 仅 select 支持 options");
      if (pref.type === "toggle")
        check(typeof pref.default === "boolean", path + ".default 应为布尔值");
      else
        check(
          pref.type === "text" &&
            typeof pref.default === "string" &&
            !/[\r\n]/.test(pref.default),
          path + " 需要 text 类型和单行默认值",
        );
    }
  }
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
  const lessons = steps.map((step, index): Lesson => {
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
    const tab = plugin.tabs?.find((t) => target === "tab." + t.id);
    if (tab) return at("nav-tab-" + tab.id, undefined, tabRoute(tab));
    if (target === "manual" && scene === "home")
      return at("manual", undefined, "editor");
    if (
      scene === "settings" ||
      scene === "game-settings" ||
      scene === "plugin-settings"
    ) {
      if (target === "settings.game")
        return at("game-settings", undefined, "game-settings");
      if (target === "settings.profile")
        return at("profile-settings", undefined, "settings");
      if (target === "settings.plugin" && plugin.apiVersion === 2)
        return at("plugin-settings", undefined, "plugin-settings");
      const setting = plugin.settings?.find(
        (s) => target === "default." + s.field,
      );
      if (
        setting &&
        (plugin.apiVersion === 1
          ? (setting.scope === "game") === (scene === "game-settings")
          : scene === "plugin-settings")
      )
        return at("plugin-" + setting.field, "select");
    }
    throw new Error(path + " 在 " + scene + " 无法操作 " + target);
  });
  if (plugin.apiVersion === 2) return lessons;
  // Keep v1 progress keys and insert the navigation needed by the new settings tab.
  return lessons.flatMap((lesson, i): Lesson[] => {
    const fromPlugin = lessons[i - 1]?.action === "select";
    const current = fromPlugin
      ? { ...lesson, scene: "plugin-settings" as const }
      : lesson;
    if (lesson.action !== "select" || fromPlugin) return [current];
    return [
      {
        id: "legacy-" + lesson.id,
        chapter: lesson.chapter,
        title: "打开插件设置",
        text: "插件的个人和游戏默认值已移到「插件设置」。",
        target: '[data-guide="plugin-settings"]',
        scene: lesson.scene,
      },
      { ...lesson, scene: "plugin-settings" },
    ];
  });
}

export function parseGamePlugin(raw: unknown): GamePlugin {
  object(
    raw,
    [
      "$schema",
      "apiVersion",
      "compatibility",
      "id",
      "name",
      "settings",
      "guide",
      "tabs",
      "preferences",
      "permissions",
    ],
    "插件",
  );
  check(
    raw.$schema === undefined || raw.$schema === pluginSchema,
    "请使用项目内的游戏插件 Schema",
  );
  check(
    raw.apiVersion === 1 || raw.apiVersion === pluginApiVersion,
    "不支持的 apiVersion",
  );
  if (raw.compatibility !== undefined) validateCompatibility(raw.compatibility);
  if (raw.apiVersion === 1)
    check(
      !("tabs" in raw || "preferences" in raw || "permissions" in raw),
      "页面、偏好和权限需要 apiVersion 2",
    );
  else validateWorkspace(raw);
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
      options(item.options, path);
    }
  }
  if (raw.guide !== undefined) {
    object(raw.guide, ["title", "summary", "steps"], "guide");
    text(raw.guide.title, "guide.title");
    text(raw.guide.summary, "guide.summary");
  }
  check(used.size || raw.guide || raw.tabs, "插件需要提供设置、页面或入门引导");
  const plugin = raw as GamePlugin;
  compileSteps(plugin);
  return plugin;
}

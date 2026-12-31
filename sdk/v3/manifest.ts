import {
  entryPattern,
  fields,
  idPattern,
  pages,
  pluginApiVersion,
  parseGamePlugin,
  tabIcons,
  type GamePlugin,
  type PluginPreference,
  type PluginSetting,
  type PluginStep,
  type PluginTab,
} from "../../src/plugins/api";
import { validateCompatibility, type PluginCompatibility } from "../versions";

export { validateCompatibility, type PluginCompatibility } from "../versions";

export const pluginApiVersionV3 = 3 as const;
export const supportedPluginApis = [1, pluginApiVersion, pluginApiVersionV3] as const;

export const pluginPermissionsV3 = [
  "records:read",
  "records:write",
  "collections",
  "video:scan",
  "network",
  "credentials",
  "state:write",
] as const;

export type PluginPermissionV3 = (typeof pluginPermissionsV3)[number];

export type ProxyRouteSpec = {
  id: string;
  method: "GET" | "POST";
  path: string;
  upstream: string;
  description?: string;
};

export type CredentialSiteSpec = {
  id: string;
  label: string;
  origin: string;
  kind?: "token" | "api-key" | "cookie" | "custom";
  hint?: string;
};

export type FontSpec = {
  family: string;
  src: string;
  weight?: string;
  style?: "normal" | "italic";
};

export type ImageDirSpec = {
  dir: string;
  count?: number;
};

export type LicenseSpec = {
  name: string;
  file: string;
  spdx?: string;
  templateId?: string;
};

export type PluginTabSpec = Omit<PluginTab, "entry"> & {
  entry?: string;
  route?: string;
};

export type GamePluginManifestV3 = {
  $schema?: string;
  apiVersion: 3;
  id: string;
  name: string;
  version: string;
  compatibility?: PluginCompatibility;
  runtime: "module" | "sandbox";
  builtin?: boolean;
  entry: string;
  permissions?: PluginPermissionV3[];
  network?: {
    direct?: string[];
    proxy?: ProxyRouteSpec[];
    credentials?: CredentialSiteSpec[];
  };
  assets?: {
    fonts?: FontSpec[];
    images?: ImageDirSpec[];
    licenses?: LicenseSpec[];
  };
  tabs?: PluginTabSpec[];
  settings?: PluginSetting[];
  preferences?: PluginPreference[];
  guide?: {
    title: string;
    summary: string;
    steps: PluginStep[];
  };
};

const protoKeys = new Set(["__proto__", "prototype", "constructor"]);
export const reservedIdsV3: ReadonlySet<string> = new Set([
  "app",
  "generic",
  "prototype",
  "constructor",
  "__proto__",
]);
export const pluginVersionPattern =
  /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const controlChars = /[\u0000-\u001f\u007f]/;
const lineBreakOrControl = /[\u0000-\u001f\u007f\u2028\u2029]/;
const moduleEntryPattern = /\.(?:js|mjs)$/i;
const sandboxEntryPattern = /\.html$/i;

function check(valid: unknown, message: string): asserts valid {
  if (!valid) throw new Error(message);
}

export function isPrototypeKey(key: string): boolean {
  return protoKeys.has(key);
}

export function hasPrototypeKey(value: object): boolean {
  for (const key of Object.keys(value)) {
    if (protoKeys.has(key)) return true;
  }
  for (const key of protoKeys) {
    if (Object.hasOwn(value, key)) return true;
  }
  return false;
}

export function isSafeRelPath(path: string): boolean {
  if (typeof path !== "string" || !path.length) return false;
  if (controlChars.test(path)) return false;
  if (path.includes("\\") || path.includes(":")) return false;
  if (path.startsWith("/") || path.endsWith("/")) return false;
  const segments = path.split("/");
  for (const segment of segments) {
    if (!segment.length || segment === "." || segment === "..") return false;
    if (protoKeys.has(segment)) return false;
  }
  return true;
}

function assertObject(
  value: unknown,
  allowedKeys: readonly string[],
  path: string,
): asserts value is Record<string, unknown> {
  check(
    value !== null && typeof value === "object" && !Array.isArray(value),
    path + " 应为对象",
  );
  check(!hasPrototypeKey(value), path + " 包含禁止的原型键");
  for (const key of Object.keys(value)) {
    check(allowedKeys.includes(key), path + " 不支持字段 " + key);
  }
}

function assertText(value: unknown, path: string): asserts value is string {
  check(
    typeof value === "string" &&
      value.length > 0 &&
      value.trim() === value &&
      !lineBreakOrControl.test(value),
    path + " 应为非空单行文字，首尾不能有空格",
  );
}

function assertSlug(value: unknown, path: string): asserts value is string {
  assertText(value, path);
  check(!protoKeys.has(value), path + " 包含禁止的原型键");
  check(
    idPattern.test(value),
    path + " 需要小写字母开头，只允许小写字母、数字和连字符",
  );
}

function assertOptions(value: unknown, path: string): asserts value is string[] {
  check(Array.isArray(value) && value.length > 0, path + " 需要至少一项可选值");
  for (const option of value) assertText(option, path + ".options");
  check(new Set(value).size === value.length, path + " 存在重复选项");
}

function assertHttpsUrl(
  value: unknown,
  path: string,
  originOnly: boolean,
): URL {
  assertText(value, path);
  check(
    !/[\s\\*]/.test(value),
    path + " 不得包含空白、反斜杠或通配符",
  );
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(path + " 不是有效的 HTTPS 地址");
  }
  check(url.protocol === "https:", path + " 仅允许 HTTPS 协议");
  check(!url.username && !url.password, path + " 不得包含账号或密码");
  check(!!url.hostname && !url.hostname.includes("*"), path + " 域名无效");
  check(!url.search && !url.hash, path + " 不得包含查询参数或片段");
  if (originOnly) {
    check(
      url.pathname === "/" && value === url.origin,
      path + " 应为不含路径的规范 HTTPS 源地址",
    );
  }
  return url;
}

function assertRoutePath(value: unknown, path: string): asserts value is string {
  assertText(value, path);
  check(value.startsWith("/") && value.length > 1, path + " 应以 / 开头且非空");
  check(!value.startsWith("//"), path + " 不得为协议相对路径");
  check(
    !/[\s\\?#*]/.test(value),
    path + " 不得包含空白、反斜杠、查询参数、片段或通配符",
  );
  const segments = value.slice(1).split("/");
  for (const segment of segments) {
    check(
      segment.length > 0 &&
        segment !== "." &&
        segment !== ".." &&
        !protoKeys.has(segment),
      path + " 包含非法路径段",
    );
  }
}

function assertSafeRoute(value: unknown, path: string): asserts value is string {
  assertText(value, path);
  check(isSafeRelPath(value), path + " 包含非法路由段");
  for (const segment of value.split("/")) {
    check(idPattern.test(segment), path + " 路由段应为小写字母、数字和连字符");
  }
}

function validateNetwork(raw: unknown) {
  assertObject(raw, ["direct", "proxy", "credentials"], "network");
  if (raw.direct !== undefined) {
    check(Array.isArray(raw.direct), "network.direct 应为数组");
    const seen = new Set<string>();
    for (const [i, item] of raw.direct.entries()) {
      const path = "network.direct[" + i + "]";
      assertHttpsUrl(item, path, false);
      check(!seen.has(item), path + " 存在重复地址");
      seen.add(item);
    }
  }
  if (raw.proxy !== undefined) {
    check(Array.isArray(raw.proxy), "network.proxy 应为数组");
    const ids = new Set<string>();
    const routes = new Set<string>();
    for (const [i, item] of raw.proxy.entries()) {
      const path = "network.proxy[" + i + "]";
      assertObject(
        item,
        ["id", "method", "path", "upstream", "description"],
        path,
      );
      assertSlug(item.id, path + ".id");
      check(!ids.has(item.id), path + " 路由 ID 重复");
      ids.add(item.id);
      check(
        item.method === "GET" || item.method === "POST",
        path + ".method 仅支持 GET 或 POST",
      );
      assertRoutePath(item.path, path + ".path");
      const routeKey = item.method + " " + item.path;
      check(!routes.has(routeKey), path + " 路由重复");
      routes.add(routeKey);
      assertHttpsUrl(item.upstream, path + ".upstream", false);
      if (item.description !== undefined) {
        assertText(item.description, path + ".description");
      }
    }
  }
  if (raw.credentials !== undefined) {
    check(Array.isArray(raw.credentials), "network.credentials 应为数组");
    const ids = new Set<string>();
    for (const [i, item] of raw.credentials.entries()) {
      const path = "network.credentials[" + i + "]";
      assertObject(item, ["id", "label", "origin", "kind", "hint"], path);
      assertSlug(item.id, path + ".id");
      check(!ids.has(item.id), path + " 凭证站点 ID 重复");
      ids.add(item.id);
      assertText(item.label, path + ".label");
      assertHttpsUrl(item.origin, path + ".origin", true);
      if (item.kind !== undefined) {
        check(
          item.kind === "token" ||
            item.kind === "api-key" ||
            item.kind === "cookie" ||
            item.kind === "custom",
          path + ".kind 无效",
        );
      }
      if (item.hint !== undefined) assertText(item.hint, path + ".hint");
    }
  }
}

function validateAssets(raw: unknown) {
  assertObject(raw, ["fonts", "images", "licenses"], "assets");
  if (raw.fonts !== undefined) {
    check(Array.isArray(raw.fonts), "assets.fonts 应为数组");
    for (const [i, item] of raw.fonts.entries()) {
      const path = "assets.fonts[" + i + "]";
      assertObject(item, ["family", "src", "weight", "style"], path);
      assertText(item.family, path + ".family");
      assertText(item.src, path + ".src");
      check(isSafeRelPath(item.src), path + ".src 必须为安全的相对路径");
      if (item.weight !== undefined) assertText(item.weight, path + ".weight");
      if (item.style !== undefined) {
        check(
          item.style === "normal" || item.style === "italic",
          path + ".style 仅支持 normal 或 italic",
        );
      }
    }
  }
  if (raw.images !== undefined) {
    check(Array.isArray(raw.images), "assets.images 应为数组");
    for (const [i, item] of raw.images.entries()) {
      const path = "assets.images[" + i + "]";
      assertObject(item, ["dir", "count"], path);
      assertText(item.dir, path + ".dir");
      check(isSafeRelPath(item.dir), path + ".dir 必须为安全的相对路径");
      if (item.count !== undefined) {
        check(
          typeof item.count === "number" &&
            Number.isInteger(item.count) &&
            item.count > 0,
          path + ".count 应为正整数",
        );
      }
    }
  }
  if (raw.licenses !== undefined) {
    check(Array.isArray(raw.licenses), "assets.licenses 应为数组");
    for (const [i, item] of raw.licenses.entries()) {
      const path = "assets.licenses[" + i + "]";
      assertObject(item, ["name", "file", "spdx", "templateId"], path);
      assertText(item.name, path + ".name");
      assertText(item.file, path + ".file");
      check(isSafeRelPath(item.file), path + ".file 必须为安全的相对路径");
      if (item.spdx !== undefined) assertText(item.spdx, path + ".spdx");
      if (item.templateId !== undefined) {
        assertText(item.templateId, path + ".templateId");
        check(
          /^[a-z0-9][a-z0-9_-]*$/.test(item.templateId),
          path + ".templateId 须为小写字母、数字、连字符或下划线",
        );
      }
    }
  }
}

function validateTabsV3(raw: unknown, runtime: "module" | "sandbox") {
  check(Array.isArray(raw) && raw.length > 0, "tabs 需要至少一个页面");
  const usedIds = new Set<string>(pages);
  for (const [i, tab] of raw.entries()) {
    const path = "tabs[" + i + "]";
    assertObject(
      tab,
      ["id", "label", "hint", "icon", "entry", "route", "showOnHome"],
      path,
    );
    assertSlug(tab.id, path + ".id");
    check(
      !usedIds.has(tab.id) && !reservedIdsV3.has(tab.id),
      path + " 页面 ID 冲突 " + tab.id,
    );
    usedIds.add(tab.id);
    assertText(tab.label, path + ".label");
    assertText(tab.hint, path + ".hint");
    check(
      tabIcons.some((icon) => icon === tab.icon),
      path + ".icon 不是已注册图标",
    );
    if (runtime === "sandbox") {
      assertText(tab.entry, path + ".entry");
      check(
        isSafeRelPath(tab.entry) &&
          (entryPattern.test(tab.entry) || sandboxEntryPattern.test(tab.entry)),
        path + ".entry 应为安全的相对 HTML 路径",
      );
    } else if (tab.entry !== undefined) {
      assertText(tab.entry, path + ".entry");
      check(isSafeRelPath(tab.entry), path + ".entry 必须为安全的相对路径");
    }
    if (tab.route !== undefined) {
      assertSafeRoute(tab.route, path + ".route");
    }
    if (tab.showOnHome !== undefined) {
      check(typeof tab.showOnHome === "boolean", path + ".showOnHome 应为布尔值");
    }
  }
}

function validateSettingsV3(raw: unknown): Set<string> {
  const used = new Set<string>();
  check(Array.isArray(raw), "settings 应为数组");
  for (const [index, item] of raw.entries()) {
    const path = "settings[" + index + "]";
    assertObject(item, ["scope", "field", "label", "hint", "options"], path);
    check(
      item.scope === "game" || item.scope === "profile",
      path + ".scope 仅支持 game 或 profile",
    );
    const field = fields.find((f) => item.field === f);
    check(field, path + " 未知的手记字段");
    check(!used.has(field), path + " 重复设置 " + field);
    used.add(field);
    assertText(item.label, path + ".label");
    assertText(item.hint, path + ".hint");
    assertOptions(item.options, path);
  }
  return used;
}

function validatePreferencesV3(raw: unknown) {
  check(Array.isArray(raw), "preferences 应为数组");
  const keys = new Set<string>();
  for (const [i, pref] of raw.entries()) {
    const path = "preferences[" + i + "]";
    assertObject(
      pref,
      ["key", "type", "scope", "label", "hint", "default", "options"],
      path,
    );
    assertSlug(pref.key, path + ".key");
    check(
      !keys.has(pref.key) && !reservedIdsV3.has(pref.key),
      path + " 偏好键重复或保留",
    );
    keys.add(pref.key);
    assertText(pref.label, path + ".label");
    assertText(pref.hint, path + ".hint");
    check(
      pref.scope === "game" || pref.scope === "profile",
      path + ".scope 应为 game 或 profile",
    );
    if (pref.type === "select") {
      assertOptions(pref.options, path);
      assertText(pref.default, path + ".default");
      check(
        pref.options.includes(pref.default),
        path + ".default 不在选项中",
      );
    } else {
      check(pref.options === undefined, path + " 仅 select 支持 options");
      if (pref.type === "toggle") {
        check(
          typeof pref.default === "boolean",
          path + ".default 应为布尔值",
        );
      } else {
        check(
          pref.type === "text" &&
            typeof pref.default === "string" &&
            !/[\r\n]/.test(pref.default),
          path + " 需要 text 类型和单行默认值",
        );
      }
    }
  }
}

function validateGuideV3(
  raw: unknown,
  tabs: readonly PluginTabSpec[] | undefined,
  settingFields: Set<string>,
) {
  assertObject(raw, ["title", "summary", "steps"], "guide");
  assertText(raw.title, "guide.title");
  assertText(raw.summary, "guide.summary");
  check(
    Array.isArray(raw.steps) && raw.steps.length >= 2,
    "guide.steps 需要操作步骤和结束步骤",
  );
  const ids = new Set<string>();
  const chapters = new Set<string>();
  const tabTargets = new Set((tabs ?? []).map((t) => "tab." + t.id));
  const pageTargets = new Set(pages.map((p) => "nav." + p));
  const fixedTargets = new Set([
    "settings.profile",
    "settings.game",
    "settings.plugin",
    "manual",
    "title",
    "finish",
  ]);
  for (const [index, step] of raw.steps.entries()) {
    const path = "guide.steps[" + index + "]";
    assertObject(step, ["id", "chapter", "title", "text", "target"], path);
    assertSlug(step.id, path + ".id");
    check(!ids.has(step.id), path + " 重复步骤 " + step.id);
    ids.add(step.id);
    assertText(step.chapter, path + ".chapter");
    assertText(step.title, path + ".title");
    assertText(step.text, path + ".text");
    assertText(step.target, path + ".target");
    const prev = raw.steps[index - 1] as Record<string, unknown> | undefined;
    if (prev?.chapter !== step.chapter) {
      check(!chapters.has(step.chapter), path + " 同一章节的步骤必须相邻");
      chapters.add(step.chapter);
    }
    const isDefaultTarget =
      step.target.startsWith("default.") &&
      settingFields.has(step.target.slice("default.".length));
    check(
      fixedTargets.has(step.target) ||
        pageTargets.has(step.target) ||
        tabTargets.has(step.target) ||
        isDefaultTarget,
      path + ".target 无效 " + step.target,
    );
    check(
      (step.target === "finish") === (index === raw.steps.length - 1),
      path + " 仅最后一步必须使用 finish",
    );
  }
}

export function parseManifestV3(raw: unknown): GamePluginManifestV3 {
  assertObject(
    raw,
    [
      "$schema",
      "apiVersion",
      "id",
      "name",
      "version",
      "compatibility",
      "runtime",
      "builtin",
      "entry",
      "permissions",
      "network",
      "assets",
      "tabs",
      "settings",
      "preferences",
      "guide",
    ],
    "插件",
  );
  if (raw.$schema !== undefined) assertText(raw.$schema, "$schema");
  check(raw.apiVersion === pluginApiVersionV3, "apiVersion 必须为 3");
  assertSlug(raw.id, "插件 ID");
  check(!reservedIdsV3.has(raw.id), "保留的插件 ID " + raw.id);
  assertText(raw.name, "name");
  assertText(raw.version, "version");
  check(pluginVersionPattern.test(raw.version), "version 必须符合 SemVer 格式");
  if (raw.compatibility !== undefined) validateCompatibility(raw.compatibility);
  check(
    raw.runtime === "module" || raw.runtime === "sandbox",
    "runtime 仅支持 module 或 sandbox",
  );
  if (raw.builtin !== undefined) {
    check(typeof raw.builtin === "boolean", "builtin 应为布尔值");
  }
  assertText(raw.entry, "entry");
  check(isSafeRelPath(raw.entry), "entry 必须为安全的相对路径");
  const hasTabs = Array.isArray(raw.tabs) && raw.tabs.length > 0;
  if (raw.runtime === "module") {
    check(
      moduleEntryPattern.test(raw.entry),
      "module 插件的 entry 必须为 .js 或 .mjs 文件",
    );
  } else if (!hasTabs) {
    check(
      sandboxEntryPattern.test(raw.entry),
      "sandbox 插件在未声明 tabs 时 entry 必须为 .html 文件",
    );
  }
  if (raw.permissions !== undefined) {
    check(Array.isArray(raw.permissions), "permissions 应为数组");
    const allowed = new Set<string>(pluginPermissionsV3);
    const seen = new Set<string>();
    for (const [i, perm] of raw.permissions.entries()) {
      const path = "permissions[" + i + "]";
      check(typeof perm === "string" && allowed.has(perm), path + " 权限无效");
      check(!seen.has(perm), path + " 权限重复");
      seen.add(perm);
    }
  }
  if (raw.network !== undefined) validateNetwork(raw.network);
  if (raw.assets !== undefined) validateAssets(raw.assets);
  if (raw.tabs !== undefined) validateTabsV3(raw.tabs, raw.runtime);
  const settingFields =
    raw.settings !== undefined ? validateSettingsV3(raw.settings) : new Set<string>();
  if (raw.preferences !== undefined) validatePreferencesV3(raw.preferences);
  if (raw.guide !== undefined) {
    validateGuideV3(
      raw.guide,
      raw.tabs as PluginTabSpec[] | undefined,
      settingFields,
    );
  }
  return raw as GamePluginManifestV3;
}

export function parseAnyPluginManifest(
  raw: unknown,
): GamePlugin | GamePluginManifestV3 {
  check(
    raw !== null && typeof raw === "object" && !Array.isArray(raw),
    "插件 应为对象",
  );
  check(!hasPrototypeKey(raw), "插件 包含禁止的原型键");
  const api = (raw as Record<string, unknown>).apiVersion;
  check(supportedPluginApis.some((value) => value === api),
    "不支持的 apiVersion，请更新 Matchstamp 或使用兼容的插件版本。");
  if (api === pluginApiVersionV3) {
    return parseManifestV3(raw);
  }
  return parseGamePlugin(raw);
}

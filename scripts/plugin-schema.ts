import {
  fields,
  idPattern,
  entryPattern,
  tabIcons,
  pages,
  pluginApiVersion,
  pluginSchema,
  reservedIds,
  type PluginTarget,
} from "../src/plugins/api";
import {
  pluginApiVersionV3,
  pluginPermissionsV3,
  pluginVersionPattern,
  reservedIdsV3,
} from "../sdk/v3/manifest";
import { stableVersionPattern } from "../sdk/versions";

export const targets: PluginTarget[] = [
  ...pages.map((page) => `nav.${page}` as const),
  "settings.profile",
  "settings.game",
  "settings.plugin",
  ...fields.map((field) => `default.${field}` as const),
  "manual",
  "title",
  "finish",
];
const text = { $ref: "#/definitions/text" };
const step = {
  type: "object",
  additionalProperties: false,
  required: ["id", "chapter", "title", "text", "target"],
  properties: {
    id: {
      type: "string",
      pattern: idPattern.source,
      description: "调整章节时保留原步骤 ID，方便继续练习。",
    },
    chapter: text,
    title: text,
    text,
    target: {
      type: "string",
      anyOf: [
        { enum: targets },
        { pattern: "^tab\\." + idPattern.source.slice(1) },
      ],
      description: "由宿主定位的真实控件，使用 plugin:check 检查页面顺序。",
    },
  },
};
const setting = {
  type: "object",
  additionalProperties: false,
  required: ["scope", "field", "label", "hint", "options"],
  properties: {
    scope: {
      enum: ["profile", "game"],
      description: "profile 只影响当前档案，game 由本游戏各档案共享。",
    },
    field: {
      enum: fields,
      description: "新对局预填的模式、场地或角色字段。同一字段仅声明一次。",
    },
    label: text,
    hint: text,
    options: { type: "array", minItems: 1, uniqueItems: true, items: text },
  },
};

const tab = {
  type: "object",
  additionalProperties: false,
  required: ["id", "label", "icon", "hint", "entry"],
  properties: {
    id: {
      type: "string",
      pattern: idPattern.source,
      not: { enum: [...reservedIds, ...pages] },
    },
    label: text,
    hint: text,
    icon: { enum: tabIcons },
    entry: { type: "string", pattern: entryPattern.source },
    showOnHome: { type: "boolean" },
  },
};
const preference = {
  type: "object",
  additionalProperties: false,
  required: ["key", "label", "hint", "type", "scope", "default"],
  properties: {
    key: {
      type: "string",
      pattern: idPattern.source,
      not: { enum: reservedIds },
    },
    label: text,
    hint: text,
    scope: setting.properties.scope,
    type: { enum: ["toggle", "select", "text"] },
    options: setting.properties.options,
    default: { type: ["boolean", "string"] },
  },
  oneOf: [
    {
      properties: { type: { const: "toggle" }, default: { type: "boolean" } },
      not: { required: ["options"] },
    },
    {
      properties: {
        type: { const: "text" },
        default: { type: "string", pattern: "^[^\\r\\n]*$" },
      },
      not: { required: ["options"] },
    },
    {
      properties: { type: { const: "select" }, default: text },
      required: ["options"],
    },
  ],
};

const positive = {
  type: "integer",
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
};
const stable = {
  type: "string",
  maxLength: 100,
  pattern: stableVersionPattern.source,
};
const slug = { type: "string", pattern: idPattern.source };
const object = (
  properties: Record<string, unknown>,
  required: string[] = [],
) => ({
  type: "object",
  additionalProperties: false,
  ...(required.length ? { required } : {}),
  properties,
});
const array = (items: object) => ({ type: "array", items });
const relative = {
  type: "string",
  pattern:
    "^(?!/)(?!.*(?:^|/)(?:\\.{1,2}|__proto__|prototype|constructor)(?:/|$))[^\\\\:\\u0000-\\u001f\\u007f/]+(?:/[^\\\\:\\u0000-\\u001f\\u007f/]+)*$",
};
const html = { ...relative, allOf: [{ pattern: "\\.[hH][tT][mM][lL]$" }] };
const endpoint = { type: "string", format: "uri", pattern: "^https:" };
const compatibility = object(
  {
    minHost: { ...stable, description: "最低软件版本，包含此版本。" },
    beforeHost: { ...stable, description: "软件版本上界，不包含此版本。" },
    vaultVersions: { ...array(positive), minItems: 1, uniqueItems: true },
    stateVersion: {
      ...positive,
      default: 1,
      description: "插件本机设置的格式版本。",
    },
  },
  ["minHost", "vaultVersions"],
);

export const schema = {
  title: "Matchstamp 游戏插件",
  type: "object",
  additionalProperties: false,
  required: ["apiVersion", "id", "name", "compatibility"],
  anyOf: [
    { required: ["tabs"] },
    { required: ["guide"] },
    { required: ["settings"], properties: { settings: { minItems: 1 } } },
  ],
  allOf: [
    {
      if: { properties: { apiVersion: { const: 1 } } },
      then: {
        properties: {
          tabs: false,
          permissions: false,
          preferences: false,
          guide: {
            properties: {
              steps: {
                items: {
                  properties: {
                    target: {
                      enum: targets.filter((t) => t !== "settings.plugin"),
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    {
      if: {
        anyOf: [{ required: ["preferences"] }, { required: ["permissions"] }],
      },
      then: { required: ["tabs"] },
    },
  ],
  definitions: {
    text: {
      type: "string",
      minLength: 1,
      pattern: "^(?!\\s)(?!.*\\s$)[^\\u0000-\\u001f\\u007f\\u2028\\u2029]+$",
    },
  },
  properties: {
    $schema: { const: pluginSchema },
    apiVersion: { enum: [1, pluginApiVersion] },
    compatibility,
    id: {
      type: "string",
      pattern: idPattern.source,
      not: { enum: reservedIds },
    },
    name: text,
    tabs: { type: "array", minItems: 1, items: tab },
    permissions: {
      type: "array",
      uniqueItems: true,
      items: { enum: ["records:read", "state:write"] },
    },
    preferences: { type: "array", items: preference },
    settings: { type: "array", maxItems: fields.length, items: setting },
    guide: {
      type: "object",
      additionalProperties: false,
      required: ["title", "summary", "steps"],
      properties: {
        title: text,
        summary: text,
        steps: { type: "array", minItems: 2, items: step },
      },
    },
  },
};

export const schemaFile = "docs/game-plugin.schema.json";
export const schemaText = JSON.stringify(schema, null, 2) + "\n";

export const schemaV3 = {
  title: "Matchstamp 游戏插件 v3",
  definitions: schema.definitions,
  ...object(
    {
      $schema: text,
      apiVersion: { const: pluginApiVersionV3 },
      id: { ...slug, not: { enum: [...reservedIdsV3] } },
      name: text,
      version: { type: "string", pattern: pluginVersionPattern.source },
      compatibility,
      runtime: { enum: ["module", "sandbox"] },
      builtin: { type: "boolean" },
      entry: relative,
      permissions: {
        ...array({ enum: pluginPermissionsV3 }),
        uniqueItems: true,
      },
      network: object({
        direct: { ...array(endpoint), uniqueItems: true },
        proxy: array(
          object(
            {
              id: slug,
              method: { enum: ["GET", "POST"] },
              path: text,
              upstream: endpoint,
              description: text,
            },
            ["id", "method", "path", "upstream"],
          ),
        ),
        credentials: array(
          object(
            {
              id: slug,
              label: text,
              origin: endpoint,
              kind: { enum: ["token", "api-key", "cookie", "custom"] },
              hint: text,
            },
            ["id", "label", "origin"],
          ),
        ),
      }),
      assets: object({
        fonts: array(
          object(
            {
              family: text,
              src: relative,
              weight: text,
              style: { enum: ["normal", "italic"] },
            },
            ["family", "src"],
          ),
        ),
        images: array(object({ dir: relative, count: positive }, ["dir"])),
        licenses: array(
          object({ name: text, file: relative, spdx: text, templateId: text }, [
            "name",
            "file",
          ]),
        ),
      }),
      tabs: {
        ...array(
          object(
            {
              ...tab.properties,
              id: { ...slug, not: { enum: [...reservedIdsV3, ...pages] } },
              route: text,
              entry: relative,
            },
            ["id", "label", "hint", "icon"],
          ),
        ),
        minItems: 1,
      },
      preferences: schema.properties.preferences,
      settings: schema.properties.settings,
      guide: schema.properties.guide,
    },
    [
      "apiVersion",
      "id",
      "name",
      "version",
      "runtime",
      "entry",
      "compatibility",
    ],
  ),
  if: { properties: { runtime: { const: "module" } } },
  then: { properties: { entry: { pattern: "\\.[mM]?[jJ][sS]$" } } },
  else: {
    if: { required: ["tabs"] },
    then: {
      properties: {
        tabs: { items: { required: ["entry"], properties: { entry: html } } },
      },
    },
    else: { properties: { entry: html } },
  },
};
export const moduleSchemaFile = "docs/game-plugin-v3.schema.json";
export const moduleSchemaText = JSON.stringify(schemaV3, null, 2) + "\n";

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
      description: "由局刻定位的真实控件，使用 plugin:check 检查页面顺序。",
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

export const schema = {
  title: "Matchstamp 游戏插件",
  type: "object",
  additionalProperties: false,
  required: ["apiVersion", "id", "name"],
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

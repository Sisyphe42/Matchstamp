import {
  fields,
  idPattern,
  pages,
  pluginApiVersion,
  pluginSchema,
  reservedIds,
  type PluginTarget,
} from "../src/plugins/api";

const targets: PluginTarget[] = [
  ...pages.map((page) => `nav.${page}` as const),
  "settings.profile",
  "settings.game",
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
      enum: targets,
      description: "由回场定位的真实控件，使用 plugin:check 检查页面顺序。",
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

export const schema = {
  title: "MatchReel 游戏插件",
  type: "object",
  additionalProperties: false,
  required: ["apiVersion", "id", "name"],
  anyOf: [
    { required: ["guide"] },
    { required: ["settings"], properties: { settings: { minItems: 1 } } },
  ],
  definitions: {
    text: {
      type: "string",
      minLength: 1,
      pattern: "^(?!\\s)(?!.*\\s$)[^\\u0000-\\u001f]+$",
    },
  },
  properties: {
    $schema: { const: pluginSchema },
    apiVersion: { const: pluginApiVersion },
    id: {
      type: "string",
      pattern: idPattern.source,
      not: { enum: reservedIds },
    },
    name: text,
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

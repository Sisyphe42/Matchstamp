import { z } from "zod";

export const sessionMs = 30 * 60_000;

export const chunkSize = 192 * 1024;
export const transferLimit = 256 * 1024 * 1024;
const label = z.string().trim().min(1).max(100);
const handle = z.uuid().describe("当前会话的记录或素材句柄，从列表获取");
const seconds = z
  .number()
  .nonnegative()
  .max(864000)
  .describe("相对录像开头的秒数");
const page = {
  limit: z.int().min(1).max(50).default(20),
  offset: z.int().min(0).max(10000000).default(0),
};
const selection = {
  kind: z
    .enum(["battle", "coop"])
    .default("battle")
    .describe("battle 为对局，coop 为打工"),
  from: z.iso
    .date()
    .optional()
    .describe("起始日，按 Matchstamp 窗口本地日期，含当日"),
  to: z.iso.date().optional().describe("结束日，含当日"),
  mode: label.optional().describe("模式或打工规则，按列表中的值或显示名称匹配"),
  stage: label.optional().describe("场地名称"),
  weapon: label.optional().describe("对局的武器或角色"),
  outcome: z
    .enum(["win", "lose", "other", "clear", "fail"])
    .optional()
    .describe("对局胜负为 win 或 lose，打工为 clear 或 fail，未知为 other"),
  recent: z
    .int()
    .min(1)
    .max(10000)
    .optional()
    .describe("筛选后只取最近 N 条，先于分组和分页"),
  ...page,
};
const key = z
  .uuid()
  .describe("调用方生成的 UUID。相同内容重试时必须复用，新的写入需换新值");
const count = z.int().nonnegative().max(10000000);
const tags = z.array(z.string().trim().min(1).max(40)).max(12);
const span = { time: seconds.optional(), end: seconds.optional() };
const text = z.string().trim().min(1).max(4000);
const version = z
  .uuid()
  .describe("查询返回的当前版本。修改后重新获取，冲突时禁止盲目覆盖");
const edit = {
  handle,
  version,
  title: label.optional(),
  tags: tags.optional(),
};
const range = {
  from: seconds.optional(),
  to: seconds.optional(),
  record: handle.optional(),
};

function orderedQuery(q: { from?: number; to?: number }) {
  return (q.from ?? 0) <= (q.to ?? Infinity);
}
function validSpan(start?: number, end?: number | null) {
  return end == null || start == null || start < end;
}
function changesMarker(q: object) {
  return Object.keys(q).some((key) => key !== "handle" && key !== "version");
}

export const inputs = {
  get_context: z.strictObject({}),
  list_records: z.strictObject(selection),
  get_record: z.strictObject({ handle, ...page }),
  analyze: z.strictObject({
    ...selection,
    groupBy: z
      .enum(["date", "mode", "stage", "weapon", "outcome"])
      .optional()
      .describe("分页只作用于分组，合计覆盖所有筛选结果"),
  }),
  list_media: z.strictObject({
    kind: z.enum(["image", "video", "code"]).optional(),
    record: handle.optional().describe("筛选与该对局或打工关联的素材"),
    ...page,
  }),
  get_media: z.strictObject({
    handle,
    ...page,
    inspect: z
      .boolean()
      .optional()
      .describe("从已载入原件核对宽高和录像时长，不返回画面"),
  }),
  list_highlights: z
    .strictObject({
      ...page,
      ...range,
      media: handle.optional().describe("限定一份录像"),
      state: z.enum(["pending", "accepted", "ignored"]).optional(),
      source: z.enum(["local", "manual", "builtin", "external"]).optional(),
      query: label
        .optional()
        .describe("搜索片段名称、标签和手记，需名称与笔记权限"),
      tag: label.optional().describe("精确匹配标签，需名称与笔记权限"),
      favorite: z.boolean().optional(),
    })
    .refine(orderedQuery, "起始时间不能晚于结束时间。"),
  get_highlight: z.strictObject({ handle, ...page }),
  get_highlight_reel: z.strictObject(page),
  set_highlight_reel: z.strictObject({
    version,
    handles: z
      .array(handle)
      .max(500)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "集锦不能重复添加同一片段。",
      )
      .describe("按播放顺序提交已收录高光的句柄，不可重复，空数组清空集锦"),
  }),
  suggest_highlight: z
    .strictObject({
      handle: handle.describe("原录像句柄"),
      key,
      title: label,
      reason: text,
      start: seconds,
      end: seconds,
      time: seconds.optional().describe("区间中的触发时间，默认取起点"),
    })
    .refine(
      ({ start, end, time = start }) => start <= time && time < end,
      "请提供有效区间，触发点必须在片段内。",
    ),
  update_bookmark: z
    .strictObject({
      ...edit,
      time: seconds.optional(),
      end: seconds.nullable().optional().describe("设为 null 将区间改成时间点"),
    })
    .refine(changesMarker, "请指定要修改的标记字段。")
    .refine(
      ({ time, end }) => validSpan(time, end),
      "请提供有效的书签时间范围。",
    ),
  update_highlight: z
    .strictObject({
      ...edit,
      start: seconds.optional(),
      end: seconds.optional(),
      favorite: z.boolean().optional(),
    })
    .refine(changesMarker, "请指定要修改的高光字段。")
    .refine(
      ({ start, end }) => validSpan(start, end),
      "请提供有效的高光时间范围。",
    ),
  read_media_bytes: z.strictObject({
    handle,
    offset: z
      .int()
      .nonnegative()
      .default(0)
      .describe("原文件字节偏移量，首次从 0 开始"),
    length: z
      .int()
      .positive()
      .max(chunkSize)
      .default(49152)
      .describe("读取的字节数，上限 192 KiB"),
  }),
  write_media_chunk: z.strictObject({
    key,
    name: label
      .regex(/^[^\/\\:*?"<>|\u0000-\u001f]+$/u)
      .describe("只含文件名，扩展名与媒体格式一致"),
    mimeType: z.enum([
      "image/png",
      "image/jpeg",
      "image/webp",
      "video/mp4",
      "video/webm",
    ]),
    size: z.int().positive().max(transferLimit).describe("整份文件的字节数"),
    offset: z
      .int()
      .nonnegative()
      .max(transferLimit)
      .describe("从 0 开始顺序传入每块的字节偏移量"),
    data: z
      .string()
      .min(4)
      .max((4 * chunkSize) / 3)
      .base64()
      .describe("标准 Base64，解码后每块最多 192 KiB"),
  }),
  cancel_media_upload: z.strictObject({ key }),
  read_frames: z.strictObject({
    handle,
    times: z
      .array(seconds)
      .min(1)
      .max(4)
      .optional()
      .describe("读录像时提供 1 到 4 个时间点，图片省略"),
  }),
  get_video_analysis: z
    .strictObject({
      handle,
      ...page,
      section: z
        .enum(["events", "graphs", "cuts", "segments", "hud", "saved"])
        .default("events")
        .describe(
          "事件、趋势图、切镜、候选片段、HUD 或档案中保留的本机线索（saved）",
        ),
      ...range,
      eventKind: z
        .enum(["kill", "death", "switch", "start", "finish", "result", "cut"])
        .optional()
        .describe("仅筛选 events"),
    })
    .refine(orderedQuery, "起始时间不能晚于结束时间。")
    .refine(
      ({ section, eventKind }) => !eventKind || section === "events",
      "事件类型仅适用于 events。",
    ),
  start_video_analysis: z.strictObject({
    handle,
    rerun: z.boolean().optional(),
  }),
  cancel_video_analysis: z.strictObject({ handle }),
  create_match: z.strictObject({
    key,
    time: z
      .int()
      .positive()
      .max(8639999999999999)
      .describe("开局时间，Unix 毫秒"),
    mode: label,
    stage: label,
    weapon: label.optional(),
    result: z.enum(["win", "lose", "other"]),
    lobby: label.optional(),
    duration: seconds.positive().optional(),
    kills: count.optional(),
    assists: count.optional(),
    deaths: count.optional(),
    specials: count.optional(),
    ink: count.optional(),
    title: label.optional(),
  }),
  update_record: z.strictObject({
    handle,
    favorite: z.boolean().optional(),
    addTags: tags
      .min(1)
      .optional()
      .describe("只追加缺少的标签，不删除原有标签"),
  }),
  write_review: z.strictObject({ handle, key, title: label, text, ...span }),
  create_bookmark: z
    .strictObject({
      handle,
      key,
      time: seconds,
      end: seconds.optional(),
      title: label,
      notes: text.optional(),
      tags: tags.optional(),
    })
    .refine(
      ({ time, end }) => validSpan(time, end),
      "请提供有效的书签时间范围。",
    ),
  link_media: z
    .strictObject({
      handle,
      record: handle.describe("要关联的对局句柄"),
      start: seconds.optional(),
      end: seconds.optional(),
      offset: seconds.optional().describe("片段起点对应的局内秒数"),
    })
    .refine(
      ({ start, end }) => validSpan(start, end),
      "请提供有效的关联时间范围。",
    ),
  open: z.strictObject({
    target: z.enum([
      "home",
      "battles",
      "analysis",
      "coop",
      "notes",
      "media",
      "highlight",
      "record",
      "plugin",
    ]),
    handle: handle.optional().describe("打开单条记录或素材时提供"),
    time: seconds.optional(),
    tab: z
      .string()
      .regex(/^[a-z][a-z0-9-]*$/)
      .max(100)
      .optional()
      .describe("打开插件页面时提供已启用的页面 ID"),
  }),
};
export type Query = z.output<typeof inputs.list_records>;
export type Action = keyof typeof inputs;
export type Command = {
  [K in Action]: { action: K; args: z.output<(typeof inputs)[K]> };
}[Action];
export type Result = { data: Record<string, unknown>; images?: string[] };
export type Grant =
  | "privateText"
  | "media"
  | "analysis"
  | "highlights"
  | "editMarkers"
  | "images"
  | "frames"
  | "originals"
  | "upload"
  | "scan"
  | "write"
  | "navigate";
export type Grants = Record<Grant, boolean>;
export const noGrants: Readonly<Grants> = {
  privateText: false,
  media: false,
  analysis: false,
  highlights: false,
  editMarkers: false,
  images: false,
  frames: false,
  originals: false,
  upload: false,
  scan: false,
  write: false,
  navigate: false,
};
export const actions = Object.keys(inputs) as Action[];
export const toolPrefix = "matchstamp_";

// The same requirements drive discovery and browser dispatch.
export const mediaRequirements = {
  list_media: ["media"],
  get_media: ["media"],
  image_preview: ["media", "images"],
  video_frames: ["media", "frames"],
  read_media_bytes: ["media", "originals"],
  write_media_chunk: ["media", "write", "upload"],
  cancel_media_upload: ["media", "write", "upload"],
  get_video_analysis: ["media", "analysis"],
  saved_signals: ["media", "analysis"],
  saved_signal_text: ["media", "analysis", "privateText"],
  start_video_analysis: ["media", "analysis", "scan"],
  cancel_video_analysis: ["media", "analysis", "scan"],
  list_highlights: ["media", "highlights"],
  get_highlight: ["media", "highlights"],
  get_highlight_reel: ["media", "highlights"],
  set_highlight_reel: ["media", "highlights", "write", "editMarkers"],
  suggest_highlight: ["media", "highlights", "write"],
  update_highlight: ["media", "highlights", "write", "editMarkers"],
  update_bookmark: ["media", "write", "editMarkers"],
  create_bookmark: ["media", "write"],
  link_media: ["media", "write"],
  write_media_review: ["media", "write"],
  open_media: ["media", "navigate"],
  open_highlight: ["media", "highlights", "navigate"],
  media_text: ["media", "privateText"],
  derived_highlights: ["media", "highlights", "analysis"],
  highlight_text: ["media", "highlights", "privateText"],
  edit_highlight_text: [
    "media",
    "highlights",
    "write",
    "editMarkers",
    "privateText",
  ],
  edit_bookmark_text: ["media", "write", "editMarkers", "privateText"],
} satisfies Record<string, Grant[]>;

const operations: Partial<Record<keyof typeof mediaRequirements, Action>> = {
  saved_signals: "get_video_analysis",
  saved_signal_text: "get_video_analysis",
  image_preview: "read_frames",
  video_frames: "read_frames",
  open_highlight: "open",
  open_media: "open",
  write_media_review: "write_review",
  media_text: "get_media",
  derived_highlights: "list_highlights",
  highlight_text: "get_highlight",
  edit_highlight_text: "update_highlight",
  edit_bookmark_text: "update_bookmark",
};

export function mediaCapabilities(grants: Grants) {
  return Object.fromEntries(
    Object.entries(mediaRequirements).map(([operation, requires]) => {
      const missing = requires.filter((g) => !grants[g]);
      const action =
        operations[operation as keyof typeof mediaRequirements] ?? operation;
      return [
        operation,
        {
          tool: toolPrefix + action,
          ...(operation === "saved_signals" || operation === "saved_signal_text"
            ? { section: "saved" }
            : {}),
          requires,
          missing,
          available: !missing.length,
        },
      ];
    }),
  );
}

const envelope = z.strictObject({
  id: z.int().positive(),
  action: z.enum(actions),
  args: z.unknown(),
});

export function parseRequest(raw: unknown) {
  const { id, action, args } = envelope.parse(raw);
  const payload = inputs[action].parse(args);
  return { id, command: { action, args: payload } as Command };
}

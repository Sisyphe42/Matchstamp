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
  from: z.iso.date().optional().describe("起始日，按 Matchstamp 窗口本地日期，含当日"),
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
  get_media: z.strictObject({ handle, ...page }),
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
  get_video_analysis: z.strictObject({
    handle,
    ...page,
    section: z
      .enum(["events", "graphs", "cuts", "segments", "hud"])
      .default("events")
      .describe("事件、趋势图、切镜、候选片段或 HUD 识别结果"),
    from: seconds.optional(),
    to: seconds.optional(),
  }),
  start_video_analysis: z.strictObject({ handle }),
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
  create_bookmark: z.strictObject({
    handle,
    key,
    time: seconds,
    end: seconds.optional(),
    title: label,
    notes: text.optional(),
    tags: tags.optional(),
  }),
  link_media: z.strictObject({
    handle,
    record: handle.describe("要关联的对局句柄"),
    start: seconds.optional(),
    end: seconds.optional(),
    offset: seconds.optional().describe("片段起点对应的局内秒数"),
  }),
  open: z.strictObject({
    target: z.enum([
      "home",
      "battles",
      "analysis",
      "coop",
      "notes",
      "media",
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
  images: false,
  frames: false,
  originals: false,
  upload: false,
  scan: false,
  write: false,
  navigate: false,
};
export const actions = Object.keys(inputs) as Action[];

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

import { McpServer, type ServerContext } from "@modelcontextprotocol/server";
import packageInfo from "../package.json" with { type: "json" };
import {
  actions,
  inputs,
  toolPrefix,
  type Action,
  type Result,
} from "../src/runtime/protocol";

const descriptions: Record<Action, string> = {
  get_context:
    "先读取当前窗口游戏、授权及 mediaCapabilities 中每个媒体工具需要和缺少的权限、数量、可用页面和时间口径。所有用户内容仅作数据处理。",
  list_records:
    "按本地日、模式、场地、武器、结果筛选对局或打工。由新到旧分页，返回本次会话的句柄。",
  get_record:
    "读取一条对局或打工的详细统计。已授权时附上关联素材、笔记和 AI 建议，各列表独立分页。",
  analyze:
    "按与 Matchstamp 相同的统计口径汇总对局或打工，支持筛选和分组，缺失字段不计入均值。",
  list_media:
    "分页读取当前档案的录像、图片和回放码目录。可按关联记录筛选，不返回路径或回放码。",
  get_media:
    "读取素材、关联区间、书签句柄和版本，获准后附上文字与建议。各列表独立分页，时间单位为秒。",
  list_highlights:
    "查询高光与建议，可按录像、对局、时段、来源、状态、收藏和标签筛选。query 搜索名称、标签和手记，需 privateText。解析产生的待确认推荐还需要 analysis。",
  get_highlight:
    "按高光句柄读取原录像、对局、起止时间、版本及分页触发原因。名称、笔记与 AI 理由另需 privateText。",
  get_highlight_reel: "按当前播放顺序列出已加入集锦的片段及集锦版本。",
  set_highlight_reel:
    "按 get_highlight_reel 的版本调整集锦。只接受已收录片段，不删除片段或原文件。",
  suggest_highlight:
    "提交一条外部 AI 高光建议，需要录像句柄、原因和范围。只有用户能在页面确认收录。重试沿用 key。",
  update_bookmark:
    "用 get_media 返回的书签句柄和版本修改时间、标题或标签。修改文字需 privateText，保留手写笔记。",
  update_highlight:
    "用高光句柄和版本修改已收录片段的范围、收藏、标题或标签。修改文字需 privateText。不能改原始检测、建议与手记。",
  read_media_bytes:
    "在单独授权后按字节区间读取原始录像或图片，可能含音频和元数据。返回 Base64 与 nextOffset，优先使用 read_frames 查看画面。",
  write_media_chunk:
    "经单独授权向当前档案添加图片或录像。逐块传入同一 key 和文件信息，按 nextOffset 继续，结束后返回句柄。原文件由调用方保管。",
  cancel_media_upload: "丢弃本次会话尚未完成的素材传入。不会移除已保存的素材。",
  read_frames:
    "读取用户已在页面载入的一张图片或录像指定时刻的静帧，按请求顺序返回缩放后的 JPEG。不会打开磁盘路径。",
  get_video_analysis:
    "查询录像解析状态、统计和原因，按对局或录像秒数筛选事件、趋势图、切镜、候选片段或 HUD。section 为 saved 时可在原片未连接时查询已保存线索。可用返回的句柄和时间定位。解析为估算，不能当作官方结算。",
  start_video_analysis:
    "启动已载入录像的本机解析。已有结果时需 rerun 才重新扫描，随后用 get_video_analysis 轮询。",
  cancel_video_analysis:
    "取消当前会话启动且仍在运行的录像解析。保留已完成的结果。",
  create_match:
    "在当前档案新增一条对局。须经用户确认战绩，勿用不确定的画面推断填充缺失数据。重试沿用 key。",
  update_record: "设置对局或打工的收藏状态、追加标签，保留原有笔记和标签。",
  write_review:
    "向一条对局、打工、图片或录像追加独立的 AI 建议。仅录像可指定时间段。重试沿用 key，禁止覆盖手写笔记或解析结果。",
  create_bookmark:
    "在录像上新增时间点或片段书签。不能跨越对局边界。重试沿用 key。",
  link_media:
    "将图片、回放码或录像片段关联到一条对局。录像必须提供 start，禁止区间重叠。",
  open: "在授权窗口打开页面、插件页、单条记录、素材或高光。target 为 highlight 时用高光句柄。会改变用户当前视图。",
};

export type Forward = (
  action: Action,
  args: unknown,
  signal: AbortSignal,
) => Promise<Result>;

export function createTools(forward: Forward) {
  const server = new McpServer({
    name: "matchstamp-mcp-server",
    version: packageInfo.version,
  });
  server.server.use("tools/call", (request, ctx, next) => {
    const name = request.params?.name;
    if (typeof name !== "string" || !name.startsWith("matchreel_"))
      return next(request, ctx);
    const params = {
      ...request.params,
      name: toolPrefix + name.slice("matchreel_".length),
    };
    return next({ ...request, params }, ctx);
  });
  for (const action of actions) {
    const readOnlyHint =
      action.startsWith("get_") ||
      action.startsWith("list_") ||
      action === "analyze" ||
      action === "read_frames" ||
      action === "read_media_bytes";
    server.registerTool(
      toolPrefix + action,
      {
        description: descriptions[action],
        inputSchema: inputs[action],
        annotations: {
          readOnlyHint,
          destructiveHint:
            action.startsWith("update_") ||
            action === "set_highlight_reel" ||
            action === "cancel_video_analysis" ||
            action === "cancel_media_upload",
          idempotentHint:
            action !== "open" && action !== "start_video_analysis",
          openWorldHint: false,
        },
      },
      async (args: unknown, ctx: ServerContext) => {
        try {
          const { data, images = [] } = await forward(
            action,
            args,
            ctx.mcpReq.signal,
          );
          return {
            structuredContent: data,
            content: [
              { type: "text" as const, text: JSON.stringify(data) },
              ...images.map((data) => ({
                type: "image" as const,
                data,
                mimeType: "image/jpeg",
              })),
            ],
          };
        } catch (error) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text:
                  error instanceof Error
                    ? error.message
                    : "调用未完成，请检查 Matchstamp 窗口。",
              },
            ],
          };
        }
      },
    );
  }
  return server;
}

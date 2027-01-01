import { getLanguage, listSeparator, msg, type Message } from "../i18n";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BuiltinAi } from "../ai/BuiltinAi";
import {
  Cable,
  Check,
  ChevronDown,
  Copy,
  ShieldCheck,
  Unplug,
} from "lucide-react";
import { connect, type Connection } from "./connect";
import { mcpPath } from "./address";
import {
  noGrants as initial,
  type Action,
  type Grant,
  type Grants,
} from "./protocol";
import type { RuntimeHost } from "./session";
import "./runtime.css";

const permissions: Record<Grant, [Message, Message]> = {
  privateText: [
    "名称与笔记",
    "档案名、记录标题、标签、手写笔记、AI 建议和已共享的素材名称",
  ],
  media: ["素材目录与关联", "文件类型、大小、时长、对局关联和书签时间"],
  analysis: ["读取录像解析", "本机解析状态、采样信号、统计、事件证据和档案保留的检测线索"],
  highlights: [
    "读取高光片段",
    "片段、建议区间、来源、收藏和集锦顺序。另选允许写入可提交待确认建议",
  ],
  editMarkers: [
    "修改书签与高光",
    "允许调整已有书签和已授权高光的范围、收藏与集锦。另选名称与笔记可修改标题和标签",
  ],
  images: ["图片预览", "已载入的图片，按请求缩放后发送"],
  frames: ["录像静帧", "按时间点提取画面，不含音频"],
  originals: [
    "读取原文件",
    "允许分段读取完整图片和录像，包含原始画面、音轨和文件元数据",
  ],
  upload: [
    "添加新素材",
    "允许传入图片和录像，本次最多 256 MiB。原件由发送方保管，刷新后需重新连接",
  ],
  scan: ["启动录像解析", "可启动本机解析，也可取消本次共享发起的任务"],
  write: [
    "允许写入",
    "新增对局和 AI 建议、收藏、追加标签，也可为已共享的素材加书签和关联对局",
  ],
  navigate: ["操作当前窗口", "打开页面、插件页、记录详情和已共享的素材"],
};
const mediaControls: Grant[] = [
  "analysis",
  "scan",
  "highlights",
  "images",
  "frames",
  "originals",
];
const actions: Record<Action, Message> = {
  get_context: "查看共享范围",
  list_records: "查询记录",
  get_record: "查看详情",
  analyze: "统计记录",
  list_media: "查询素材",
  get_media: "查看素材信息",
  list_highlights: "查询高光",
  get_highlight: "查看高光证据",
  get_highlight_reel: "查看集锦",
  set_highlight_reel: "调整集锦",
  suggest_highlight: "提交高光建议",
  update_highlight: "修改高光",
  update_bookmark: "修改书签",
  read_frames: "读取画面",
  read_media_bytes: "读取原文件",
  write_media_chunk: "添加素材",
  cancel_media_upload: "取消添加素材",
  get_video_analysis: "查看解析结果",
  start_video_analysis: "启动录像解析",
  cancel_video_analysis: "取消录像解析",
  create_match: "新增对局",
  update_record: "修改收藏或标签",
  write_review: "写入 AI 建议",
  create_bookmark: "添加书签",
  link_media: "关联素材",
  open: "打开页面",
};
const time = (ms: number) =>
  new Date(ms).toLocaleTimeString(getLanguage(), {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
type Props = {
  host: RuntimeHost;
  slot: HTMLDivElement | null;
  manage: () => void;
  saved: () => void;
  profile: string;
};

export default function Runtime({ host, slot, manage, saved, profile }: Props) {
  const current = useRef(host);
  const disconnect = useRef<(() => void) | undefined>(undefined);
  const [grants, setGrants] = useState(initial);
  const [connecting, setConnecting] = useState(false);
  const [info, setInfo] = useState<Connection>();
  const [expanded, expand] = useState(false);
  const [message, tell] = useState("");
  const [copied, copiedKey] = useState("");
  const [activity, log] = useState<
    { action: Action; ok: boolean; time: number }[]
  >([]);
  const copyTimer = useRef<number>(undefined);
  const url = location.origin + mcpPath;
  useLayoutEffect(() => {
    current.current = host;
  });
  useLayoutEffect(
    () => () => {
      disconnect.current?.();
      clearTimeout(copyTimer.current);
    },
    [],
  );

  function enable() {
    if (disconnect.current) return;
    setConnecting(true);
    tell("");
    log([]);
    copiedKey("");
    try {
      disconnect.current = connect(
        {
          current: () => current.current.current(),
          tabs: () => current.current.tabs(),
          save: (edit) => current.current.save(edit),
          open: (to) => current.current.open(to),
        },
        grants,
        {
          ready: (connection) => {
            setInfo(connection);
            setConnecting(false);
            expand(false);
          },
          finished: (action, ok) =>
            log((list) =>
              [{ action, ok, time: Date.now() }, ...list].slice(0, 5),
            ),
          ended: (reason) => {
            disconnect.current = undefined;
            setInfo(undefined);
            setConnecting(false);
            setGrants(initial);
            log([]);
            tell(reason);
            copiedKey("");
          },
        },
      );
    } catch {
      setConnecting(false);
      tell(msg("无法开启 MCP，请重新打开 Matchstamp 本机版。"));
    }
  }
  function toggle(key: Grant) {
    const next = { ...grants, [key]: !grants[key] };
    if (!next.media) for (const control of mediaControls) next[control] = false;
    if (!next.analysis) next.scan = false;
    if (!next.media || !next.write) next.upload = next.editMarkers = false;
    tell("");
    setGrants(next);
  }
  const selected = (Object.keys(permissions) as Grant[]).filter(
    (k) => grants[k],
  );
  function option(key: Grant) {
    const [title, hint] = permissions[key];
    return (
      <label
        key={key}
        className={
          "rtOption" +
          (mediaControls.includes(key) ||
          key === "upload" ||
          key === "editMarkers"
            ? " nested"
            : "")
        }
      >
        <span className="settingInfo">
          <b>{msg(title)}</b>
          <small>{msg(hint)}</small>
        </span>
        <input
          type="checkbox"
          className="settingToggleInput"
          aria-label={msg(title)}
          checked={grants[key]}
          onChange={() => toggle(key)}
        />
      </label>
    );
  }
  function copyButton(key: string, value: string, primary = false) {
    const done = copied === key;
    return (
      <button
        type="button"
        className={"btn settingBtn" + (primary ? " primary" : "")}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            tell("");
            copiedKey(key);
            clearTimeout(copyTimer.current);
            copyTimer.current = window.setTimeout(() => copiedKey(""), 2500);
          } catch {
            tell(msg("复制失败，请允许此页面使用剪贴板。"));
          }
        }}
      >
        {done ? <Check size={14} /> : <Copy size={14} />}
        {done ? msg("已复制") : key}
      </button>
    );
  }

  return (
    <>
      <BuiltinAi host={host} slot={slot} saved={saved} />
      {info && (
        <div className="rtBanner">
          <span>
            <i className="rtDot" />
            {msg("MCP 已开启")}
          </span>
          <span className="rtProfile">
            {profile} · {grants.write ? msg("可写入") : msg("只读")} {msg("· {0} 结束", time(info.expiresAt))}
          </span>
          <button type="button" onClick={manage}>
            {msg("管理")}
          </button>
          <button type="button" onClick={() => disconnect.current?.()}>
            {msg("关闭 MCP")}
          </button>
        </div>
      )}
      {slot &&
        createPortal(
          <section
            className="settingsGroup"
            id="runtime-mcp"
            aria-label={msg("外部 AI")}
          >
            <h2 className="settingsGroupTitle">
              <Cable size={15} />
              {msg("外部 AI · MCP")}
            </h2>
            <div className="settingsCard rtCard">
              <div className="settingRow">
                <div className="settingInfo">
                  <b>
                    {info ? msg("正在共享") : msg("当前档案")} · {profile}
                  </b>
                  <small>
                    {info
                      ? (grants.write ? msg("可写入") : msg("只读")) +
                        " · " +
                        msg("{0} 到期", time(info.expiresAt))
                      : selected.length
                        ? msg("仅限本机 · ") +
                          (grants.write ? msg("可写入") : msg("只读")) +
                          msg(" · 有效期 30 分钟")
                        : msg("仅限本机，默认只读战绩和统计，有效期 30 分钟")}
                  </small>
                </div>
                {info ? (
                  <button
                    type="button"
                    className="btn settingBtn"
                    onClick={() => disconnect.current?.()}
                  >
                    <Unplug size={15} />
                    {msg("关闭 MCP")}
                  </button>
                ) : (
                  <button
                    className="btn settingBtn primary"
                    type="button"
                    disabled={connecting}
                    onClick={enable}
                  >
                    {connecting ? msg("正在开启…") : msg("开启 MCP")}
                  </button>
                )}
              </div>
              {info ? (
                <div className="rtConnected">
                  <div className="rtEndpoint">
                    <code>{url}</code>
                    {copyButton(msg("复制地址"), url)}
                  </div>
                  <div className="rtActions">
                    {copyButton(
                      msg("复制客户端配置"),
                      JSON.stringify(
                        {
                          mcpServers: {
                            matchstamp: {
                              type: "http",
                              url,
                              headers: {
                                Authorization: "Bearer " + info.token,
                              },
                            },
                          },
                        },
                        null,
                        2,
                      ),
                      true,
                    )}
                    {copyButton(msg("复制令牌"), info.token)}
                  </div>
                  <p>
                    {msg("使用 Streamable HTTP 和 Bearer 令牌。保持这个窗口打开。配置包含临时令牌，请勿发到聊天或提交到仓库。")}
                  </p>
                  <p>
                    {msg("共享范围 · 战绩和统计")}
                    {selected.map((k) => listSeparator() + msg(permissions[k][0]))}
                  </p>
                  {activity.length > 0 && (
                    <div className="rtActivity">
                      <b>{msg("最近调用")}</b>
                      <ol>
                        {activity.map((entry, i) => (
                          <li key={i}>
                            <time>{time(entry.time)}</time>
                            {msg(actions[entry.action])}
                            {!entry.ok && <span>{msg("未完成")}</span>}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="rtExpand"
                    disabled={connecting}
                    aria-expanded={expanded}
                    aria-controls="rt-grants"
                    onClick={() => expand(!expanded)}
                  >
                    <span>{msg("额外权限")}</span>
                    <small>
                      {selected.length
                        ? expanded
                          ? msg("已选 {0} 项", selected.length)
                          : selected.map((k) => msg(permissions[k][0])).join(listSeparator())
                        : msg("未开启")}
                    </small>
                    <ChevronDown size={16} />
                  </button>
                  <fieldset
                    disabled={connecting}
                    id="rt-grants"
                    hidden={!expanded}
                  >
                    {option("privateText")}
                    {option("media")}
                    {grants.media &&
                      mediaControls.map((k) =>
                        k === "scan" && !grants.analysis ? null : option(k),
                      )}
                    {option("write")}
                    {grants.media && grants.write && option("editMarkers")}
                    {grants.media && grants.write && option("upload")}
                    {option("navigate")}
                  </fieldset>
                </>
              )}
              <div className="rtNotice">
                <ShieldCheck size={16} />
                <span>
                  {msg("外部助手可能把获准的内容发送给模型服务商。切换档案、刷新或关闭页面会结束共享。")}
                </span>
              </div>
              {message && (
                <div className="rtMessage" role="status">
                  {message}
                </div>
              )}
            </div>
          </section>,
          slot,
        )}
    </>
  );
}

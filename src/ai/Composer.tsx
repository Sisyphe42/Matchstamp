import { gameId } from "../games";
import { resolveGamePlugin } from "../host/registry/builtins";
import { modeLabel } from "./settings";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, Globe, Monitor, Sparkles, Square } from "lucide-react";
import { clock } from "../mediaCore";
import type { Profile } from "../model";
import { OperationError } from "../runtime/access";
import type { RuntimeHost } from "../runtime/session";
import { Ended, failure, send } from "./client";
import type { Subject } from "./context";
import { prepare, unmatchedNumbers, type Options } from "./evidence";
import { draft, type Connection } from "./protocol";

type Props = {
  profile: Profile;
  subject: Subject;
  info: Connection;
  host: RuntimeHost;
  expired: (message: string) => void;
  done: () => void;
};

export function Composer({
  profile,
  subject,
  info,
  host,
  expired,
  done,
}: Props) {
  const [initState] = useState<{
    source?: ReturnType<typeof prepare>;
    error?: string;
  }>(() => {
    try {
      return { source: prepare(profile, subject) };
    } catch (e) {
      return { error: failure(e) };
    }
  });
  const source = initState.source;
  const [opt, choose] = useState<Options>({
    recent: false,
    notes: false,
    scan: source?.scan ?? false,
    linked: false,
    pictures: false,
  });
  const [images, display] = useState<string[]>([]);
  const [question, ask] = useState("");
  const [suggestion, edit] = useState<{
    key: string;
    text: string;
    title: string;
  }>();
  const [message, tell] = useState("");
  const [busy, working] = useState<"capture" | "generate" | "save">();
  const job = useRef<AbortController | null>(null);
  const previewState = useMemo(() => {
    if (!source) return { error: initState.error ?? "无法准备复盘资料。" };
    try {
      return { data: source.preview(opt) };
    } catch (e) {
      return { error: failure(e) };
    }
  }, [source, initState.error, opt]);
  const preview = previewState.data;
  const unmatched =
    suggestion && preview
      ? unmatchedNumbers(suggestion.text, preview)
      : [];
  if (!source || !preview) {
    return (
      <div className="ai-compose">
        <p className="ai-error" role="alert">
          {previewState.error ?? initState.error ?? "无法准备复盘资料。"}
        </p>
        <div className="ai-actions">
          <button type="button" className="btn" onClick={done}>
            关闭
          </button>
        </div>
      </div>
    );
  }
  const kind = preview.kind === "video" ? "录像" : preview.kind === "image" ? "图片" :
    preview.kind === "battle" ? "对局" : resolveGamePlugin(gameId(profile)).workspace?.recordKinds
      ?.find((item) => item.id === preview.kind)?.label ?? "记录";
  const title =
    kind + "复盘" + (source.time != null ? " · " + clock(source.time) : "");
  const prompt = source.media
    ? "这个片段里有什么值得注意？给我一个可以验证的改进动作。"
    : "根据这场表现，我下一场最值得调整的一个习惯是什么？";
  const needContext =
    source.media && !opt.scan && !opt.linked && !opt.notes && !opt.pictures;
  useLayoutEffect(() => () => job.current?.abort(), []);
  function cancel() {
    job.current?.abort();
    job.current = null;
    working(undefined);
  }
  const activeSource = source;
  async function toggle(key: keyof Options) {
    tell("");
    const value = !opt[key];
    choose({ ...opt, [key]: value });
    if (key !== "pictures") return;
    display([]);
    if (!value) return;
    const controller = new AbortController();
    job.current = controller;
    working("capture");
    try {
      activeSource.scope(host.current());
      const frames = await activeSource.capture(controller.signal);
      if (!controller.signal.aborted) display(frames);
    } catch (e) {
      if (!controller.signal.aborted) {
        choose({ ...opt, pictures: false });
        tell(failure(e));
      }
    } finally {
      if (job.current === controller) cancel();
    }
  }
  async function generate() {
    if (busy) return;
    const controller = new AbortController();
    job.current = controller;
    working("generate");
    tell("");
    try {
      activeSource.scope(host.current());
      if (Date.now() >= info.expiresAt)
        throw new Ended("连接已到期，请重新连接。");
      const evidence = activeSource.collect(opt, question.trim() || prompt, images);
      const result = await send(
        { action: "draft", session: info.session, evidence },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      activeSource.scope(host.current());
      const { text } = draft.parse(result);
      edit({ key: crypto.randomUUID(), title, text });
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof Ended) expired(e.message);
      else tell(failure(e));
    } finally {
      if (job.current === controller) cancel();
    }
  }
  async function save() {
    if (!suggestion || busy) return;
    working("save");
    tell("");
    try {
      const { key, title, text } = suggestion;
      await host.save((p) => activeSource.save(p, key, info.model, title, text));
      done();
    } catch (e) {
      working(undefined);
      tell(
        e instanceof OperationError
          ? e.message
          : "未能保存建议，请检查本机存储。",
      );
    }
  }
  function option(key: keyof Options, label: string) {
    return (
      <label>
        <input
          type="checkbox"
          checked={opt[key]}
          onChange={() => toggle(key)}
        />
        {label}
      </label>
    );
  }
  const materials = (
    <details
      className="aiData"
      key={suggestion ? "review" : "preview"}
      open={!suggestion}
    >
      <summary>
        {suggestion ? "核对复盘资料 · " : ""}
        {preview.game} · {title}
      </summary>
      <div className="aiFacts">
        {preview.facts.map((fact, i) => {
          const pair = /^([^ ]+) ([^ ]+)$/.exec(fact);
          return (
            <span key={i}>
              {pair ? (
                <>
                  {pair[1]} <b>{pair[2]}</b>
                </>
              ) : (
                fact
              )}
            </span>
          );
        })}
      </div>
      {preview.notes && <p>{preview.notes}</p>}
      {images.length > 0 && (
        <div className="aiImages">
          {images.map((image, i) => (
            <figure key={i}>
              <img
                src={"data:image/jpeg;base64," + image}
                alt={"待发送的画面 " + (i + 1)}
              />
              {source.times && (
                <figcaption>{clock(source.times[i])}</figcaption>
              )}
            </figure>
          ))}
        </div>
      )}
    </details>
  );
  return (
    <div className="aiForm">
      <div className="aiModel">
        {info.local ? <Monitor size={16} /> : <Globe size={16} />}
        <b>{info.model}</b>
        <span>
          {modeLabel[info.mode]} · {info.local ? "本机接口" : "外部接口"} ·{" "}
          {info.host}
        </span>
      </div>
      {suggestion ? (
        <>
          <label className="aiField">
            建议标题
            <input
              maxLength={100}
              value={suggestion.title}
              disabled={!!busy}
              onChange={(e) => edit({ ...suggestion, title: e.target.value })}
            />
          </label>
          <label className="aiField">
            建议草稿
            <textarea
              rows={9}
              maxLength={4000}
              value={suggestion.text}
              disabled={!!busy}
              onChange={(e) => edit({ ...suggestion, text: e.target.value })}
            />
          </label>
          {unmatched.length > 0 && (
            <p className="aiMessage" role="status">
              文字资料中未找到 {unmatched.slice(0, 6).join("、")}
              {unmatched.length > 6 ? " 等数字" : ""}
              。请核对原记录或画面，训练目标可自行保留。
            </p>
          )}
          {materials}
          <small>
            请核对 AI 生成的内容。保存后可在{kind}
            详情和「复盘」页查看，手写笔记会保留。
          </small>
          <div className="aiButtons">
            <button
              type="button"
              className="btn"
              disabled={!!busy}
              onClick={() => {
                edit(undefined);
                tell("");
              }}
            >
              放弃草稿
            </button>
            <button
              type="button"
              className="btn"
              disabled={!!busy}
              onClick={generate}
            >
              重新生成
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={
                !!busy || !suggestion.title.trim() || !suggestion.text.trim()
              }
              onClick={save}
            >
              <Check size={16} />
              {busy === "save" ? "正在保存…" : "保存建议"}
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="aiField">
            想复盘什么？
            <textarea
              rows={2}
              maxLength={500}
              placeholder={
                needContext ? "请描述画面，或在下方选择资料" : prompt
              }
              disabled={!!busy}
              value={question}
              onChange={(e) => ask(e.target.value)}
            />
          </label>
          <fieldset className="aiOptions" disabled={!!busy}>
            <legend>随问题发送</legend>
            {!source.media && option("recent", "最近 10 场汇总")}
            {source.linked && option("linked", "关联对局数据")}
            {source.scan && option("scan", "本机解析线索")}
            {source.notes && option("notes", "已保存的笔记")}
            {source.media &&
              info.vision &&
              source.pictures &&
              option(
                "pictures",
                source.video ? source.times!.length + " 张静帧" : "图片预览",
              )}
            {source.media && !info.vision && <small>当前模型只接收文字</small>}
            {source.media && info.vision && !source.pictures && (
              <small>载入原文件后可附画面</small>
            )}
            {source.video && !source.scan && (
              <small>在媒体库完成解析后可附事件</small>
            )}
          </fieldset>
          {materials}
          <small>
            {info.local
              ? "生成时发送给上方本机接口。"
              : "生成时将资料发送给外部服务，可能产生费用。"}
            {opt.pictures && "画面可能包含昵称，请先核对。"}建议经你确认后保存。
          </small>
          {!busy && (
            <div className="aiButtons">
              <button
                type="button"
                className="btn primary"
                onClick={generate}
                disabled={needContext && !question.trim()}
              >
                <Sparkles size={15} />
                生成建议
              </button>
            </div>
          )}
        </>
      )}
      {busy === "capture" && <small role="status">正在本机提取预览…</small>}
      {busy === "generate" && (
        <div className="aiButtons">
          <span role="status">正在生成建议…</span>
          <button type="button" className="btn" onClick={cancel}>
            <Square size={13} />
            取消生成
          </button>
        </div>
      )}
      {message && (
        <p className="aiMessage" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}

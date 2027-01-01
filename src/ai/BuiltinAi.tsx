import { getLanguage, msg } from "../i18n";
import { modeLabel } from "./settings";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal, Sparkles, Unplug } from "lucide-react";
import { gameId } from "../games";
import { resolveGamePlugin } from "../host/registry/builtins";
import { Modal } from "../Modal";
import type { Profile } from "../model";
import type { RuntimeHost } from "../runtime/session";
import { AiLauncher, type Subject } from "./context";
import { connection, type Connection } from "./protocol";
import { failure, send } from "./client";
import { Composer } from "./Composer";
import { ModelSettings } from "./ModelSettings";
import "./ai.css";

function recent(p: Profile) {
  const ai = resolveGamePlugin(gameId(p)).ai;
  const records = ai?.recentReviewSubjects
    ? ai.recentReviewSubjects(p)
    : p.battles
        .map((b) => ({
          subject: { kind: "battle", id: b.id },
          label: msg("对局 · ") + (b.title || b.stage || b.mode || msg("手记")),
          time: b.time,
        }))
        .sort((a, b) => (b.time ?? 0) - (a.time ?? 0))
        .slice(0, 30);
  return [
    ...records.map(({ subject, label, time }) => ({
      subject: subject as Subject,
      label:
        label +
        (time ? " · " + new Date(time).toLocaleString(getLanguage()) : ""),
    })),
    ...p.media
      .filter((m) => m.kind !== "code")
      .slice(0, 20)
      .map((m) => ({
        subject: { kind: "media", id: m.id } as Subject,
        label:
          (m.kind === "image" ? msg("图片") : msg("录像")) + " · " + m.name,
      })),
  ];
}

function release(session: string) {
  void send({ action: "disconnect", session }).catch(() => {});
}

type Props = {
  host: RuntimeHost;
  slot: HTMLDivElement | null;
  saved: () => void;
};
export function BuiltinAi({ host, slot, saved }: Props) {
  const launcher = useContext(AiLauncher);
  const [info, setInfo] = useState<Connection>();
  const [connecting, setConnecting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, tell] = useState("");
  const active = useRef<AbortController | null>(null);
  const [dialog, show] = useState<{
    profile: Profile;
    subject: Subject;
    choices?: ReturnType<typeof recent>;
  }>();
  function open(subject?: Subject) {
    const profile = host.current();
    if (!profile) return;
    const choices = subject ? undefined : recent(profile);
    const selected = subject ?? choices?.[0]?.subject;
    if (selected) show({ profile, subject: selected, choices });
    else tell(msg("请先添加对局、录像或图片。"));
  }
  useLayoutEffect(() => {
    if (!launcher) return;
    launcher.current = open;
    return () => {
      launcher.current = null;
    };
  });
  function stop(reason = "") {
    active.current?.abort();
    active.current = null;
    setInfo(undefined);
    setConnecting(false);
    tell(reason);
  }
  useLayoutEffect(() => {
    function leave() {
      stop();
      setEditing(false);
      show(undefined);
    }
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      active.current?.abort();
    };
  }, []);
  async function connect() {
    if (active.current || !host.current()) return;
    const controller = new AbortController();
    active.current = controller;
    tell("");
    setConnecting(true);
    try {
      const data = connection.parse(
        await send({ action: "connect" }, controller.signal),
      );
      if (controller.signal.aborted) return release(data.session);
      const timer = window.setTimeout(
        () => stop(msg("连接已到期，请重新连接。")),
        data.expiresAt - Date.now(),
      );
      controller.signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          release(data.session);
        },
        { once: true },
      );
      setInfo(data);
      setConnecting(false);
    } catch (e) {
      if (!controller.signal.aborted) stop(failure(e));
    }
  }
  const connectButton = (
    <button
      type="button"
      className="btn primary settingBtn"
      disabled={connecting}
      onClick={connect}
    >
      {connecting ? msg("正在连接…") : msg("连接内置 AI")}
    </button>
  );
  const config = (
    <button
      className="btn settingBtn"
      type="button"
      disabled={connecting}
      aria-haspopup="dialog"
      onClick={() => setEditing(true)}
    >
      <SlidersHorizontal size={15} aria-hidden />
      {msg("模型设置")}
    </button>
  );
  const notice = message && (
    <p className="aiMessage" role="status">
      {message}
    </p>
  );
  return (
    <>
      {slot &&
        createPortal(
          <section
            className="settingsGroup"
            id="runtime-ai"
            aria-label={msg("内置 AI")}
          >
            <h2 className="settingsGroupTitle">
              <Sparkles size={15} aria-hidden />
              {msg("内置 AI")}
            </h2>
            <div className="settingsCard">
              <div className="settingRow">
                <div className="settingInfo">
                  <b>{info ? info.model : msg("AI 复盘")}</b>
                  <small>
                    {info
                      ? [
                          modeLabel[info.mode],
                          info.local ? msg("本机接口") : msg("外部接口"),
                          info.host,
                          info.vision ? msg("文字与画面") : msg("仅文字"),
                          msg(
                            "{0} 到期",
                            new Date(info.expiresAt).toLocaleTimeString(
                              getLanguage(),
                              {
                                hour: "2-digit",
                                minute: "2-digit",
                              },
                            ),
                          ),
                        ].join(" · ")
                      : msg(
                          "从对局、媒体或「复盘」页发起。只发送你确认的资料，建议可编辑后保存。",
                        )}
                  </small>
                </div>
                <div className="aiButtons">
                  {config}
                  {info ? (
                    <>
                      <button
                        type="button"
                        className="btn settingBtn"
                        onClick={() => stop()}
                      >
                        <Unplug size={14} />
                        {msg("断开连接")}
                      </button>
                      <button
                        type="button"
                        className="btn primary settingBtn"
                        onClick={() => open()}
                      >
                        {msg("发起复盘")}
                      </button>
                    </>
                  ) : (
                    connectButton
                  )}
                </div>
              </div>
              {notice}
            </div>
          </section>,
          slot,
        )}
      {dialog && (
        <Modal
          title={msg("AI 复盘")}
          close={() => {
            if (connecting) stop();
            show(undefined);
          }}
        >
          {dialog.choices && (
            <label className="aiField aiSelect">
              {msg("复盘对象")}
              <select
                value={dialog.choices.findIndex(
                  (c) => c.subject === dialog.subject,
                )}
                onChange={(e) =>
                  show({
                    ...dialog,
                    subject: dialog.choices![Number(e.target.value)].subject,
                  })
                }
              >
                {dialog.choices.map(({ label }, i) => (
                  <option key={i} value={i}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {info ? (
            <Composer
              key={JSON.stringify([info.session, dialog.subject])}
              profile={dialog.profile}
              subject={dialog.subject}
              info={info}
              host={host}
              expired={stop}
              done={() => {
                show(undefined);
                saved();
              }}
            />
          ) : (
            <div className="aiForm">
              <div className="settingInfo">
                <b>{msg("连接模型后选择复盘资料")}</b>
                <small>
                  {msg(
                    "仅当前档案可用，连接持续 30 分钟。点击生成前不会发送记录。",
                  )}
                </small>
              </div>
              <div className="aiButtons">
                {config}
                {connectButton}
              </div>
              {notice}
            </div>
          )}
        </Modal>
      )}
      {editing && (
        <ModelSettings
          close={() => setEditing(false)}
          saved={(config, imported) => {
            setEditing(false);
            const model = config[config.kind].model || msg("Ollama 自动选择");
            stop(
              config.revision
                ? msg(
                    imported
                      ? "已导入 {0}，请重新连接内置 AI。"
                      : "已保存 {0}，请重新连接内置 AI。",
                    model,
                  )
                : msg("已恢复默认设置，请连接内置 AI。"),
            );
          }}
        />
      )}
    </>
  );
}

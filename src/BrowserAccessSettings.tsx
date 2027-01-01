import { useEffect, useState } from "react";
import { Copy, Globe, LockOpen, RefreshCw } from "lucide-react";
import {
  browserAccessPath,
  browserModes,
  type BrowserAction,
  type BrowserStatus,
} from "./browserProtocol";
import { msg, type Message } from "./i18n";
import { Modal } from "./Modal";

const labels = { off: "关闭|browser", local: "本机", lan: "局域网" } as const;
const endpoint = async (
  action: BrowserAction,
  signal?: AbortSignal,
): Promise<BrowserStatus> => {
  const timeout = AbortSignal.timeout(15000);
  const response = await fetch(browserAccessPath, {
    method: "POST",
    mode: "same-origin",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action),
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });
  if (!response.ok) throw new Error();
  return response.json();
};

export function BrowserAccessSettings({
  compact = false,
}: {
  compact?: boolean;
}) {
  const [status, setStatus] = useState<BrowserStatus>();
  const [port, setPort] = useState("");
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState<Message>();
  const [error, setError] = useState<Message>();
  async function send(action: BrowserAction, signal?: AbortSignal) {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const next = await endpoint(action, signal);
      if (signal?.aborted) return;
      setStatus(next);
      setPort(String(next.port));
      if (next.failed) setError("未能恢复访问，请检查端口或网络。");
      else if (action.action === "rotate")
        setNotice("密钥已更换，旧链接已失效。");
    } catch {
      if (!signal?.aborted)
        setError(
          action.action === "apply"
            ? "设置未更改，请检查端口占用和网络权限。"
            : "无法读取访问设置，请重试。",
        );
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    void send({ action: "read" }, controller.signal);
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  const mode = status?.mode ?? "off";
  const valid = /^[1-9]\d{0,4}$/.test(port) && Number(port) <= 65535;
  const apply = () => {
    if (!valid || busy || !status) return;
    void send({ action: "apply", mode, port: Number(port) });
  };
  async function copy(link: string) {
    setError(undefined);
    try {
      await navigator.clipboard.writeText(link);
      setNotice("已复制访问链接");
    } catch {
      setError("复制失败，请允许剪贴板访问。");
    }
  }
  return (
    <section
      className="settingsGroup browserAccess"
      aria-label={msg("浏览器访问")}
    >
      {!compact && (
        <h2 className="settingsGroupTitle">
          <Globe size={15} aria-hidden="true" />
          {msg("浏览器访问")}
        </h2>
      )}
      <div className="settingsCard" aria-busy={busy}>
        <div className="settingRow">
          <div className="settingInfo">
            <b>{msg("在浏览器中打开 Matchstamp")}</b>
            <small>
              {msg(
                "各浏览器按地址独立保存档案。访问旧档案请使用原浏览器和端口。",
              )}
            </small>
          </div>
          <div className="segControl" role="group" aria-label={msg("访问范围")}>
            {browserModes.map((value) => (
              <button
                type="button"
                key={value}
                disabled={busy || !status}
                aria-pressed={mode === value}
                onClick={() => {
                  if (mode !== value && status)
                    void send({
                      action: "apply",
                      mode: value,
                      port: status.port,
                    });
                }}
              >
                {msg(labels[value])}
              </button>
            ))}
          </div>
        </div>
        <div className="settingRow browserLinks">
          <div className="settingInfo">
            <b>{msg("访问链接")}</b>
            <small>
              {msg(
                "请仅与可信的人分享。更改设置、换密钥或重启后需重新复制。",
              )}
            </small>
          </div>
          <div className="settingControl">
            <div className="browserAddresses">
              {status?.links.length ? (
                status.links.map((link) => {
                  const address = new URL(link).host;
                  return (
                    <button
                      className="browserAddress"
                      type="button"
                      disabled={busy}
                      key={address}
                      aria-label={msg("复制 {0} 的访问链接", address)}
                      title={msg("复制完整链接")}
                      onClick={() => void copy(link)}
                    >
                      <code>{link.split("?")[0]}?k=…</code>
                      <Copy size={14} aria-hidden="true" />
                    </button>
                  );
                })
              ) : (
                <span>{busy && !status ? "…" : msg("访问已关闭")}</span>
              )}
            </div>
            <button
              type="button"
              className="btn settingBtn"
              disabled={busy || mode === "off"}
              onClick={() => void send({ action: "rotate" })}
            >
              <RefreshCw size={14} aria-hidden="true" />
              {msg("更换密钥")}
            </button>
          </div>
        </div>
        <div className="settingRow">
          <div className="settingInfo">
            <label htmlFor="browser-port">
              <b>{msg("访问端口")}</b>
            </label>
            <small>
              {msg("仅影响访问链接，桌面档案和 MCP 端口保持不变。")}
            </small>
          </div>
          <div className="settingControl">
            <input
              id="browser-port"
              inputMode="numeric"
              autoComplete="off"
              maxLength={5}
              value={port}
              disabled={busy || !status}
              aria-invalid={!!status && !valid}
              onChange={(e) => {
                setPort(e.target.value);
                setError(undefined);
                setNotice(undefined);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  apply();
                }
              }}
            />
            <button
              type="button"
              className="btn settingBtn"
              onClick={apply}
              disabled={busy || !valid || Number(port) === status?.port}
            >
              {msg("应用")}
            </button>
          </div>
        </div>
        <div className="settingRow browserSecurity">
          <span>
            <LockOpen size={15} aria-hidden="true" />
            {msg("HTTP 未加密，请仅在可信网络中使用。")}
          </span>
          <span
            role="status"
            className={error || (!valid && status) ? "settingError" : ""}
          >
            {error
              ? msg(error)
              : status && !valid
                ? msg("端口范围为 1 到 65535。")
                : notice
                  ? msg(notice)
                  : mode === "lan" && status?.links.length === 1
                    ? msg("未发现可用的局域网地址。")
                    : null}
          </span>
          {!status && !busy && (
            <button
              type="button"
              className="btn"
              onClick={() => void send({ action: "read" })}
            >
              {msg("重试")}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function BrowserAccessButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="btn"
        type="button"
        title={msg("浏览器访问")}
        aria-label={msg("浏览器访问")}
        onClick={() => setOpen(true)}
      >
        <Globe size={17} aria-hidden="true" />
      </button>
      {open && (
        <Modal title={msg("浏览器访问")} close={() => setOpen(false)} wide>
          <BrowserAccessSettings compact />
        </Modal>
      )}
    </>
  );
}

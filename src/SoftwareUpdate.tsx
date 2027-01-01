import { listSeparator, msg, serviceError } from "./i18n";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpCircle,
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  Power,
  RefreshCw,
} from "lucide-react";
import { REPO_URL } from "./AppSettings";
import {
  getRegisteredPlugin,
  listBuiltinPlugins,
} from "./host/registry/builtins";
import { Modal } from "./Modal";
import {
  assertPluginCompatibility,
  type SupportedPlugin,
} from "../sdk/v3/compatibility";
import { hasNewerRelease, newerSitePlugins } from "./updateVersion";

declare const __MATCHSTAMP_UPDATES__: boolean;
declare const __MATCHSTAMP_WEB_EDITION__: string;

export function supportsUpdates() {
  return (
    __MATCHSTAMP_UPDATES__ ||
    !!(
      __MATCHSTAMP_WEB_EDITION__ &&
      ["https:", "http:"].includes(location.protocol)
    )
  );
}

type Offer = {
  version: string;
  bytes?: number;
  token?: string;
  plugins?: string[];
};
type Status =
  | { state: "checking" | "latest" }
  | { state: "available" | "installing"; offer: Offer }
  | { state: "failed"; message: string; installing?: boolean };

class UpdateError extends Error {}

async function desktopRequest(
  action: "check" | "install" | "progress" | "cancel" | "quit",
  token: string,
  signal: AbortSignal,
) {
  const response = await fetch("/__matchstamp/updates/" + action, {
    method: "POST",
    headers: { "X-Matchstamp-Update": token },
    credentials: "omit",
    redirect: "error",
    mode: "same-origin",
    signal,
  });
  const data = await response.json();
  if (!response.ok)
    throw new UpdateError(data?.error || msg("本机服务暂时无法更新，请重试。"));
  return data;
}

async function checkSite(signal: AbortSignal): Promise<Offer | undefined> {
  const url = new URL(location.href);
  url.hash = "";
  url.search = "";
  const response = await fetch(url, {
    mode: "same-origin",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    headers: { Range: "bytes=0-4095" },
    signal,
  });
  if (!response.ok || !response.body)
    throw new UpdateError(msg("无法读取当前站点的版本，请稍后重试。"));
  const reader = response.body.getReader();
  const prefix = new Uint8Array(4096);
  let length = 0;
  try {
    while (length < prefix.length) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = value.subarray(0, prefix.length - length);
      prefix.set(part, length);
      length += part.length;
    }
  } finally {
    await reader.cancel();
  }
  const header = new TextDecoder().decode(prefix);
  const tag = header.match(
    /<meta name="matchstamp-release" content="(web(?:-base)?)@([^"]+)">/,
  );
  if (!tag || tag[1] !== __MATCHSTAMP_WEB_EDITION__)
    throw new UpdateError(msg("当前站点的版本标识不匹配，无法更新。"));
  if (tag[2] === import.meta.env.APP_VERSION) {
    if (tag[1] === "web-base") return;
    const local = document.head.querySelector<HTMLMetaElement>(
      'meta[name="matchstamp-plugins"]',
    )?.content;
    const remote = header.match(
      /<meta name="matchstamp-plugins" content="([^"]+)">/,
    )?.[1];
    if (!local || !remote)
      throw new UpdateError(msg("无法读取预装插件版本，请稍后重试。"));
    try {
      const excluded = new Set(
        listBuiltinPlugins()
          .filter(
            (plugin) => getRegisteredPlugin(plugin.manifest.id) !== plugin,
          )
          .map((plugin) => plugin.manifest.id),
      );
      const plugins = newerSitePlugins(local, remote, excluded);
      return plugins.length ? { version: tag[2], plugins } : undefined;
    } catch {
      throw new UpdateError(msg("预装插件版本不匹配，请稍后重试。"));
    }
  }
  return hasNewerRelease(import.meta.env.APP_VERSION, tag[2])
    ? { version: tag[2] }
    : undefined;
}

async function checkUpdate(
  signal: AbortSignal,
  scoop: boolean,
): Promise<Offer | undefined> {
  if (!__MATCHSTAMP_UPDATES__) return checkSite(signal);
  const data = await desktopRequest("check", "check", signal);
  if (data.version === null) return;
  if (
    typeof data.version !== "string" ||
    !hasNewerRelease(import.meta.env.APP_VERSION, data.version) ||
    (scoop
      ? data.manager !== "scoop"
      : typeof data.token !== "string" ||
        !Number.isSafeInteger(data.bytes) ||
        data.bytes < 1)
  )
    throw new UpdateError(msg("当前页面与本机程序版本不一致，请刷新页面。"));
  return data;
}

function BackgroundExit({
  token,
  blocked,
}: {
  token: string;
  blocked: () => string;
}) {
  const [exited, setExited] = useState(false);
  const [busy, setBusy] = useState(false);
  async function quit() {
    const reason = blocked();
    if (reason) return window.alert(reason);
    if (
      !window.confirm(
        msg("退出后台运行的 Matchstamp？所有标签页与本机服务的连接都会断开。"),
      )
    )
      return;
    setBusy(true);
    try {
      const data = await desktopRequest(
        "quit",
        token,
        AbortSignal.timeout(5000),
      );
      if (!data.stopped) throw new Error();
      setExited(true);
    } catch {
      window.alert(msg("无法确认本机程序是否已退出，请稍后再试。"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="btn settingBtn backgroundExit"
        type="button"
        disabled={busy}
        onClick={quit}
        aria-label={msg("退出本机程序")}
        title={msg("退出本机程序")}
      >
        <Power size={15} aria-hidden="true" />
        <span>{msg("退出本机程序")}</span>
      </button>
      {exited && (
        <Modal title={msg("已退出本机程序")} close={() => {}} locked>
          {msg("可以关闭此页面了。下次使用时，请重新启动 Matchstamp。")}
        </Modal>
      )}
    </>
  );
}

export function SoftwareUpdate({
  blocked,
  installed = [],
}: {
  blocked: () => string;
  installed?: readonly SupportedPlugin[];
}) {
  const scoop =
    __MATCHSTAMP_UPDATES__ &&
    document.documentElement.dataset.updateManager === "scoop";
  const background =
    __MATCHSTAMP_UPDATES__ && document.documentElement.dataset.updateSession;
  const [status, setStatus] = useState<Status>();
  const [download, setDownload] = useState<number>();
  const [cancelling, setCancelling] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!__MATCHSTAMP_UPDATES__ || status?.state !== "installing") return;
    const { token, bytes } = status.offer;
    let stopped = false;
    let timer = window.setTimeout(poll, 400);
    async function poll() {
      try {
        const state = await desktopRequest(
          "progress",
          token!,
          AbortSignal.timeout(3000),
        );
        if (stopped) return;
        if (!state.downloading) {
          setDownload(undefined);
          return;
        }
        setDownload(Math.floor((100 * state.received) / bytes!));
      } catch {
        if (!stopped) setDownload(undefined);
        return;
      }
      timer = window.setTimeout(poll, 750);
    }
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [status]);

  async function cancelDownload(token: string) {
    setCancelling(true);
    try {
      const state = await desktopRequest(
        "cancel",
        token,
        AbortSignal.timeout(3000),
      );
      if (!state.downloading) setDownload(undefined);
    } catch {
      setCancelling(false);
    }
  }

  function close() {
    controller.current?.abort();
    setStatus(undefined);
  }

  async function check() {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setStatus({ state: "checking" });
    try {
      const offer = await checkUpdate(
        AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
        scoop,
      );
      if (!request.signal.aborted)
        setStatus(offer ? { state: "available", offer } : { state: "latest" });
    } catch (error) {
      if (!request.signal.aborted)
        setStatus({
          state: "failed",
          message:
            error instanceof UpdateError
              ? error.message
              : msg("无法检查更新，请检查网络后重试。"),
        });
    }
  }

  async function install(offer: Offer) {
    const reason = blocked();
    if (reason)
      return setStatus({ state: "failed", message: reason, installing: true });
    setStatus({ state: "installing", offer });
    setDownload(__MATCHSTAMP_UPDATES__ ? 0 : undefined);
    setCancelling(false);
    try {
      if (__MATCHSTAMP_UPDATES__) {
        const result = await desktopRequest(
          "install",
          offer.token!,
          AbortSignal.timeout(7 * 60_000),
        );
        if (result.cancelled) return close();
        if (result.version !== offer.version) throw new Error();
      }
      const pending = blocked();
      if (pending)
        throw new UpdateError(msg("请在保存完成后刷新页面。{0}", pending));
      location.reload();
    } catch (error) {
      setStatus({
        state: "failed",
        installing: true,
        message:
          error instanceof UpdateError
            ? error.message
            : msg(
                "无法确认安装结果。请检查本机程序是否正在运行，然后刷新页面。",
              ),
      });
    }
  }

  const busy = status?.state === "installing";
  const checking = status?.state === "checking";
  const ready = status?.state === "available";
  const reason = ready && !scoop ? blocked() : "";
  const bounded = installed.filter(
    (manifest) => manifest.compatibility?.beforeHost,
  );
  const affected =
    ready && !status.offer.plugins
      ? bounded.filter((manifest) => {
          try {
            assertPluginCompatibility(manifest, status.offer.version);
            return false;
          } catch {
            return true;
          }
        })
      : [];
  const Icon =
    busy || checking
      ? RefreshCw
      : ready
        ? ArrowUpCircle
        : status?.state === "latest"
          ? CheckCircle2
          : CircleAlert;
  return (
    <>
      <button
        type="button"
        className="btn settingBtn checkUpdates"
        onClick={check}
      >
        <RefreshCw size={14} aria-hidden="true" />
        {msg("检查更新")}
      </button>
      {background && <BackgroundExit token={background} blocked={blocked} />}
      {status && (
        <Modal title={msg("软件更新")} close={close} locked={busy}>
          <div
            className="softwareUpdate"
            data-review-plugins={bounded.length > 0 || undefined}
          >
            <div role="status" aria-live="polite" aria-atomic="true">
              <div className="updateHeadline">
                <Icon
                  className={busy || checking ? "spinIcon" : undefined}
                  size={22}
                  aria-hidden="true"
                />
                <strong>
                  {checking && msg("正在检查更新…")}
                  {status.state === "latest" && msg("已是最新版本")}
                  {status.state === "failed" &&
                    (status.installing
                      ? msg("安装未完成")
                      : msg("无法检查更新"))}
                  {ready &&
                    (status.offer.plugins
                      ? msg("发现预装插件更新")
                      : msg("发现新版本 v{0}", status.offer.version))}
                  {busy &&
                    (__MATCHSTAMP_UPDATES__ && download !== undefined
                      ? msg("正在下载更新 · {0}%", download)
                      : __MATCHSTAMP_UPDATES__
                        ? msg("正在校验并安装…")
                        : msg("正在刷新页面…"))}
                </strong>
              </div>
              <p className="updateVersion">
                {ready && status.offer.plugins
                  ? status.offer.plugins.join(listSeparator())
                  : msg("当前版本 v{0}", import.meta.env.APP_VERSION)}
                {scoop && " · Scoop"}
                {__MATCHSTAMP_UPDATES__ &&
                  !scoop &&
                  "offer" in status &&
                  " · " +
                    (status.offer.bytes! / 1024 / 1024).toFixed(1) +
                    " MiB"}
              </p>
              <p
                className={
                  status.state === "failed" || reason ? "settingError" : ""
                }
              >
                {checking &&
                  (__MATCHSTAMP_UPDATES__
                    ? msg("正在向 GitHub 查询最新稳定版。")
                    : msg("正在查询当前站点。"))}
                {status.state === "failed" && serviceError(status.message)}
                {ready &&
                  !scoop &&
                  (reason ||
                    (__MATCHSTAMP_UPDATES__
                      ? msg(
                          "请保存工作并关闭其他 Matchstamp 标签页。安装后程序会在后台重启并刷新此页，档案和插件会保留。",
                        )
                      : msg(
                          "刷新后使用本站新版，保留当前浏览器中的档案和插件。",
                        )))}
                {busy && msg("请保持此页面打开。")}
              </p>
              {affected.length > 0 && (
                <p className="settingError">
                  {msg(
                    "升级后以下插件将暂停加载，请先备份档案并确认有兼容版本。",
                  )}{" "}
                  {affected.map((plugin) => plugin.name).join(listSeparator())}
                </p>
              )}
              {__MATCHSTAMP_UPDATES__ && busy && download !== undefined && (
                <progress
                  aria-label={msg("下载进度")}
                  max={100}
                  value={download}
                />
              )}
            </div>
            {scoop && (
              <p>
                {msg("保存后退出 Matchstamp，在终端运行")}{" "}
                <code>scoop update matchstamp</code>
                {msg("。插件仍可在软件内更新。")}
              </p>
            )}
            <div className="updateActions">
              {ready && __MATCHSTAMP_UPDATES__ && (
                <a
                  href={
                    REPO_URL +
                    "/releases/tag/v" +
                    encodeURIComponent(status.offer.version)
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {msg("发行说明")}{" "}
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              )}
              {__MATCHSTAMP_UPDATES__ && busy && download !== undefined ? (
                <button
                  className="btn"
                  type="button"
                  disabled={cancelling}
                  onClick={() => cancelDownload(status.offer.token!)}
                >
                  {cancelling ? msg("正在取消…") : msg("取消下载")}
                </button>
              ) : ready && !reason && !scoop ? (
                <button
                  className="btn primary"
                  type="button"
                  onClick={() => install(status.offer)}
                >
                  {__MATCHSTAMP_UPDATES__
                    ? msg("下载并安装")
                    : msg("刷新并更新")}
                </button>
              ) : status.state === "failed" ? (
                <button className="btn" type="button" onClick={check}>
                  {msg("重新检查")}
                </button>
              ) : (
                <button
                  className="btn"
                  type="button"
                  disabled={busy}
                  onClick={close}
                >
                  {busy ? msg("更新中…") : checking ? msg("取消") : msg("完成")}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

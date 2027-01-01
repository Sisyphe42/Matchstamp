import { diagnostic, msg } from "../../i18n";
import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw, Upload, X } from "lucide-react";
import { Modal } from "../../Modal";
import { hasNewerRelease } from "../../updateVersion";
import { catalog, checkCatalogUpdate, type CatalogOffer } from "./catalog";
import {
  previewFromCatalog,
  previewFromFile,
  previewFromUrl,
  reviewPluginUpdate,
  type InstallPreview,
  type PluginUpdateTarget,
} from "./installers";
import { getInstalledPackage } from "./store";

type Props = {
  target: PluginUpdateTarget & { name: string };
  busy: boolean;
  localServer: boolean;
  webMode: boolean;
  setBusy: (value: boolean) => void;
  onReview: (candidate: InstallPreview) => void;
  onNotice: (text: string, error?: boolean) => void;
};

export function PluginUpdateAction({
  target,
  busy,
  localServer,
  webMode,
  setBusy,
  onReview,
  onNotice,
}: Props) {
  const file = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [working, setWorking] = useState(false);
  const [offer, setOffer] = useState<CatalogOffer>();
  const pinned =
    (localServer || import.meta.env.MODE === "browser") && target.source === "catalog"
      ? catalog.find((item) => item.id === target.id)
      : undefined;
  const url =
    (localServer || webMode) && target.source === "url"
      ? target.sourceUrl
      : undefined;
  const manual = !pinned && !url;
  useEffect(() => () => request.current?.abort(), []);

  function close() {
    if (request.current) {
      request.current.abort();
      return;
    }
    setOffer(undefined);
    setBusy(false);
  }

  async function check(selected?: File) {
    if (request.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setBusy(true);
    setWorking(true);
    onNotice("");
    let awaitingDownload = false;
    try {
      let candidate: InstallPreview;
      if (selected) {
        candidate = await previewFromFile(selected);
      } else if (url) {
        candidate = await previewFromUrl(url, { localServer, webMode, signal });
      } else if (pinned && !offer) {
        const next = await checkCatalogUpdate(pinned, signal);
        if (signal.aborted) return;
        if (
          target.version === next.version ||
          !hasNewerRelease(target.version, next.version)
        ) {
          onNotice(msg("{0} 暂无适用于此客户端的新版。", target.name));
          return;
        }
        awaitingDownload = true;
        setOffer(next);
        return;
      } else if (pinned && offer) {
        candidate = await previewFromCatalog(
          offer,
          offer.published,
          signal,
        );
      } else return;
      const current = await getInstalledPackage(target.id);
      if (signal.aborted) return;
      const reviewed = reviewPluginUpdate(candidate, target, current);
      if (!reviewed) onNotice(msg("{0} 已是当前来源的最新版本。", target.name));
      else onReview(reviewed);
    } catch (error) {
      if (!signal.aborted) {
        const message =
          error instanceof Error &&
          !(error instanceof TypeError || error instanceof DOMException)
            ? error.message
            : diagnostic("插件更新检查失败，请检查网络或下载地址。");
        onNotice(message, true);
      }
    } finally {
      request.current = null;
      setWorking(false);
      if (!awaitingDownload) close();
    }
  }

  const cancel = working && !offer;
  const label = cancel
    ? msg("取消检查")
    : manual
      ? msg("选择新版")
      : msg("检查更新");
  const Icon = cancel ? X : manual ? Upload : RefreshCw;
  return (
    <>
      {manual && (
        <input
          hidden
          type="file"
          accept=".mspkg"
          ref={file}
          aria-label={msg("选择新版插件 {0}", target.name)}
          onChange={(event) => {
            const selected = event.target.files?.[0];
            event.target.value = "";
            if (selected) void check(selected);
          }}
        />
      )}
      <button
        className="btn settingBtn pluginCheck"
        type="button"
        disabled={busy && !cancel}
        aria-label={label + " " + target.name}
        aria-busy={cancel}
        title={url ? msg("从原地址下载并校验 {0}", url) : undefined}
        onClick={() => {
          if (cancel) request.current?.abort();
          else if (manual) file.current?.click();
          else void check();
        }}
      >
        <Icon size={14} aria-hidden="true" />
        {label}
      </button>
      {offer && (
        <Modal title={msg("发现插件更新")} close={close}>
          <div className="pluginReviewBox">
            <dl className="pluginReviewMeta">
              <dt>{msg("插件")}</dt>
              <dd>{offer.name}</dd>
              <dt>{msg("版本")}</dt>
              <dd>
                v{target.version} → v{offer.version}
              </dd>
              <dt>{msg("下载大小")}</dt>
              <dd>{(offer.bytes / 1024 / 1024).toFixed(2)} MiB</dd>
            </dl>
            <div className="row wrap">
              <button className="btn" type="button" onClick={close}>
                {msg("取消")}
              </button>
              <button
                className="btn primary pluginDownload"
                type="button"
                aria-busy={working}
                disabled={working}
                onClick={() => void check()}
              >
                <Download size={15} aria-hidden="true" />
                {working ? msg("下载校验中") : msg("下载并审查")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

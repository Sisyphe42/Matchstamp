import { msg } from "../i18n";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  Flag,
  Grid2x2,
  Map as MapIcon,
  Notebook,
  Puzzle,
  RotateCcw,
  Target,
  Timer,
  Trophy,
  Users,
} from "lucide-react";
import type { Profile } from "../model";
import type { Vault } from "../storage";
import type { MotionPref } from "../motion";
import type { BundledPlugin, PluginTab } from "./api";
import { resolveAction, snapshot, type PluginAction } from "./bridge";
import { maxStateBytes } from "./settings";
import runtime from "../../sdk/runtime.js?raw";
import "./plugins.css";

export const pluginIcons = {
  activity: Activity,
  calendar: CalendarDays,
  chart: ChartColumn,
  clipboard: ClipboardList,
  flag: Flag,
  grid: Grid2x2,
  map: MapIcon,
  notebook: Notebook,
  puzzle: Puzzle,
  target: Target,
  timer: Timer,
  trophy: Trophy,
  users: Users,
};
export function PluginShortcuts({
  tabs,
  open,
}: {
  tabs: PluginTab[];
  open: (tab: PluginTab) => void;
}) {
  return (
    <div className="pluginShortcuts">
      {tabs.map((tab) => {
        const Icon = pluginIcons[tab.icon];
        return (
          <button
            type="button"
            key={tab.id}
            data-plugin-title={tab.label}
            data-plugin-help={tab.hint}
            onClick={() => open(tab)}
          >
            <Icon size={20} aria-hidden />
            <span>
              <b>{tab.label}</b>
              <small>{tab.hint}</small>
            </span>
            <ArrowUpRight size={16} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

const sandboxPolicy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'";
function pageSource(document: string) {
  const data = Uint8Array.from(atob(document), (c) => c.charCodeAt(0));
  const code = runtime.replace("__STATE_BYTES__", String(maxStateBytes));
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="${sandboxPolicy}">
    <meta name="referrer" content="no-referrer">
    <style>*{box-sizing:border-box}body{margin:0;display:flow-root;font:14px/1.5 system-ui,sans-serif;color:var(--mr-ink)}button,input,select,textarea{font:inherit}button{cursor:pointer}:focus-visible{outline:2px solid var(--mr-accent);outline-offset:2px}</style>
    <script>${code}</script></head><body>${new TextDecoder().decode(data)}</body></html>`;
}

const colors = [
  "surface",
  "raised",
  "well",
  "line",
  "ink",
  "muted",
  "accent",
  "tint",
  "hover",
  "solid",
  "on-solid",
];

type Props = {
  db: Vault;
  profile: Profile;
  plugin: BundledPlugin;
  tab: PluginTab;
  practice: boolean;
  light: boolean;
  motion: MotionPref;
  onAction: (action: PluginAction) => void;
};

export function PluginPage({
  db,
  profile,
  plugin,
  tab,
  practice,
  light,
  motion,
  onAction,
}: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const port = useRef<MessagePort | undefined>(undefined);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [attempt, retry] = useState(0);
  const [reduce, setReduce] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduce(media.matches);
    media.addEventListener("change", sync);
    sync();
    return () => media.removeEventListener("change", sync);
  }, []);
  const context = useMemo(
    () =>
      snapshot(db, profile, plugin, tab.id, {
        theme: light ? "light" : "dark",
        reducedMotion: motion === "off" || (motion === "auto" && reduce),
        practice,
      }),
    [db, profile, plugin, tab, light, motion, reduce, practice],
  );
  const current = useRef({ context, onAction });
  function publish() {
    const el = frame.current;
    if (!el || !port.current) return;
    const style = getComputedStyle(el);
    port.current.postMessage({
      context: current.current.context,
      colors: Object.fromEntries(
        colors.map((k) => [k, style.getPropertyValue("--" + k).trim()]),
      ),
    });
  }
  useLayoutEffect(() => {
    current.current = { context, onAction };
  }, [context, onAction]);
  // The parent applies its theme in a layout effect.
  useEffect(() => {
    publish();
  }, [context]);

  const failed = status === "error";
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || failed) return;
    const fail = () => setStatus("error");
    const timeout = window.setTimeout(fail, 8000);
    let loaded = false;
    const onLoad = () => {
      if (loaded) fail();
      loaded = true;
    };
    function connect(event: MessageEvent) {
      if (
        !el ||
        event.source !== el.contentWindow ||
        event.origin !== "null" ||
        event.data !== "matchreel:connect:2" ||
        port.current ||
        event.ports.length !== 1
      )
        return;
      const channel = event.ports[0];
      port.current = channel;
      channel.onmessage = ({ data }) => {
        if (channel !== port.current || !data || typeof data !== "object")
          return;
        if (data.type === "error") return fail();
        if (data.type === "ready") {
          clearTimeout(timeout);
          setStatus("ready");
          return;
        }
        if (data.type === "height" && Number.isFinite(data.value)) {
          el.style.height = Math.max(160, Math.min(8192, data.value)) + "px";
          return;
        }
        if (document.querySelector(".pageLens,dialog[open]")) return;
        const action = resolveAction(data, plugin, current.current.context);
        if (
          action &&
          (action.type === "save" || navigator.userActivation.isActive)
        )
          current.current.onAction(action);
      };
      publish();
    }
    window.addEventListener("message", connect);
    el.addEventListener("load", onLoad);
    const html = plugin.documents?.[tab.entry];
    if (html) el.srcdoc = pageSource(html);
    else fail();
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("message", connect);
      el.removeEventListener("load", onLoad);
      port.current?.close();
      port.current = undefined;
    };
  }, [tab, plugin, attempt, failed]);

  return (
    <section
      className="pluginPage"
      data-status={status}
      data-plugin-title={tab.label}
      data-plugin-help={tab.hint}
      aria-label={tab.label}
    >
      {failed ? (
        <div className="panel pluginFailure" role="alert">
          <h2>{msg("{0} 加载失败", tab.label)}</h2>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setStatus("loading");
              retry((i) => i + 1);
            }}
          >
            <RotateCcw size={16} />
            {msg("重试")}
          </button>
          <button
            type="button"
            className="btn"
            disabled={practice}
            onClick={() =>
              onAction({
                type: "navigate",
                page: "settings",
                pluginSettings: true,
              })
            }
          >
            {msg("插件设置")}
          </button>
        </div>
      ) : (
        <iframe
          ref={frame}
          title={tab.label}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          inert={practice}
          aria-busy={status === "loading"}
        />
      )}
    </section>
  );
}

import { getLanguage, msg } from "./i18n";
import { countExternalMediaRefs } from "./mediaRefs";
import { ReviewList } from "./ReviewList";
import { removeReviews, reviewsFor } from "./reviews";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Film,
  Clapperboard,
  Image,
  Ticket,
  FolderOpen,
  Search,
  ListFilter,
  FileSymlink,
  BookmarkPlus,
  Link2,
  Plus,
  Unlink,
  Repeat,
  Download,
  Trash2,
  Pencil,
  X,
} from "lucide-react";
import type { MediaRecordLinkItem } from "../sdk/v3";
import type { Actions, Media, Link, Mark, Battle } from "./model";
import {
  clock,
  parseClock,
  gameTimeAt,
  videoTimes,
  linkError,
  clipError,
  clipList,
  createMark,
  suggestClip,
  fingerprint,
  storedHandle,
  storeFile,
  localFiles,
  forgetMedia,
  mediaKey,
  markStatus,
  mediaStatus,
  type LocalHandle,
} from "./mediaCore";
import { gameId } from "./games";
import { resolveGamePlugin } from "./host/registry/builtins";
import { ReplayPlayer, Timeline } from "./ReplayPlayer";
import { collectCues } from "./reelTimeline";
import { VideoScan, useScan } from "./VideoScan";
import { clipsFor, highlightSignals } from "./highlights";
import { Highlights, type HighlightScope, type HighlightView } from "./HighlightLibrary";
import {
  type analysisFor,
  createAnalysisCache,
  libraryCache,
  publishLibraryCache,
} from "./videoAnalysis";
import "./media.css";

type Props = Actions & {
  scopes: HighlightScope[];
  switchProfile: (id: string) => void;
  openRecordKind: (kind: string, id: string) => void;
  target?: { id: string; time?: number; token: number; highlight?: string };
};
type Selection = { file: File; handle?: LocalHandle };
type Picker = (options: {
  multiple: boolean;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<LocalHandle[]>;
const uuid = () => crypto.randomUUID();
const icons = { video: Film, image: Image, code: Ticket };
const kindOf = (file: File): Media["kind"] | undefined =>
  file.type.startsWith("video/") || /\.(mp4|m4v|webm|mov|mkv)$/i.test(file.name)
    ? "video"
    : /^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(file.type) ||
        /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name)
      ? "image"
      : undefined;
const label = (b: Battle, formatMode?: (mode: string) => string) =>
  [
    b.favorite ? "★" : "",
    b.title || b.stage,
    b.mode && (formatMode ? formatMode(b.mode) : b.mode),
    b.weapon,
    b.time ? new Date(b.time).toLocaleString(getLanguage()) : "",
    b.id.slice(-5),
  ]
    .filter(Boolean)
    .join(" · ");
const blankLink = {
  battleId: "",
  title: "",
  start: "00:00",
  end: "",
  offset: "",
  index: -1,
};
const blankMark = {
  id: "",
  revision: "",
  title: "",
  start: "00:00",
  end: "",
  notes: "",
  tags: "",
};

export function MediaLibrary(props: Props) {
  return <Library key={props.profile.id} {...props} />;
}
function Library(props: Props) {
  const { profile: p, notify, update, target } = props;
  const currentGameId = gameId(p);
  const mediaAdapter = resolveGamePlugin(currentGameId).media;
  const demoMediaHook = mediaAdapter?.demoMediaHook;
  const linker = mediaAdapter?.linker;
  const formatMode = mediaAdapter?.formatModeLabel;
  const [selected, select] = useState<string | undefined>(
    target?.id || p.media[0]?.id,
  );
  const [highlights, showHighlights] = useState<HighlightView>();
  const [search, filter] = useState("");
  const [kind, setKind] = useState("all");
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingFilms, setLoadingFilms] = useState(
    () => demoMediaHook?.hasDemoMedia(p) ?? false,
  );
  const [credits, setCredits] = useState(() => new Map<string, string>());
  const [resolveAnalysis] = useState(() =>
    import.meta.env.RUNTIME_MCP ? libraryCache() : createAnalysisCache(),
  );
  useLayoutEffect(() => {
    if (import.meta.env.RUNTIME_MCP) publishLibraryCache(resolveAnalysis);
  }, [resolveAnalysis]);
  const [revision, refresh] = useState(0);
  const active = useRef(true);
  const picker = useRef<HTMLInputElement>(null);
  const reconnect = useRef<Media | undefined>(undefined);
  const media = p.media.find((m) => m.id === selected);
  const key = media && mediaKey(p.id, media.id);
  const [permission, setPermission] = useState<{
    key: string;
    handle: LocalHandle;
  }>();
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (target) {
      select(target.id || p.media[0]?.id);
      showHighlights(
        target.highlight != null
          ? { media: target.id, id: target.highlight, token: target.token }
          : undefined,
      );
      filter("");
      setKind("all");
    }
  }, [target?.token]);
  // Library is keyed by profile. Only opening a demo library reads its clips.
  useEffect(() => {
    if (!loadingFilms) return;
    if (!demoMediaHook) {
      setLoadingFilms(false);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    void demoMediaHook
      .loadDemoMedia(p, signal)
      .then(({ additions, upgrade, credits, seeded, failed }) => {
        if (signal.aborted) return;
        if (
          additions.length ||
          seeded.length !==
            ((p.prefs.demoFilms as string[] | undefined)?.length ?? 0)
        ) {
          update((d) => {
            if (upgrade) {
              const item = d.media.find((m) => m.id === upgrade.id);
              if (item) {
                item.fingerprint = upgrade.fingerprint;
                if (
                  upgrade.renameFrom &&
                  upgrade.renameTo &&
                  item.name === upgrade.renameFrom
                ) {
                  item.name = upgrade.renameTo;
                }
                item.duration = undefined;
              }
            }
            d.media.unshift(...additions);
            d.prefs.demoFilms = seeded;
          });
          select((previous) => additions[0]?.id ?? previous);
        }
        setCredits(credits);
        if (failed) notify(msg("部分演示录像无法读取，请检查本地文件"));
      })
      .catch(() => {
        if (!signal.aborted) notify(msg("演示录像读取失败，请检查本地文件"));
      })
      .finally(() => {
        if (!signal.aborted) setLoadingFilms(false);
      });
    return () => controller.abort();
  }, [loadingFilms]);
  useEffect(() => {
    if (
      loadingFilms ||
      !media ||
      media.kind === "code" ||
      !key ||
      localFiles.has(key)
    )
      return;
    let current = true;
    const restore = async () => {
      const h = await storedHandle(key);
      if (!h || !current) return;
      if ((await h.queryPermission()) !== "granted") {
        if (current) setPermission({ key, handle: h });
        return;
      }
      const file = await h.getFile();
      const fp = await fingerprint(file);
      if (!current || localFiles.has(key)) return;
      if (fp !== media.fingerprint) {
        notify(msg("原文件内容变化，请手动重连并核对时间轴"));
        return;
      }
      localFiles.set(key, file);
      refresh((x) => x + 1);
    };
    void restore().catch(() => {
      if (current) notify(msg("未找到原文件，请手动重连"));
    });
    return () => {
      current = false;
    };
  }, [key, media?.fingerprint, revision, loadingFilms]);

  async function attach(items: Selection[], old?: Media) {
    if (!active.current || busy || !items.length) return;
    setBusy(true);
    try {
      const additions: Media[] = [];
      let first = "",
        skipped = 0,
        persistent = true;
      for (const { file, handle } of items) {
        const kind = kindOf(file);
        if (!kind || (old && kind !== old.kind)) {
          skipped++;
          continue;
        }
        let fp: string;
        try {
          fp = await fingerprint(file);
        } catch {
          skipped++;
          continue;
        }
        if (!active.current) return;
        const match =
          old ||
          [...p.media, ...additions].find(
            (m) => m.fingerprint === fp && m.kind === kind,
          );
        const id = match?.id ?? uuid();
        const changed = old && old.fingerprint !== fp;
        if (
          changed &&
          !confirm(
            msg("文件大小或抽样指纹不同。继续会替换原文件引用并取消手动校时，保留书签、高光与对局区间。请逐段核查。"),
          )
        )
          return;
        if (!match)
          additions.push({
            id,
            kind,
            name: file.name,
            fingerprint: fp,
            links: [],
            marks: [],
          });
        if (!(await storeFile(mediaKey(p.id, id), file, handle)))
          persistent = false;
        if (!active.current) {
          if (!match) await forgetMedia(p.id, id).catch(() => undefined);
          return;
        }
        if (changed) {
          showHighlights(undefined);
          update((d) => {
            const m = d.media.find((x) => x.id === id);
            if (m) {
              m.fingerprint = fp;
              m.highlightSignals = undefined;
              m.name = file.name;
              m.duration = undefined;
              m.position = 0;
              m.links.forEach((l) => {
                l.offset = undefined;
              });
            }
          });
        }
        first ||= id;
      }
      if (additions.length)
        update((d) => {
          d.media.unshift(...additions);
        });
      if (first) {
        select(first);
        filter("");
        setKind("all");
        refresh((x) => x + 1);
      }
      notify(
        (first
          ? (additions.length
              ? msg("新增 {0} 份素材", additions.length)
              : msg("已重新连接")) + (persistent ? "" : msg("。下次打开可能需要重选文件"))
          : "") +
          (skipped ? msg(" 已跳过 {0} 个格式不符或无法读取的文件", skipped) : ""),
      );
    } catch {
      notify(msg("读取失败，请检查文件是否可访问，再重试"));
    } finally {
      if (active.current) setBusy(false);
    }
  }
  async function choose(old?: Media) {
    reconnect.current = old;
    const open = (window as Window & { showOpenFilePicker?: Picker })
      .showOpenFilePicker;
    if (picker.current) picker.current.multiple = !old;
    if (!open) {
      picker.current?.click();
      return;
    }
    try {
      const handles = await open.call(window, {
        multiple: !old,
        types: [
          {
            description: msg("录像与截图"),
            accept: {
              "video/*": [".mp4", ".m4v", ".mov", ".webm", ".mkv"],
              "image/*": [
                ".jpg",
                ".jpeg",
                ".png",
                ".webp",
                ".gif",
                ".avif",
                ".bmp",
              ],
            },
          },
        ],
      });
      const items = await Promise.all(
        handles.map(async (handle) => ({
          handle,
          file: await handle.getFile(),
        })),
      );
      if (active.current) await attach(items, old);
    } catch (err) {
      if ((err as Error).name !== "AbortError") picker.current?.click();
    }
  }
  const byId = useMemo(
    () => new Map(p.battles.map((b) => [b.id, b])),
    [p.battles],
  );
  const linkedByMedia = useMemo(() => {
    const map = new Map<string, MediaRecordLinkItem[]>();
    if (!linker?.linksByMedia) return map;
    for (const item of p.media) {
      const items = linker.linksByMedia(p, item.id);
      if (items.length) map.set(item.id, items);
    }
    return map;
  }, [linker, p]);
  const linkedItems = media ? (linkedByMedia.get(media.id) ?? []) : [];
  const visible = p.media.filter((m) => {
    if (
      kind !== "all" &&
      (kind === "loose"
        ? m.links.length || linkedByMedia.has(m.id)
        : kind === "offline"
          ? m.kind === "code" || localFiles.has(mediaKey(p.id, m.id))
          : m.kind !== kind)
    )
      return false;
    if (!search.trim()) return true;
    return [
      m.name,
      m.code,
      m.notes,
      ...m.marks.flatMap((a) => [a.title, a.notes, ...(a.tags ?? [])]),
      ...(linkedByMedia.get(m.id) ?? []).map((item) => item.title),
      ...m.links.map((l) => {
        const b = byId.get(l.battleId);
        return b
          ? [label(b, formatMode), b.mode, ...(b.aliases ?? [])].join(" ")
          : "";
      }),
    ]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase());
  });
  const [limit, more] = useState(60);
  const handle = permission?.key === key ? permission?.handle : undefined;
  if (loadingFilms)
    return (
      <div className="panel" role="status">
        {msg("正在读取本地录像…")}
      </div>
    );
  return (
    <div
      className="ml"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!busy)
          void attach(Array.from(e.dataTransfer.files, (file) => ({ file })));
      }}
    >
      <input
        hidden
        ref={picker}
        type="file"
        multiple
        accept="video/*,image/*"
        onChange={(e) => {
          const items = Array.from(e.currentTarget.files || [], (file) => ({
            file,
          }));
          e.currentTarget.value = "";
          if (items.length)
            void attach(
              reconnect.current ? items.slice(0, 1) : items,
              reconnect.current,
            );
        }}
      />
      <div className="hl-switch" role="group" aria-label={msg("媒体视图")}>
        <button aria-pressed={!highlights} onClick={() => showHighlights(undefined)}><Film size={16}/>{msg("素材库")}</button>
        <button data-guide="highlights" aria-pressed={!!highlights} onClick={() => showHighlights({})}><Clapperboard size={16}/>{msg("高光片段")}</button>
      </div>
      {highlights ? <Highlights
        {...props}
        key={highlights.token}
        view={highlights}
        resolveAnalysis={resolveAnalysis}
        back={() => showHighlights(undefined)}
        reconnectFile={m => choose(m)}
      /> : <div className="ml-grid">
        <div className="panel ml-browser">
          <div className="ml-collection">
            <h3>{msg("素材库")}</h3>
            <label className="ml-filter">
              <ListFilter size={16} aria-hidden />
              <select
                aria-label={msg("筛选媒体")}
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="all">{msg("全部素材 · {0}", p.media.length)}</option>
                <option value="video">{msg("录像")}</option>
                <option value="image">{msg("截图")}</option>
                <option value="code">{msg("回放码")}</option>
                <option value="loose">{msg("待关联")}</option>
                <option value="offline">{msg("未连接")}</option>
              </select>
            </label>
          </div>
          <label className="ml-filter-text">
            <Search aria-hidden size={15} />
            <input
              type="search"
              placeholder={msg("搜索素材")}
              aria-label={msg("搜索素材")}
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
          <div className="ml-import">
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => choose()}
              aria-label={busy ? msg("正在读取…") : msg("打开录像或截图")}
              title={msg("打开录像或截图")}
            >
              <FolderOpen />
              <span>{busy ? msg("正在读取…") : msg("打开素材")}</span>
            </button>
            <button
              className="btn"
              onClick={() => setCode("")}
              aria-label={msg("记回放码")}
              title={msg("记回放码")}
            >
              <Ticket />
              <span>{msg("记回放码")}</span>
            </button>
          </div>
          {import.meta.env.MODE === "web" && !props.practice && (
            <details className="ml-web-help">
              <summary>{msg("视频在本机解析，原片不会上传")}</summary>
              <p>
                {msg("点「打开素材」选择录像，或直接拖入文件。浏览器需要文件授权，不能只填磁盘路径。")}
              </p>
              <p>
                {msg("在播放器中点「解析视频」。离开媒体页或刷新后需重新解析。书签和对局关联会保留，备份不含原片。")}
              </p>
              <p>
                {msg("浏览器保留授权时会尝试自动连接。若显示「未连接」，请重新授权或点「重连原文件」。")}
              </p>
            </details>
          )}
          {code !== null && (
            <form
              className="ml-actions ml-code-input"
              onSubmit={(e) => {
                e.preventDefault();
                const v = code.trim().toUpperCase();
                if (!v) return;
                const match = p.media.find((m) => m.code === v),
                  id = match?.id ?? uuid();
                if (!match)
                  update((d) => {
                    d.media.unshift({
                      id,
                      kind: "code",
                      code: v,
                      name: msg("主机回放 {0}", v.slice(-4)),
                      marks: [],
                      links: [],
                    });
                  });
                select(id);
                setCode(null);
                filter("");
                setKind("all");
              }}
            >
              <input
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                aria-label={msg("回放码")}
                placeholder={msg("输入回放码，在主机内查看")}
                maxLength={80}
              />
              <button className="btn primary" disabled={!code.trim()}>
                {msg("保存回放码")}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setCode(null)}
              >
                {msg("取消")}
              </button>
            </form>
          )}
          {p.media.length > 0 && (
            <nav className="ml-list" aria-label={msg("素材列表")}>
              {!visible.length && <p>{msg("没有匹配的素材")}</p>}
              {visible.slice(0, limit).map((m) => {
                const Icon = icons[m.kind];
                return (
                  <button
                    key={m.id}
                    title={m.name}
                    aria-current={m.id === selected}
                    onClick={() => select(m.id)}
                  >
                    <Icon />
                    <span>
                      <b>{m.name}</b>
                      <small>
                        {m.kind === "code"
                          ? msg("仅索引")
                          : mediaStatus(p.id, m.id) === "error"
                            ? msg("读取失败")
                            : localFiles.has(mediaKey(p.id, m.id))
                              ? m.duration
                                ? clock(Math.floor(m.duration))
                                : msg("已连接")
                              : msg("未连接")}{" "}
                        {msg(
                          "· {0} 局 · {1} 标记",
                          new Set(m.links.map((l) => l.battleId)).size +
                            (linkedByMedia.get(m.id)?.length ?? 0),
                          m.marks.length,
                        )}
                      </small>
                    </span>
                  </button>
                );
              })}
              {visible.length > limit && (
                <button onClick={() => more(limit + 60)}>{msg("更多素材")}</button>
              )}
            </nav>
          )}
        </div>
        {p.media.length === 0 ? (
          <div className="panel ml-empty">
            <Film size={38} />
            <h3>{msg("把录像或截图拖到这里")}</h3>
            <p>
              {import.meta.env.MODE === "web"
                ? msg("选好录像后，点播放器里的「解析视频」查看时间轴事件。")
                : msg("打开素材后，可在时间轴上打书签、截取片段或关联对局。")}
            </p>
            <p className="muted">{msg("仅在本机引用原文件，推荐 MP4 / H.264。")}</p>
          </div>
        ) : media && key && visible.some((m) => m.id === selected) ? (
          <Editor
            key={key + media.fingerprint}
            {...props}
            showHighlights={showHighlights}
            media={media}
            source={credits.get(media.fingerprint ?? "")}
            file={localFiles.get(key)}
            resolveAnalysis={resolveAnalysis}
            byId={byId}
            linkedItems={linkedItems}
            proxyLoader={demoMediaHook?.proxyLoader}
            choose={() => choose(media)}
            authorize={
              handle
                ? async () => {
                    try {
                      if ((await handle.requestPermission()) === "granted")
                        await attach(
                          [{ file: await handle.getFile(), handle }],
                          media,
                        );
                      else notify(msg("尚未授权，可手动重连"));
                    } catch {
                      notify(msg("文件不可访问，请手动重连"));
                    }
                  }
                : undefined
            }
            remove={() => {
              const externalRefs = countExternalMediaRefs(p, media.id);
              if (externalRefs > 0 && !linker?.detachMedia) {
                notify(
                  msg("当前游戏插件缺少关联解除能力，暂不可移除仍被扩展记录引用的素材"),
                );
                return;
              }
              const warning = linker?.detachWarning?.(p, media.id) ?? "";
              if (
                !confirm(
                  msg(
                    "从本档案移除该素材、{0} 条标记、{1} 条高光及 {2} 处关联？{3}保留外部原片和对局。",
                    media.marks.length,
                    media.highlights?.length ?? 0,
                    media.links.length + linkedItems.length,
                    warning,
                  ),
                )
              )
                return;
              let blocked = false;
              update(
                (d) => {
                  linker?.detachMedia?.(d, media.id);
                  if (countExternalMediaRefs(d, media.id) > 0) {
                    blocked = true;
                    return;
                  }
                  removeReviews(d, "media", media.id);
                  if (d.highlightReel) {
                    const ids = new Set(d.media.find(m => m.id === media.id)?.highlights?.map(h => h.id));
                    d.highlightReel = d.highlightReel.filter(id => !ids.has(id));
                  }
                  d.media = d.media.filter((x) => x.id !== media.id);
                },
                () => {
                  if (blocked) {
                    notify(msg("关联记录解除失败，已保留该素材以防破坏档案"));
                    return;
                  }
                  void forgetMedia(p.id, media.id).catch(() =>
                    notify(msg("本机的文件授权缓存清理失败")),
                  );
                },
              );
              if (!blocked) {
                select(p.media.find((m) => m.id !== media.id)?.id);
              }
            }}
          />
        ) : (
          <div className="panel ml-empty">{msg("请选择一份素材")}</div>
        )}
      </div>}
    </div>
  );
}

type EditorProps = Props & {
  showHighlights: (view: HighlightView) => void;
  resolveAnalysis: typeof analysisFor;
  linkedItems: MediaRecordLinkItem[];
  proxyLoader?: (file: File, signal: AbortSignal) => Promise<File | undefined>;
  media: Media;
  source?: string;
  file?: File;
  byId: Map<string, Battle>;
  choose: () => void;
  authorize?: () => void;
  remove: () => void;
};
function Editor({
  showHighlights,
  practice,
  profile: p,
  update,
  notify,
  media: m,
  linkedItems,
  proxyLoader,
  openRecordKind,
  source,
  target,
  file,
  resolveAnalysis,
  byId,
  choose,
  authorize,
  remove,
  detail,
}: EditorProps) {
  const currentGameId = gameId(p);
  const plugin = resolveGamePlugin(currentGameId);
  const mediaAdapter = plugin.media;
  const formatMode = mediaAdapter?.formatModeLabel;
  const timelineTitle = mediaAdapter?.linker?.timelineTitle;
  const video = useRef<HTMLVideoElement>(null);
  const key = mediaKey(p.id, m.id);
  const isVideo = m.kind === "video";
  const [opened, setOpened] = useState<{
    file: File;
    url: string;
  }>();
  const url = opened?.file === file ? opened?.url : undefined;
  const [broken, setBroken] = useState(false);
  const [pos, position] = useState(m.position ?? 0);
  const analysis =
    url && file && isVideo ? resolveAnalysis(file, currentGameId) : undefined;
  const scan = useScan(analysis)?.result;
  const language = getLanguage();
  const cues = useMemo(
    () =>
      collectCues(
        m,
        scan,
        (id) => {
          const battle = byId.get(id);
          return battle ? label(battle, formatMode) : msg("关联记录已移除");
        },
        linkedItems.flatMap((item) =>
          item.time == null
            ? []
            : [{ time: item.time, label: item.title, title: timelineTitle }],
        ),
        reviewsFor(p, "media", m.id),
      ),
    [
      language,
      m.duration,
      m.links,
      m.marks,
      m.id,
      scan,
      byId,
      formatMode,
      timelineTitle,
      p.aiReviews,
      linkedItems,
    ],
  );
  const [mark, setMark] = useState<typeof blankMark>();
  const [link, setLink] = useState<typeof blankLink>();
  const [findBattle, setFindBattle] = useState("");
  const [loop, repeat] = useState("");
  const [markSearch, setSearch] = useState("");
  const [jump, setJump] = useState("");
  const [options, setOptions] = useState<number[]>([]);
  const [markTitle, name] = useState(m.name);
  const [notes, note] = useState(m.notes || "");
  const [meta, showMeta] = useState(false);
  const pending = useRef<{ time: number; play: boolean } | undefined>(
    undefined,
  );
  const last = useRef(m.position ?? 0);
  const scene = gameTimeAt(m.links, pos);
  const looped = m.marks.find((x) => x.id === loop);
  const ready = isVideo && !!url && !broken;
  function modify(fn: (item: Media) => void) {
    update((d) => {
      const item = d.media.find((x) => x.id === m.id);
      if (item) fn(item);
    });
  }
  useEffect(() => {
    setBroken(false);
    repeat("");
    if (!file) {
      setOpened(undefined);
      return;
    }
    const src = URL.createObjectURL(file);
    setOpened({ file, url: src });
    return () => {
      URL.revokeObjectURL(src);
    };
  }, [file]);
  useEffect(() => {
    if (target?.id === m.id && target.time != null && target.highlight == null) {
      jumpTo(target.time);
    }
  }, [target?.token]);
  function remember(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    const t = Math.round(seconds * 1000) / 1000;
    if (t === last.current) return;
    last.current = t;
    modify((item) => {
      item.position = t;
    });
  }
  function jumpTo(time: number) {
    repeat("");
    seek(time, true);
    video.current?.scrollIntoView({ block: "nearest" });
  }
  function startPlayback(v: HTMLVideoElement) {
    void v.play().catch((error) => {
      if (v === video.current && error.name !== "AbortError")
        notify(msg("浏览器未能开始播放，请点击播放器继续"));
    });
  }
  function seek(t: number, play = false) {
    const v = video.current;
    if (
      !Number.isFinite(t) ||
      t < 0 ||
      (m.duration != null && t > m.duration + 0.001)
    ) {
      notify(msg("时间超出视频范围，请核对校时"));
      return;
    }
    if (!v || v.readyState === 0) {
      pending.current = { time: t, play };
      position(t);
      return;
    }
    pending.current = undefined;
    v.currentTime = t;
    if (play) startPlayback(v);
    position(t);
    remember(t);
  }
  // Use the media frame clock for short loops; timeupdate can be spaced hundreds of milliseconds apart.
  useEffect(() => {
    const v = video.current;
    if (!v || !looped?.end) return;
    let frame = 0;
    const check = () => {
      if (!v.paused && !v.seeking && v.currentTime >= looped.end!)
        v.currentTime = looped.time;
      frame = requestAnimationFrame(check);
    };
    check();
    return () => cancelAnimationFrame(frame);
  }, [looped, url]);
  function skip(delta: number) {
    repeat("");
    seek(
      Math.max(
        0,
        Math.min(
          m.duration ?? Infinity,
          (video.current?.currentTime ?? pos) + delta,
        ),
      ),
    );
  }
  function tick(v: HTMLVideoElement) {
    if (looped?.end != null && v.currentTime >= looped.end) {
      v.currentTime = looped.time;
      if (v.ended) void v.play().catch(() => repeat(""));
    }
    position(v.currentTime);
    if (!looped && Math.abs(v.currentTime - last.current) >= 5)
      remember(v.currentTime);
  }
  const markForm = useRef<HTMLFormElement>(null);
  function markNow(clip = false) {
    video.current?.pause();
    const t = video.current?.currentTime ?? pos;
    const span =
      clip && m.duration ? suggestClip(t, m.links, m.duration) : undefined;
    setMark({
      ...blankMark,
      start: clock(span?.start ?? t),
      end: span ? clock(span.end) : "",
    });
  }
  function saveMark() {
    if (!mark) return;
    const previous = m.marks.find(x => x.id === mark.id);
    if (mark.id && (!previous || (previous.revision ?? "") !== mark.revision)) {
      notify(msg("标记已变化，请取消后重新打开核对"));
      return;
    }
    const time = parseClock(mark.start),
      end = mark.end.trim() ? parseClock(mark.end) : undefined;
    const error = clipError(
      { start: time, end },
      isVideo ? m.links : [],
      isVideo ? m.duration : undefined,
    );
    if (error) {
      notify(error);
      return;
    }
    const saved: Mark = {
      id: mark.id || uuid(),
      revision: uuid(),
      title:
        mark.title.trim() ||
        (m.kind === "image"
          ? msg("截图笔记")
          : end != null
            ? msg("片段 {0}", clock(time))
            : msg("书签 {0}", clock(time))),
      time,
      end,
      notes: mark.notes.trim(),
      tags: [...new Set(mark.tags.split(/[，,、\s]+/).filter(Boolean))],
    };
    modify((item) => {
      item.marks = createMark(item, saved);
    });
    setMark(undefined);
    setSearch("");
    repeat("");
    notify(msg("已保存标记"));
  }
  function linkDraft(index = -1) {
    const old = m.links[index];
    setFindBattle("");
    setOptions([]);
    setLink({
      ...blankLink,
      index,
      battleId: old?.battleId ?? "",
      start: clock(old?.start ?? (isVideo ? pos : 0)),
      end: old?.end != null ? clock(old.end) : "",
      offset: old?.offset != null ? clock(old.offset) : "",
    });
  }
  function saveLink() {
    if (!link) return;
    const { battleId, index } = link;
    const candidate: Link = {
      battleId: battleId || uuid(),
      start: parseClock(link.start),
      end: link.end.trim() ? parseClock(link.end) : undefined,
      offset: link.offset.trim() ? parseClock(link.offset) : undefined,
    };
    const invalid = linkError(m, candidate, index);
    if (invalid) {
      notify(invalid);
      return;
    }
    if (battleId && !byId.has(battleId)) {
      notify(msg("该对局已移除，请重新选择"));
      return;
    }
    update((d) => {
      const item = d.media.find((x) => x.id === m.id);
      if (!item) return;
      if (!battleId)
        d.battles.unshift({
          id: candidate.battleId,
          title: link.title.trim() || m.name + " · " + clock(candidate.start),
          source: "手录",
          stage: "",
          mode: "",
          lobby: "",
          weapon: "",
          version: "",
          result: "other",
          issue: "待确认",
        });
      if (index >= 0) item.links.splice(index, 1);
      item.links.push(candidate);
      item.links.sort((a, b) => a.start - b.start);
    });
    setOptions([]);
    setLink(undefined);
    notify(battleId ? msg("已保存关联") : msg("已建待确认对局，未计入胜率"));
  }
  function jumpGame(battleId: string) {
    const t = parseClock(jump);
    if (!Number.isFinite(t)) {
      notify(msg("请先输入局内已过时间"));
      return;
    }
    const times = videoTimes(m.links, battleId, t);
    if (!times.length) {
      notify(msg("该局内时间不在已校准区间"));
      setOptions([]);
      return;
    }
    if (times.length === 1) {
      jumpTo(times[0]);
      setOptions([]);
    } else setOptions(times);
  }
  function exportList() {
    if (
      isVideo &&
      m.marks.some((x) =>
        clipError({ start: x.time, end: x.end }, m.links, m.duration),
      )
    ) {
      notify(msg("请先修正超出边界的标记"));
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(clipList(m), null, 2)], {
        type: "application/json",
      }),
    );
    a.download = msg("标记清单.json");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function fail() {
    markStatus(key, "error");
    setBroken(true);
  }
  const filteredBattles = useMemo(() => {
    if (!link) return [];
    const selected = byId.get(link.battleId);
    const search = findBattle.trim().toLowerCase();
    const rows: Battle[] = selected ? [selected] : [];
    for (const b of p.battles) {
      if (
        b.id !== link.battleId &&
        (!search || label(b, formatMode).toLowerCase().includes(search))
      )
        rows.push(b);
      if (rows.length >= 100) break;
    }
    return rows;
  }, [findBattle, link?.battleId, p.battles, Boolean(link), formatMode, language]);
  const filteredMarks = m.marks.filter((x) =>
    [x.title, x.notes, ...(x.tags ?? [])]
      .join(" ")
      .toLowerCase()
      .includes(markSearch.trim().toLowerCase()),
  );
  return (
    <section className="ml-work">
      <div className="panel ml-preview">
        <div className="ml-actions ml-file">
          <div className="ml-file-title">
            <h3>{m.name}</h3>
            {source && <small>{msg("来源 · {0}", source)}</small>}
            {m.via === "external" && <small>{msg("来源 · 外部 AI")}</small>}
          </div>
          <button
            className="btn"
            aria-label={msg("资料")}
            title={msg("资料")}
            aria-expanded={meta}
            onClick={() => showMeta(!meta)}
          >
            <Pencil />
            <span>{msg("资料")}</span>
          </button>
          {m.kind !== "code" && (
            <button
              className="btn"
              aria-label={msg("重连原文件")}
              title={msg("重连原文件")}
              onClick={choose}
            >
              <FileSymlink />
              <span>{msg("重连原文件")}</span>
            </button>
          )}
          <button
            className="btn"
            onClick={remove}
            aria-label={msg("移除素材")}
            title={msg("移除素材")}
          >
            <Trash2 />
          </button>
        </div>
        {meta && (
          <form
            className="ml-form"
            onSubmit={(e) => {
              e.preventDefault();
              modify((item) => {
                item.name = markTitle.trim() || m.name;
                item.notes = notes.trim();
              });
              showMeta(false);
            }}
          >
            <label>
              {msg("素材名称")}
              <input
                required
                value={markTitle}
                onChange={(e) => name(e.target.value)}
              />
            </label>
            <label>
              {msg("私人备注")}
              <textarea value={notes} onChange={(e) => note(e.target.value)} />
            </label>
            <button className="btn primary">{msg("保存资料")}</button>
          </form>
        )}
        {practice && !url && m.duration != null ? (
          <div className="ml-screen guidePlayback">
            <div className="row between">
              <b>{msg("练习时间轴")}</b>
              <span>{clock(pos)} / {clock(m.duration ?? 0)}</span>
            </div>
            <Timeline cues={cues} gameId={currentGameId} duration={m.duration ?? 0} position={pos}
              scrub={position} jump={jumpTo} />
          </div>
        ) : m.kind === "code" ? (
          <div className="ml-empty ml-code">
            <Ticket />
            <strong>{m.code}</strong>
            <p>{msg("在主机回放中输入此码，按局内时间复查。")}</p>
          </div>
        ) : broken || !url ? (
          <div className="ml-empty ml-lost">
            <Unlink />
            <strong>{broken ? msg("无法读取这份素材") : msg("未连接本地文件")}</strong>
            <p>
              {broken
                ? msg("请确认文件位置与格式，录像建议 MP4 / H.264。")
                : msg("重新选择原文件，继续使用已保存的标记。")}
            </p>
            {authorize && (
              <button className="btn primary" onClick={authorize}>
                {msg("重新授权")}
              </button>
            )}
          </div>
        ) : isVideo ? (
          <ReplayPlayer
            key={url}
            video={video}
            duration={m.duration ?? 0}
            position={pos}
            scene={scene}
            cues={cues}
            gameId={currentGameId}
            scanner={
              analysis && m.duration != null && (
                <VideoScan
                  analysis={analysis}
                  autoStart={!!source}
                  proxyLoader={proxyLoader}
                  onScan={(result) => {
                    if (localFiles.get(key) !== file) return;
                    const signals = highlightSignals(result);
                    if (JSON.stringify(m.highlightSignals ?? []) !== JSON.stringify(signals))
                      modify((item) => {
                        if (item.fingerprint === m.fingerprint)
                          item.highlightSignals = signals;
                      });
                  }}
                />
              )
            }
            jump={jumpTo}
            skip={skip}
            scrub={(time) => {
              repeat("");
              const v = video.current;
              if (v) {
                v.currentTime = time;
                position(time);
              }
            }}
            bookmark={() => {
              markNow();
              requestAnimationFrame(() =>
                markForm.current?.scrollIntoView({ block: "center" }),
              );
            }}
            notify={notify}
            loop={
              looped?.end == null
                ? undefined
                : { start: looped.time, end: looped.end }
            }
            stopLoop={() => repeat("")}
          >
            <video
              playsInline
              preload="metadata"
              src={url}
              ref={video}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (!Number.isFinite(v.duration) || v.duration <= 0) {
                  fail();
                  return;
                }
                if (
                  m.duration != null &&
                  Math.abs(m.duration - v.duration) > 0.1
                ) {
                  if (!confirm(msg("文件时长有变化，是否继续并清除旧校时？"))) {
                    fail();
                    return;
                  }
                  modify((item) => {
                    item.links.forEach((l) => {
                      l.offset = undefined;
                    });
                  });
                }
                if (m.duration !== v.duration)
                  modify((item) => {
                    item.duration = v.duration;
                  });
                const request = pending.current;
                const t = request?.time ?? m.position ?? 0;
                pending.current = undefined;
                v.currentTime = t < v.duration ? t : 0;
                position(v.currentTime);
                if (request?.play && t < v.duration) startPlayback(v);
              }}
              onLoadedData={() => markStatus(key, "ready")}
              onError={fail}
              onPause={(e) => remember(e.currentTarget.currentTime)}
              onSeeked={(e) => {
                if (!looped) remember(e.currentTarget.currentTime);
              }}
              onTimeUpdate={(e) => tick(e.currentTarget)}
              onEnded={(e) => {
                if (looped) {
                  e.currentTarget.currentTime = looped.time;
                  void e.currentTarget.play().catch(() => repeat(""));
                }
              }}
            />
          </ReplayPlayer>
        ) : (
          <img
            src={url}
            alt={m.name}
            onLoad={() => markStatus(key, "ready")}
            onError={fail}
          />
        )}
        {m.notes && !meta && <p className="ml-text">{m.notes}</p>}
        {isVideo && (
          <div className="ml-actions hl-original">
            <button className="btn" onClick={() => showHighlights({media:m.id})}>
              <Clapperboard />
              {msg(
                "本片高光 · {0}",
                clipsFor(p, m, scan).filter((row) => row.highlight.state !== "ignored").length,
              )}
            </button>
            {ready && !!m.duration && <button className="btn" onClick={() => {
              const time = Math.min(video.current?.currentTime ?? pos, m.duration! - 0.001);
              showHighlights({media:m.id, draft:{
                id:"draft:manual", state:"pending", source:"manual",
                ...suggestClip(time, m.links, m.duration!),
                title: msg("高光 {0}", clock(time)),
                triggers:[{kind:"manual", time, title:"手动选取", evidence:"播放器位置"}],
              }});
            }}><Plus/>{msg("新建高光")}</button>}
          </div>
        )}
        <ReviewList
          profile={p}
          update={update}
          target="media"
          id={m.id}
          pause={isVideo ? () => {
            video.current?.pause();
            return video.current?.currentTime ?? pos;
          } : undefined}
          jump={time => url ? jumpTo(time) : notify(msg("请先重新连接原文件"))}
        />
      </div>

      <div className="panel">
        <div className="ml-actions">
          <h3>{msg("标记与片段 · {0}", m.marks.length)}</h3>
          <button className="btn primary" data-guide="mark" onClick={() => markNow()}>
            <BookmarkPlus />
            {m.kind === "image" ? msg("写笔记") : msg("添加书签")}
          </button>
          {ready && (
            <button className="btn" onClick={() => markNow(true)}>
              {msg("截取前 8 后 5 秒")}
            </button>
          )}
          {m.marks.length > 0 && (
            <button className="btn" onClick={exportList}>
              <Download />
              {msg("导出清单")}
            </button>
          )}
        </div>
        {mark && (
          <form
            ref={markForm}
            className="ml-form"
            onSubmit={(e) => {
              e.preventDefault();
              saveMark();
            }}
          >
            <label>
              {msg("标题")}
              <input
                autoFocus
                placeholder={msg("例如，推进前等队友")}
                data-guide="mark-title"
                value={mark.title}
                onChange={(e) => setMark({ ...mark, title: e.target.value })}
              />
            </label>
            {m.kind !== "image" && (
              <div className="ml-actions">
                <label>
                  {isVideo ? msg("视频") : msg("局内")}{msg("起点")}
                  <input
                    value={mark.start}
                    onChange={(e) =>
                      setMark({ ...mark, start: e.target.value })
                    }
                  />
                </label>
                {ready && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setMark({ ...mark, start: clock(pos) })}
                  >
                    {msg("设为入点")}
                  </button>
                )}
                <label>
                  {msg("结束（选填）")}
                  <input
                    value={mark.end}
                    placeholder={msg("分:秒")}
                    onChange={(e) => setMark({ ...mark, end: e.target.value })}
                  />
                </label>
                {ready && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setMark({ ...mark, end: clock(pos) })}
                  >
                    {msg("设为出点")}
                  </button>
                )}
              </div>
            )}
            <label>
              {msg("标签")}
              <input
                placeholder={msg("用逗号或空格分隔")}
                value={mark.tags}
                onChange={(e) => setMark({ ...mark, tags: e.target.value })}
              />
            </label>
            <label>
              {msg("私人笔记")}
              <textarea
                value={mark.notes}
                onChange={(e) => setMark({ ...mark, notes: e.target.value })}
              />
            </label>
            <div className="ml-actions">
              <button className="btn primary">{msg("保存标记")}</button>
              <button
                type="button"
                className="btn"
                onClick={() => setMark(undefined)}
              >
                {msg("取消")}
              </button>
            </div>
          </form>
        )}
        {!m.marks.length && !mark && (
          <p className="muted">
            {ready
              ? msg("聚焦播放器后按 M 设书签，方向键跳 5 秒，空格播放或暂停。")
              : msg("留下观察和疑问，随时查回。")}
          </p>
        )}
        {m.marks.length > 0 && (
          <>
            <div className="ml-actions">
              <input
                type="search"
                value={markSearch}
                placeholder={msg("筛选标记、标签和笔记")}
                onChange={(e) => setSearch(e.target.value)}
              />
              <small>{msg("仅导出时间、标题和标签，不含私人笔记。")}</small>
            </div>
            {!filteredMarks.length && <p>{msg("没有匹配的标记")}</p>}
          </>
        )}
        {filteredMarks.map((x) => {
          const game = isVideo ? gameTimeAt(m.links, x.time) : undefined;
          const error =
            isVideo &&
            clipError({ start: x.time, end: x.end }, m.links, m.duration);
          return (
            <div key={x.id} className="ml-entry">
              <div className="ml-actions">
                <button
                  className="ml-name"
                  disabled={!ready || !!error}
                  onClick={() => jumpTo(x.time)}
                >
                  {m.kind !== "image" && (
                    <b>
                      {clock(x.time)}
                      {x.end != null ? " – " + clock(x.end) : ""}{" "}
                    </b>
                  )}
                  {x.title}
                </button>
                {ready && x.end != null && !error && (
                  <button
                    className="btn"
                    aria-pressed={loop === x.id}
                    onClick={() => {
                      if (loop === x.id) {
                        repeat("");
                        video.current?.pause();
                        return;
                      }
                      repeat(x.id);
                      seek(x.time);
                      void video.current?.play().catch(() => repeat(""));
                    }}
                  >
                    <Repeat />
                    {loop === x.id ? msg("停止") : msg("循环")}
                  </button>
                )}
                <button
                  className="btn"
                  aria-label={msg("编辑标记 {0}", x.title)}
                  onClick={() =>
                    setMark({
                      id: x.id,
                      revision: x.revision ?? "",
                      title: x.title,
                      start: clock(x.time),
                      end: x.end != null ? clock(x.end) : "",
                      tags: x.tags?.join(" ") || "",
                      notes: x.notes || "",
                    })
                  }
                >
                  <Pencil />
                </button>
                <button
                  className="btn"
                  aria-label={msg("删除标记 {0}", x.title)}
                  onClick={() => {
                    if (confirm(msg("删除标记和附带的笔记？"))) {
                      modify((item) => {
                        item.marks = item.marks.filter((y) => y.id !== x.id);
                      });
                      if (mark?.id === x.id) setMark(undefined);
                      if (loop === x.id) repeat("");
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
              {error && <p role="alert">{error}</p>}
              {game !== undefined && !error && (
                <small>{msg("局内 {0}", clock(game))}</small>
              )}
              {x.tags?.length ? (
                <small>{x.tags.map((t) => "#" + t).join(" ")}</small>
              ) : null}
              {x.notes && <p className="ml-text">{x.notes}</p>}
            </div>
          );
        })}
      </div>

      <div className="panel">
        <div className="ml-actions">
          <h3>{msg("对局与校时")}</h3>
          {(isVideo || !m.links.length) && (
            <button className="btn" onClick={() => linkDraft()}>
              <Plus />
              {msg("关联对局")}
            </button>
          )}
        </div>
        {link && (
          <form
            className="ml-form"
            onSubmit={(e) => {
              e.preventDefault();
              saveLink();
            }}
          >
            <input
              placeholder={msg("搜索当前档案中的对局")}
              value={findBattle}
              onChange={(e) => setFindBattle(e.target.value)}
            />
            <label>
              {msg("选择对局")}
              <select
                value={link.battleId}
                onChange={(e) => setLink({ ...link, battleId: e.target.value })}
              >
                <option value="">{msg("新建待确认对局")}</option>
                {filteredBattles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {label(b, formatMode)}
                  </option>
                ))}
              </select>
            </label>
            {!link.battleId && (
              <label>
                {msg("新对局名称")}
                <input
                  placeholder={msg("默认使用素材名与起点")}
                  value={link.title}
                  onChange={(e) => setLink({ ...link, title: e.target.value })}
                />
              </label>
            )}
            {isVideo && (
              <>
                <div className="ml-actions">
                  <label>
                    {msg("视频起点")}
                    <input
                      value={link.start}
                      onChange={(e) =>
                        setLink({ ...link, start: e.target.value })
                      }
                    />
                  </label>
                  {ready && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setLink({ ...link, start: clock(pos) })}
                    >
                      {msg("使用当前起点")}
                    </button>
                  )}
                  <label>
                    {msg("视频终点")}
                    <input
                      value={link.end}
                      placeholder={msg("默认到片尾")}
                      onChange={(e) =>
                        setLink({ ...link, end: e.target.value })
                      }
                    />
                  </label>
                  {ready && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setLink({ ...link, end: clock(pos) })}
                    >
                      {msg("使用当前终点")}
                    </button>
                  )}
                </div>
                <label>
                  {msg("视频起点对应的局内已过时间")}
                  <input
                    placeholder={msg("开局填 00:00，留空不校时")}
                    value={link.offset}
                    onChange={(e) =>
                      setLink({ ...link, offset: e.target.value })
                    }
                  />
                </label>
                <small>
                  {msg("使用分:秒或秒数。只校准原速连续画面，暂停、倒带或跳剪后请另建区间。")}
                </small>
              </>
            )}
            <div className="ml-actions">
              <button className="btn primary">
                <Link2 />
                {msg("保存关联")}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setLink(undefined)}
              >
                <X />
                {msg("取消")}
              </button>
            </div>
          </form>
        )}
        {linkedItems.map((item) => (
          <div className="ml-entry" key={item.id}>
            <div className="ml-actions">
              <button
                className="ml-name"
                disabled={!plugin.workspace?.recordKinds?.some((kind) => kind.id === item.kind)}
                onClick={() => openRecordKind(item.kind, item.id)}
              >
                {item.title}
              </button>
              {ready && item.time != null && (
                <button className="btn" onClick={() => jumpTo(item.time!)}>
                  {clock(item.time)}
                </button>
              )}
            </div>
          </div>
        ))}
        {!m.links.length && !linkedItems.length && !link && (
          <p className="muted">
            {msg("可关联已有对局，或创建一条不计入胜率的待确认记录。")}
          </p>
        )}
        {ready && m.links.some((x) => x.offset != null) && (
          <div className="ml-actions">
            <input
              value={jump}
              onChange={(e) => {
                setJump(e.target.value);
                setOptions([]);
              }}
              placeholder={msg("局内已过时间，输入后选择下方对局")}
            />
            {options.length > 1 && (
              <>
                {msg("多处匹配")}
                {options.map((t) => (
                  <button className="btn" key={t} onClick={() => jumpTo(t)}>
                    {clock(t)}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
        {m.links.map((l, i) => {
          const b = byId.get(l.battleId);
          return (
            <div key={i} className="ml-entry">
              <div className="ml-actions">
                <button
                  className="ml-name"
                  disabled={!b}
                  onClick={() => detail(l.battleId)}
                >
                  {b ? label(b, formatMode) : msg("关联记录已移除")}
                </button>
                {ready && l.offset != null && (
                  <button className="btn" onClick={() => jumpGame(l.battleId)}>
                    {msg("按局内时间跳转")}
                  </button>
                )}
                <button
                  className="btn"
                  aria-label={msg("编辑关联")}
                  onClick={() => linkDraft(i)}
                >
                  <Pencil />
                </button>
                <button
                  className="btn"
                  aria-label={msg("解除关联")}
                  onClick={() => {
                    if (confirm(msg("只解除该区间的关联，保留对局和标记？"))) {
                      modify((item) => {
                        item.links.splice(i, 1);
                      });
                      setLink(undefined);
                      setOptions([]);
                    }
                  }}
                >
                  <Unlink />
                </button>
              </div>
              {isVideo && (
                <button
                  className="ml-name"
                  disabled={!ready}
                  onClick={() => jumpTo(l.start)}
                >
                  {clock(l.start)} – {l.end == null ? msg("片尾") : clock(l.end)} ·{" "}
                  {l.offset == null ? msg("未校时") : msg("对应局内 {0}", clock(l.offset))}
                </button>
              )}
              {isVideo &&
                m.duration != null &&
                (l.start >= m.duration ||
                  (l.end ?? 0) > m.duration + 0.0005) && (
                  <p role="alert">{msg("区间超出录像时长，请重新校时。")}</p>
                )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Parsed } from "./importer";
import type { Batch, Battle, CoopShift } from "./model";
import {
  clearBackfill,
  loadBackfill,
  localRead,
  readStatInk,
  readStatInkBackfill,
  readStatInkIncremental,
  recentCoopUploads,
  recentUploads,
  saveBackfill,
  screenName,
  statConfig,
  uploadCoverage,
  type BackfillCursor,
  type BackfillResult,
} from "./communitySync";
import { readStatInkCoop, type ParsedCoop } from "./coopImport";
import type { AutoSyncInterval, AutoSyncPrefs } from "./autoSync";
import { readSendou, type SendouQuery, type SendouSummary } from "./sendou";
import { stageName } from "./stageArt";
import { day, clock } from "./labels";

export type Site = "stat.ink" | "sendou.ink";

export type BackfillMeta = {
  username: string;
  nextPage: number;
  pagesRead: number;
  totalSeen: number;
  reachedEnd: boolean;
  failedPage?: number;
  partialError?: string;
};

type VsRange = number | "auto" | "incremental" | "backfill";
type CoopRange = number | "auto";

function coopUploadCoverage(ids: Set<string>, coops: CoopShift[]) {
  const known = new Set<string>();
  for (const shift of coops) {
    const id = shift.extra?.["上传编号"];
    if (typeof id === "string" && ids.has(id.toLowerCase()))
      known.add(id.toLowerCase());
  }
  return {
    total: ids.size,
    known: known.size,
    unmatched: ids.size - known.size,
  };
}

function tryScreenName(input: string): string {
  const match = input
    .trim()
    .match(
      /^(?:https:\/\/stat\.ink\/@|@?)(\w{1,64})(?:\/(?:salmon3(?:\.json)?|spl3(?:\/index\.json)?))?\/?$/i,
    );
  return match ? match[1] : "";
}

function mergeCursor(
  prev: BackfillCursor | null,
  meta: BackfillMeta,
): BackfillCursor {
  const sameUser =
    prev && prev.username.toLowerCase() === meta.username.toLowerCase();
  return {
    username: meta.username,
    nextPage: meta.nextPage,
    pagesDone: (sameUser ? prev.pagesDone : 0) + meta.pagesRead,
    totalRead: (sameUser ? prev.totalRead : 0) + meta.totalSeen,
    reachedEnd: meta.reachedEnd,
    updatedAt: Date.now(),
    ...(meta.partialError ? { lastError: meta.partialError } : {}),
  };
}

export function CommunityPanel({
  site,
  profileId,
  batches,
  battles,
  coops,
  reset,
  preview,
  previewCoop,
  onBackfillResult,
  autoSyncPrefs,
  onAutoSyncPrefsChange,
  onCheckAutoSync,
}: {
  site: Site;
  profileId: string;
  batches: Batch[];
  battles: Battle[];
  coops: CoopShift[];
  reset: () => void;
  preview: (name: string, parsed: Parsed, status: string) => void;
  previewCoop: (name: string, parsed: ParsedCoop, status: string) => void;
  onBackfillResult?: (meta: BackfillMeta) => void;
  autoSyncPrefs?: AutoSyncPrefs;
  onAutoSyncPrefsChange?: (next: AutoSyncPrefs) => void;
  onCheckAutoSync?: () => void;
}) {
  const stat = site === "stat.ink";
  const previous = batches.find((b) =>
    /^stat\.ink (?:打工 )?@\w+ · 第 /.test(b.name),
  );
  const account = previous?.name.split("@")[1]?.split(" ")[0] ?? "";
  const [syncKind, setSyncKind] = useState<"vs" | "coop">("vs");
  const [user, setUser] = useState(stat ? account : "");
  const [page, setPage] = useState("1");
  const [pages, setPages] = useState<VsRange>(1);
  const [coopPages, setCoopPages] = useState<CoopRange>("auto");
  const [backfillBatch, setBackfillBatch] = useState<5 | 10>(5);
  const [cursor, setCursor] = useState<BackfillCursor | null>(() =>
    stat ? loadBackfill(profileId) : null,
  );
  const [loading, setLoading] = useState(stat);
  const [configured, setConfigured] = useState(false);
  const [local, setLocal] = useState(false);
  const [verified, setVerified] = useState<ReturnType<typeof uploadCoverage>>();
  const [upToDate, setUpToDate] = useState<{
    message: string;
    canVerifyPublic: boolean;
  }>();
  const [partialBackfill, setPartialBackfill] = useState<{
    result: BackfillResult;
    meta: BackfillMeta;
  }>();
  useEffect(() => {
    if (!stat) return;
    setCursor(loadBackfill(profileId));
  }, [stat, profileId]);
  useEffect(() => {
    if (!stat) return;
    const controller = new AbortController();
    statConfig(AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]))
      .then(({ configured, username }) => {
        if (controller.signal.aborted) return;
        setConfigured(configured);
        setLocal(configured);
        if (configured) setPages("auto");
        if (!account && username) setUser(username);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("无法检查本机配置，当前未使用本机密钥。");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [stat, account]);
  const [query, setQuery] = useState<SendouQuery>("user");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<SendouSummary>();
  const [hasKey, setHasKey] = useState(false);
  const token = useRef<HTMLInputElement>(null);
  const identity = useRef<HTMLInputElement>(null);
  const start = useRef<HTMLInputElement>(null);
  const advanced = useRef<HTMLDetailsElement>(null);
  const pending = useRef<AbortController>(null);
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (error || summary || upToDate || partialBackfill)
      feedback.current?.scrollIntoView({ block: "nearest" });
  }, [error, summary, upToDate, partialBackfill]);
  function clear() {
    setError("");
    setStatus("");
    setSummary(undefined);
    setUpToDate(undefined);
    setPartialBackfill(undefined);
    reset();
  }
  function cancel() {
    pending.current?.abort();
    setBusy(false);
    setStatus("已取消读取。");
  }
  function invalid(el: HTMLInputElement | null, message: string) {
    if (el && advanced.current?.contains(el)) advanced.current.open = true;
    el?.focus();
    setError(message);
  }
  async function run(opts?: {
    checkOnly?: boolean;
    checkLocalAuto?: boolean;
    overridePage?: number;
    overrideUser?: string;
    forcePublicVerify?: boolean;
  }) {
    const checkOnly = Boolean(opts?.checkOnly);
    const checkLocalAuto = Boolean(opts?.checkLocalAuto);
    if (busy || loading) return;
    clear();
    const effectiveUser = (opts?.overrideUser ?? user).trim();
    if (!checkOnly && !checkLocalAuto && stat) {
      if (syncKind === "coop") {
        if (!tryScreenName(effectiveUser)) {
          return invalid(
            identity.current,
            "请输入 stat.ink 用户名或个人主页地址。",
          );
        }
        if (coopPages !== "auto" && !start.current?.checkValidity())
          return invalid(start.current, "起始页需填 1 至 99995 之间的整数。");
      } else {
        try {
          screenName(effectiveUser);
        } catch {
          return invalid(
            identity.current,
            "请输入 stat.ink 用户名或个人主页地址。",
          );
        }
        if (
          !opts?.forcePublicVerify &&
          opts?.overridePage === undefined &&
          pages !== "auto" &&
          pages !== "incremental" &&
          !start.current?.checkValidity()
        )
          return invalid(start.current, "起始页需填 1 至 99995 之间的整数。");
      }
    } else if (
      !stat &&
      (!/^[1-9]\d*$/.test(effectiveUser) ||
        !Number.isSafeInteger(Number(effectiveUser)))
    ) {
      return invalid(
        identity.current,
        player ? "请输入数字选手编号。" : "请输入单场比赛的数字编号。",
      );
    }
    const key = token.current?.value.trim() || "";
    if (!stat && !key)
      return invalid(token.current, "请填写 Sendou 读取令牌。");
    if (key && !/^[!-~]{1,2048}$/.test(key))
      return invalid(
        token.current,
        "请只粘贴密钥本身，去掉空格与 Bearer 前缀。",
      );
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    const get = (path: string, auth = true) =>
      localRead(
        site,
        path,
        auth ? (local || checkLocalAuto ? { local: true } : key) : "",
        signal,
      );
    setVerified(undefined);
    try {
      if (checkOnly || checkLocalAuto) {
        setStatus("正在检查本机密钥…");
        if (syncKind === "coop" && !checkLocalAuto) {
          const ids = await recentCoopUploads(get);
          if (signal.aborted) return;
          setVerified(coopUploadCoverage(ids, coops));
        } else {
          const ids = await recentUploads(get);
          if (signal.aborted) return;
          setVerified(uploadCoverage(ids, battles));
        }
        setStatus("");
      } else if (stat && opts?.forcePublicVerify) {
        const result = await readStatInk(
          effectiveUser,
          1,
          1,
          false,
          get,
          (s) => {
            if (!signal.aborted) setStatus(s);
          },
        );
        if (signal.aborted) return;
        preview(result.name, result.parsed, result.status);
        setStatus("");
      } else if (stat && syncKind === "coop") {
        const startPage = coopPages === "auto" ? 1 : Number(page);
        const result = await readStatInkCoop(
          effectiveUser,
          startPage,
          coopPages,
          local || !!key,
          coops,
          get,
          (s) => {
            if (!signal.aborted) setStatus(s);
          },
          {
            incremental: coopPages === "auto",
            maxPages: 10,
          },
        );
        if (signal.aborted) return;
        previewCoop(result.name, result.parsed, result.status);
        setStatus("");
      } else if (stat && pages === "incremental") {
        const result = await readStatInkIncremental(
          effectiveUser,
          battles,
          get,
          (s) => {
            if (!signal.aborted) setStatus(s);
          },
          {
            matchedOnly: local || !!key,
            signal,
            maxPages: 10,
          },
        );
        if (signal.aborted) return;
        if (
          result.stoppedReason === "up-to-date" ||
          (!result.parsed.rows.length && !result.parsed.errors.length)
        ) {
          setUpToDate({
            message:
              result.stoppedReason === "up-to-date"
                ? "近期上传已全部在当前档案中"
                : result.status,
            canVerifyPublic: true,
          });
          setStatus("");
        } else {
          preview(result.name, result.parsed, result.status);
          setStatus("");
        }
      } else if (stat && pages === "backfill") {
        const startPage = opts?.overridePage ?? Number(page);
        const uname = screenName(effectiveUser);
        const result = await readStatInkBackfill(
          effectiveUser,
          startPage,
          backfillBatch,
          get,
          (s) => {
            if (!signal.aborted) setStatus(s);
          },
          { signal },
        );
        if (signal.aborted) return;
        const meta: BackfillMeta = {
          username: uname,
          nextPage: result.nextPage,
          pagesRead: result.pagesRead,
          totalSeen: result.totalSeen,
          reachedEnd: result.reachedEnd,
          ...(result.failedPage !== undefined
            ? { failedPage: result.failedPage }
            : {}),
          ...(result.partialError ? { partialError: result.partialError } : {}),
        };
        if (result.failedPage !== undefined && result.partialError) {
          const saved = mergeCursor(loadBackfill(profileId), meta);
          saveBackfill(profileId, saved);
          setCursor(saved);
          onBackfillResult?.(meta);
          setPartialBackfill({ result, meta });
          setStatus("");
        } else if (
          !result.parsed.rows.length &&
          !result.parsed.errors.length
        ) {
          const saved = mergeCursor(loadBackfill(profileId), meta);
          saveBackfill(profileId, saved);
          setCursor(saved);
          onBackfillResult?.(meta);
          setUpToDate({
            message: result.status || "已到末页，没有更多可补录的对局。",
            canVerifyPublic: false,
          });
          setStatus("");
        } else {
          onBackfillResult?.(meta);
          preview(result.name, result.parsed, result.status);
          setStatus("");
        }
      } else if (stat) {
        const result = await readStatInk(
          effectiveUser,
          Number(page),
          pages as number | "auto",
          local || !!key,
          get,
          (s) => {
            if (!signal.aborted) setStatus(s);
          },
        );
        if (signal.aborted) return;
        preview(result.name, result.parsed, result.status);
        setStatus("");
      } else {
        setStatus("正在查询比赛资料…");
        const data = await readSendou(query, effectiveUser, get, stageName);
        if (signal.aborted) return;
        setSummary(data);
        setStatus("");
      }
    } catch (e) {
      if (signal.aborted) return;
      setStatus("");
      if (hasKey && advanced.current) advanced.current.open = true;
      setError(
        e instanceof Error &&
          !(e instanceof TypeError || e instanceof SyntaxError)
          ? e.message
          : "未能读取，请检查本机服务与网络。",
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  const player = query === "user" || query === "active";
  const isBackfill = stat && syncKind === "vs" && pages === "backfill";
  const isIncremental = stat && syncKind === "vs" && pages === "incremental";
  const matchingCursor =
    cursor &&
    (!user.trim() ||
      tryScreenName(user).toLowerCase() === cursor.username.toLowerCase())
      ? cursor
      : null;
  const resumePage = matchingCursor
    ? Math.max(1, matchingCursor.nextPage - 1)
    : 1;
  const lastCompletedPage = matchingCursor
    ? matchingCursor.reachedEnd
      ? matchingCursor.nextPage
      : Math.max(1, matchingCursor.nextPage - 1)
    : 1;

  const secret = (
    <div className="dt-secret">
      <label htmlFor="community-key">
        {stat ? "stat.ink API 密钥（选填）" : "Sendou 读取令牌"}
      </label>
      {!stat && (
        <a href="https://sendou.ink/api" target="_blank" rel="noreferrer">
          获取令牌 <ExternalLink size={13} />
        </a>
      )}
      <div>
        <KeyRound size={16} />
        <input
          id="community-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          ref={token}
          onChange={(e) => setHasKey(!!e.target.value.trim())}
          placeholder={
            stat ? "留空读取公开战绩" : "粘贴 sendou.ink/api 签发的读取令牌"
          }
        />
        {hasKey && (
          <button
            type="button"
            aria-label="清空密钥"
            onClick={() => {
              token.current!.value = "";
              setHasKey(false);
              clear();
              token.current!.focus();
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="dt-sync">
      <fieldset
        disabled={busy || loading}
        className="dt-fields"
        onChange={clear}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            e.target instanceof HTMLInputElement &&
            !e.nativeEvent.isComposing &&
            !e.repeat
          ) {
            e.preventDefault();
            void run();
          }
        }}
      >
        {stat ? (
          <>
            <div className="dt-wide dt-local">
              <div className="dt-chips" role="group" aria-label="同步类型">
                {(
                  [
                    ["vs", "对战"],
                    ["coop", "打工"],
                  ] as const
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={syncKind === kind}
                    onClick={() => {
                      if (syncKind === kind) return;
                      clear();
                      setVerified(undefined);
                      setSyncKind(kind);
                      setPage("1");
                      if (kind === "vs") setPages(local ? "auto" : 1);
                      else setCoopPages("auto");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {configured && (
                <div className="dt-local-right">
                  <div className="dt-chips" role="group" aria-label="读取方式">
                    {[true, false].map((useLocal) => (
                      <button
                        key={String(useLocal)}
                        type="button"
                        aria-pressed={useLocal === local}
                        onClick={() => {
                          if (useLocal === local) return;
                          clear();
                          setVerified(undefined);
                          setHasKey(false);
                          setLocal(useLocal);
                          setPage("1");
                          if (syncKind === "vs")
                            setPages(useLocal ? "auto" : 1);
                          else setCoopPages("auto");
                        }}
                      >
                        {useLocal ? "本机密钥" : "公开列表 / 其他密钥"}
                      </button>
                    ))}
                  </div>
                  {local && (
                    <button
                      type="button"
                      className="dt-verify"
                      onClick={() => void run({ checkOnly: true })}
                    >
                      <KeyRound size={14} /> 检查密钥
                    </button>
                  )}
                </div>
              )}
            </div>
            <label>
              stat.ink 用户名
              <input
                ref={identity}
                autoComplete="off"
                placeholder="@用户名或主页地址"
                value={user}
                onChange={(e) => setUser(e.target.value)}
              />
            </label>
            {syncKind === "vs" ? (
              <label>
                读取范围
                <select
                  value={pages}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "auto" || val === "incremental") {
                      setPages(val);
                      setPage("1");
                    } else if (val === "backfill") {
                      setPages("backfill");
                      if (matchingCursor && !matchingCursor.reachedEnd) {
                        setPage(String(resumePage));
                      }
                    } else {
                      setPages(Number(val));
                    }
                  }}
                >
                  {local && <option value="auto">自动匹配近期上传</option>}
                  <option value="incremental">
                    增量同步（仅拉新局，自动早停）
                  </option>
                  <option value="backfill">
                    完整历史补录（公开列表·断点续传）
                  </option>
                  {[1, 3, 5].map((n) => (
                    <option key={n} value={n}>
                      {page === "1"
                        ? "最近 " + n * 100 + " 局"
                        : "从第 " + page + " 页起，最多 " + n * 100 + " 局"}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label>
                读取范围
                <select
                  value={coopPages}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "auto") {
                      setCoopPages("auto");
                      setPage("1");
                    } else {
                      setCoopPages(Number(val));
                    }
                  }}
                >
                  <option value="auto">增量同步（遇已知记录自动早停）</option>
                  {[1, 3, 5].map((n) => (
                    <option key={n} value={n}>
                      {page === "1"
                        ? "读取前 " + n + " 页打工记录"
                        : "从第 " + page + " 页起读 " + n + " 页"}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {isBackfill && (
              <>
                <label>
                  起始页
                  <input
                    type="number"
                    min={1}
                    max={99995}
                    required
                    ref={start}
                    value={page}
                    onChange={(e) => setPage(e.target.value)}
                  />
                </label>
                <label>
                  单批页数
                  <select
                    value={backfillBatch}
                    onChange={(e) =>
                      setBackfillBatch(Number(e.target.value) as 5 | 10)
                    }
                  >
                    <option value={5}>每次 5 页（最多 500 局）</option>
                    <option value={10}>每次 10 页（最多 1000 局）</option>
                  </select>
                </label>
                {matchingCursor && (
                  <div className="dt-wide dt-backfill-card" role="status">
                    <div className="dt-backfill-info">
                      <strong>
                        {matchingCursor.reachedEnd
                          ? "上次补录已到末页 · 累计 " +
                            matchingCursor.totalRead +
                            " 条"
                          : "上次已补录至第 " +
                            lastCompletedPage +
                            " 页 · 累计 " +
                            matchingCursor.totalRead +
                            " 条"}
                      </strong>
                      {matchingCursor.lastError && (
                        <small>上次异常：{matchingCursor.lastError}</small>
                      )}
                    </div>
                    <div className="dt-backfill-actions">
                      {!matchingCursor.reachedEnd && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            const nextUser =
                              user.trim() || matchingCursor.username;
                            if (!user.trim()) setUser(matchingCursor.username);
                            setPage(String(resumePage));
                            void run({
                              overridePage: resumePage,
                              overrideUser: nextUser,
                            });
                          }}
                        >
                          从第 {resumePage} 页继续（自动回叠 1 页）
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          clearBackfill(profileId);
                          setCursor(null);
                          setPage("1");
                        }}
                      >
                        <RotateCcw size={14} /> 重置进度
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            {verified && (
              <div className="dt-wide dt-verified" role="status">
                <ShieldCheck size={16} />
                <strong>密钥有效 · 近期上传 {verified.total} 个编号</strong>
                <span>
                  本档案已匹配 {verified.known} 个，未匹配 {verified.unmatched}{" "}
                  个
                </span>
              </div>
            )}
            <p className="dt-wide muted">
              {previous && user === account
                ? "上次导入于 " +
                  day(previous.time) +
                  " " +
                  clock(previous.time) +
                  "。"
                : ""}
              {verified && !user.trim()
                ? "填写用户名或主页地址后，可读取逐局战绩。未匹配编号仍需核对。"
                : syncKind === "coop"
                  ? coopPages === "auto"
                    ? "从最新打工班次逐页读取，连续命中已入库班次后自动早停。"
                    : "按指定页范围读取 stat.ink 打工记录，预览后再决定是否导入。"
                  : isBackfill
                    ? "直接读取公开列表（不受 500 条上传编号限制），支持断点续传与单页自动重试。"
                    : isIncremental
                      ? "按本地已知对局水位逐页拉取，追平本地记录后自动早停。"
                      : pages === "auto"
                        ? "从最新战绩逐页核对，匹配齐就停止，最多读取 5 页。"
                        : local
                          ? "本机密钥只匹配最近 500 个上传编号。补录更早的战绩可切换到完整历史补录或公开列表。"
                          : "只读取已上传的战绩，预览后再决定是否导入。"}
            </p>
            {local &&
              ((syncKind === "vs" &&
                pages !== "auto" &&
                pages !== "incremental" &&
                pages !== "backfill") ||
                (syncKind === "coop" && coopPages !== "auto")) && (
                <label>
                  起始页
                  <input
                    type="number"
                    min={1}
                    max={99995}
                    required
                    ref={start}
                    value={page}
                    onChange={(e) => setPage(e.target.value)}
                  />
                </label>
              )}
            {!local && !isBackfill && (
              <details className="dt-wide" ref={advanced}>
                <summary>
                  <ChevronDown size={16} /> 起始页与 API 密钥
                  <span>
                    {page !== "1" && page ? "第 " + page + " 页" : ""}
                    {hasKey ? " 已按密钥筛选" : ""}
                  </span>
                </summary>
                <div className="dt-advanced">
                  <label>
                    起始页
                    <input
                      type="number"
                      min={1}
                      max={99995}
                      required
                      ref={start}
                      value={page}
                      onChange={(e) => setPage(e.target.value)}
                    />
                  </label>
                  {secret}
                </div>
                <p className="muted">
                  每页最多 100 局。填写密钥后只保留与最近 500
                  个上传编号匹配的记录，补录旧局请留空。
                </p>
              </details>
            )}
          </>
        ) : (
          <>
            <label>
              查询类型
              <select
                value={query}
                onChange={(e) => {
                  const next = e.target.value as SendouQuery;
                  if (!player || (next !== "user" && next !== "active"))
                    setUser("");
                  setQuery(next);
                }}
              >
                <option value="user">选手资料</option>
                <option value="active">进行中的比赛</option>
                <option value="sendouq">SendouQ 单场</option>
                <option value="tournament">赛事单场</option>
              </select>
            </label>
            <label>
              {player ? "站内选手 ID" : "单场比赛 ID"}
              <input
                ref={identity}
                inputMode="numeric"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder={player ? "数字选手编号" : "数字比赛编号"}
              />
            </label>
            <div className="dt-wide">{secret}</div>
            <p className="dt-wide muted">
              查询结果仅在此处显示，不计入个人战绩。使用前请与站方确认用途。
            </p>
          </>
        )}
      </fieldset>
      <div ref={feedback}>
        {error && (
          <p className="dt-warning" role="alert">
            {error}
          </p>
        )}
        {upToDate && (
          <div className="dt-uptodate" role="status">
            <CheckCircle2 size={16} />
            <span>{upToDate.message}</span>
            {upToDate.canVerifyPublic && (
              <button
                type="button"
                className="btn"
                onClick={() => void run({ forcePublicVerify: true })}
              >
                仍拉取公开列表核对
              </button>
            )}
          </div>
        )}
        {partialBackfill && (
          <div className="dt-partial" role="alert">
            <div>
              <strong>
                第 {partialBackfill.result.failedPage} 页读取失败，已保留前{" "}
                {partialBackfill.result.pagesRead} 页（
                {partialBackfill.result.totalSeen} 条）
              </strong>
              <p>{partialBackfill.result.partialError}</p>
            </div>
            <div className="dt-partial-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const retryPage = partialBackfill.result.failedPage!;
                  setPage(String(retryPage));
                  void run({ overridePage: retryPage });
                }}
              >
                重试第 {partialBackfill.result.failedPage} 页
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  const { result, meta } = partialBackfill;
                  onBackfillResult?.(meta);
                  preview(result.name, result.parsed, result.status);
                }}
              >
                先预览已读记录
              </button>
            </div>
          </div>
        )}
        {summary && (
          <div className="dt-result" role="status">
            <strong>{summary.title}</strong>
            {summary.lines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        )}
        <div className="dt-between dt-run">
          <div className="muted" role="status">
            {busy ? (
              <LoaderCircle className="dt-spin" size={16} />
            ) : (
              <ShieldCheck size={16} />
            )}
            {status ||
              (loading
                ? "正在检查本机配置…"
                : isBackfill
                  ? "公开列表补录无需密钥，进度仅存本机"
                  : local
                    ? "密钥由本机服务读取，预览后再导入"
                    : stat && !hasKey
                      ? "公开战绩无需密钥"
                      : "密钥仅发往 " + site + "，切换来源或关闭时清空")}
          </div>
          <button
            type="button"
            className={busy ? "btn" : "btn primary"}
            disabled={loading}
            onClick={busy ? cancel : () => void run()}
          >
            {busy ? (
              <X size={16} />
            ) : stat ? (
              <RefreshCw size={16} />
            ) : (
              <Search size={16} />
            )}
            {busy ? "取消读取" : stat ? "同步预览" : "查询"}
          </button>
        </div>
        {stat && configured && autoSyncPrefs && onAutoSyncPrefsChange && (
          <div className="dt-autosync">
            <label className="dt-autosync-toggle">
              <input
                type="checkbox"
                checked={autoSyncPrefs.enabled}
                onChange={(e) =>
                  onAutoSyncPrefsChange({
                    ...autoSyncPrefs,
                    enabled: e.target.checked,
                  })
                }
              />
              自动检查新局
            </label>
            <select
              aria-label="自动检查频率"
              value={autoSyncPrefs.intervalMin}
              disabled={!autoSyncPrefs.enabled}
              onChange={(e) =>
                onAutoSyncPrefsChange({
                  ...autoSyncPrefs,
                  intervalMin: Number(e.target.value) as AutoSyncInterval,
                })
              }
            >
              <option value={5}>5 分钟</option>
              <option value={10}>10 分钟</option>
              <option value={30}>30 分钟</option>
            </select>
            {onCheckAutoSync && (
              <button
                type="button"
                className="dt-autosync-now"
                disabled={busy || loading}
                onClick={() => {
                  onCheckAutoSync();
                  void run({ checkLocalAuto: true });
                }}
              >
                立即检查
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

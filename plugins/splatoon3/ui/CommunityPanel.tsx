import { msg, uiLabel } from "../i18n";
import {
  isCommunityToken,
  webSyncAvailable,
  type CredentialSite,
} from "../network";
import { WebCredential } from "./WebCredential";
import { auditHistory, readStatDetail } from "../import/statReview";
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
import type { Parsed } from "../import/importer";
import {
  type Batch,
  type Battle,
  type CoopShift,
  day,
  clock,
} from "../../../sdk/compat";
import {
  clearBackfill,
  loadBackfill,
  readCommunity,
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
} from "../import/communitySync";
import {
  coopUploadCoverage,
  readCoopBackfill,
  readStatInkCoop,
  type ParsedCoop,
} from "../import/coopImport";
import type { AutoSyncInterval, AutoSyncPrefs } from "../import/autoSync";
import {
  readSendou,
  type SendouQuery,
  type SendouSummary,
} from "../import/sendou";
import { stageName } from "./stageArt";

export type Site = CredentialSite;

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
type CoopRange = number | "auto" | "backfill";

function tryScreenName(input: string): string {
  const match = input
    .trim()
    .match(
      /^(?:https:\/\/stat\.ink\/@|@?)(\w{1,64})(?:\/(?:salmon3(?:\.json)?|spl3(?:\/index\.json)?))?\/?$/i,
    );
  return match ? match[1] : "";
}

export function mergeCursor(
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
  initialKind,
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
  initialKind?: "vs" | "coop";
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
  const web = webSyncAvailable();
  const previous = batches.find((b) =>
    /^stat\.ink (?:打工 )?@\w+ · 第 /.test(b.name),
  );
  const account = previous?.name.split("@")[1]?.split(" ")[0] ?? "";
  const [syncKind, setSyncKind] = useState<"vs" | "coop">(initialKind ?? "vs");
  const progressId = syncKind === "coop" ? "coop:" + profileId : profileId;
  const [user, setUser] = useState(stat ? account : "");
  const [reviewMode, setReviewMode] = useState<"single" | "audit" | "">("");
  const [detailInput, setDetailInput] = useState("");
  const [page, setPage] = useState("1");
  const [pages, setPages] = useState<VsRange>(1);
  const [coopPages, setCoopPages] = useState<CoopRange>("auto");
  const [backfillBatch, setBackfillBatch] = useState<5 | 10>(5);
  const [cursor, setCursor] = useState<BackfillCursor | null>(() =>
    stat ? loadBackfill(progressId) : null,
  );
  const [loading, setLoading] = useState(stat && !web);
  const [configured, setConfigured] = useState(false);
  const [local, setLocal] = useState(false);
  const [verified, setVerified] = useState<ReturnType<typeof uploadCoverage>>();
  const [upToDate, setUpToDate] = useState<{
    message: string;
    canVerifyPublic: boolean;
  }>();
  const [partialBackfill, setPartialBackfill] = useState<{
    result: BackfillResult | BackfillResult<ParsedCoop>;
    meta: BackfillMeta;
  }>();
  useEffect(() => {
    if (!stat) return;
    setCursor(loadBackfill(progressId));
  }, [stat, progressId]);
  useEffect(() => {
    if (!stat || web) return;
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
          setError(msg("无法检查本机配置，当前未使用本机密钥。"));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [stat, account, web]);
  const [query, setQuery] = useState<SendouQuery>("user");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<SendouSummary>();
  const [hasKey, setHasKey] = useState(false);
  const [relay, setRelay] = useState(false);
  const [editingCredential, setEditingCredential] = useState(false);
  const unlocked = useRef("");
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
    setStatus(msg("已取消读取。"));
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
    if (busy || loading || editingCredential) return;
    clear();
    const effectiveUser = (opts?.overrideUser ?? user).trim();
    if (stat && !checkOnly && !checkLocalAuto && reviewMode) {
      if (
        (effectiveUser || reviewMode === "audit") &&
        !tryScreenName(effectiveUser)
      )
        return invalid(
          identity.current,
          msg("请输入 stat.ink 用户名或个人主页地址。"),
        );
    } else if (!checkOnly && !checkLocalAuto && stat) {
      if (syncKind === "coop") {
        if (!tryScreenName(effectiveUser)) {
          return invalid(
            identity.current,
            msg("请输入 stat.ink 用户名或个人主页地址。"),
          );
        }
        if (coopPages !== "auto" && !start.current?.checkValidity())
          return invalid(
            start.current,
            msg("起始页需填 1 至 99995 之间的整数。"),
          );
      } else {
        try {
          screenName(effectiveUser);
        } catch {
          return invalid(
            identity.current,
            msg("请输入 stat.ink 用户名或个人主页地址。"),
          );
        }
        if (
          !opts?.forcePublicVerify &&
          opts?.overridePage === undefined &&
          pages !== "auto" &&
          pages !== "incremental" &&
          !start.current?.checkValidity()
        )
          return invalid(
            start.current,
            msg("起始页需填 1 至 99995 之间的整数。"),
          );
      }
    } else if (
      !stat &&
      (!/^[1-9]\d*$/.test(effectiveUser) ||
        !Number.isSafeInteger(Number(effectiveUser)))
    ) {
      return invalid(
        identity.current,
        player
          ? msg("请输入数字选手编号。")
          : msg("请输入单场比赛的数字编号。"),
      );
    }
    const useRelay =
      web &&
      stat &&
      relay &&
      !isBackfill &&
      !reviewMode &&
      !opts?.forcePublicVerify;
    const key =
      web && stat && !useRelay
        ? ""
        : unlocked.current || token.current?.value.trim() || "";
    if (useRelay && !key)
      return invalid(
        token.current,
        msg("请填写或解锁密钥，或切换到公开列表。"),
      );
    if (!stat && !key)
      return invalid(token.current, msg("请填写或解锁 Sendou 读取令牌。"));
    if (key && !isCommunityToken(key))
      return invalid(
        token.current,
        msg("请只粘贴密钥本身，去掉空格与 Bearer 前缀。"),
      );
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    const get = (path: string, auth = true) =>
      readCommunity(
        site,
        path,
        auth ? (local || checkLocalAuto ? { local: true } : key) : "",
        signal,
      );
    setVerified(undefined);
    try {
      if (checkOnly || checkLocalAuto) {
        setStatus(
          web ? msg("正在核对近期上传编号…") : msg("正在检查本机密钥…"),
        );
        if (syncKind === "coop") {
          const ids = await recentCoopUploads(get);
          if (signal.aborted) return;
          setVerified(coopUploadCoverage(ids, coops));
        } else {
          const ids = await recentUploads(get);
          if (signal.aborted) return;
          setVerified(uploadCoverage(ids, battles));
        }
        setStatus("");
      } else if (stat && reviewMode === "single") {
        setStatus(msg("正在读取公开结算…"));
        const result = await readStatDetail(
          detailInput,
          syncKind,
          tryScreenName(effectiveUser),
          get,
        );
        if (signal.aborted) return;
        if (result.kind === "vs")
          preview(result.name, result.parsed, msg("公开对战详情"));
        else previewCoop(result.name, result.parsed, msg("公开打工详情"));
        setStatus("");
      } else if (stat && reviewMode === "audit") {
        const result = await auditHistory(
          tryScreenName(effectiveUser),
          syncKind,
          { battles, coops },
          get,
          (s) => {
            if (!signal.aborted) setStatus(s);
          },
          signal,
        );
        if (signal.aborted) return;
        if (!result.totalSeen)
          setUpToDate({
            message: msg("未找到公开历史记录。"),
            canVerifyPublic: false,
          });
        else if (result.kind === "vs")
          preview(result.name, result.parsed, result.status);
        else previewCoop(result.name, result.parsed, result.status);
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
      } else if (stat && syncKind === "coop" && coopPages !== "backfill") {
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
            signal,
            maxPages: 10,
          },
        );
        if (signal.aborted) return;
        previewCoop(result.name, result.parsed, result.status);
        setStatus("");
      } else if (stat && syncKind === "vs" && pages === "incremental") {
        const result = await readStatInkIncremental(
          effectiveUser,
          battles,
          get,
          (s) => {
            if (!signal.aborted) setStatus(s);
          },
          {
            enrichKnown: true,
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
                ? msg("近期上传已全部在当前档案中")
                : result.status,
            canVerifyPublic: true,
          });
          setStatus("");
        } else {
          preview(result.name, result.parsed, result.status);
          setStatus("");
        }
      } else if (isBackfill) {
        const startPage = opts?.overridePage ?? Number(page);
        const uname = tryScreenName(effectiveUser);
        const read =
          syncKind === "coop" ? readCoopBackfill : readStatInkBackfill;
        const result = await read(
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
          setPartialBackfill({ result, meta });
          setStatus("");
        } else if (!result.parsed.rows.length && !result.parsed.errors.length) {
          const saved = mergeCursor(loadBackfill(progressId), meta);
          saveBackfill(progressId, saved);
          setCursor(saved);
          onBackfillResult?.(meta);
          setUpToDate({
            message: result.status || msg("已到末页，没有更多可补录的对局。"),
            canVerifyPublic: false,
          });
          setStatus("");
        } else {
          previewHistory(result, meta);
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
        setStatus(msg("正在查询比赛资料…"));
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
          : web
            ? msg("未能读取，请检查网络或稍后重试。")
            : msg("未能读取，请检查本机服务与网络。"),
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  const player = query === "user" || query === "active";
  const isBackfill =
    stat &&
    !reviewMode &&
    (syncKind === "vs" ? pages : coopPages) === "backfill";
  useEffect(() => {
    if (web && stat && (reviewMode || isBackfill)) {
      setRelay(false);
      setHasKey(false);
      setVerified(undefined);
    }
  }, [web, stat, reviewMode, isBackfill]);
  function previewHistory(
    result: BackfillResult | BackfillResult<ParsedCoop>,
    meta: BackfillMeta,
  ) {
    if (syncKind === "coop")
      previewCoop(result.name, result.parsed as ParsedCoop, result.status);
    else preview(result.name, result.parsed as Parsed, result.status);
    onBackfillResult?.(meta);
  }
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
  const hintParts: string[] = [];
  if (previous && user === account)
    hintParts.push(
      msg("上次导入 {0} {1}", day(previous.time), clock(previous.time)),
    );
  if (verified && !user.trim())
    hintParts.push(msg("填写用户名后即可读取逐局战绩"));
  else if (local && syncKind === "vs" && typeof pages === "number")
    hintParts.push(
      msg("本机密钥仅匹配近期 500 条，补录旧局请切换完整历史补录"),
    );
  const hintText = hintParts.join(" · ");

  const secret = (
    <div className="dt-secret">
      <label htmlFor="community-key">
        {stat
          ? web
            ? msg("stat.ink API 密钥")
            : msg("stat.ink API 密钥（选填）")
          : msg("Sendou 读取令牌")}
      </label>
      {!stat && (
        <a
          href={["https:", "", "sendou.ink", "api"].join("/")}
          target="_blank"
          rel="noreferrer"
        >
          {msg("获取令牌")} <ExternalLink size={13} />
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
          onChange={(e) => {
            setHasKey(!!e.target.value.trim());
            setVerified(undefined);
          }}
          placeholder={
            stat
              ? web
                ? msg("粘贴 stat.ink 密钥")
                : msg("留空读取公开战绩")
              : msg("粘贴 Sendou 读取令牌")
          }
        />
        {hasKey && (
          <button
            type="button"
            aria-label={msg("清空密钥")}
            onClick={() => {
              token.current!.value = "";
              setHasKey(false);
              setVerified(undefined);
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

  const credential = web ? (
    <WebCredential
      site={site}
      profileId={profileId}
      input={token}
      unlocked={unlocked}
      busy={setEditingCredential}
      change={(active) => {
        setHasKey(active);
        setVerified(undefined);
        clear();
      }}
    >
      {secret}
    </WebCredential>
  ) : (
    secret
  );

  return (
    <div className="dt-sync">
      <fieldset
        disabled={busy || loading || editingCredential}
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
              <div
                className="dt-mode-tabs"
                role="group"
                aria-label={msg("同步类型")}
              >
                {(
                  [
                    ["vs", msg("对战")],
                    ["coop", msg("打工")],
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
                      setReviewMode("");
                      setDetailInput("");
                      setSyncKind(kind);
                      setPage("1");
                      if (kind === "vs") setPages(local || relay ? "auto" : 1);
                      else setCoopPages("auto");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {configured && !reviewMode && (
                <div className="dt-local-right">
                  <div
                    className="dt-chips"
                    role="group"
                    aria-label={msg("读取方式")}
                  >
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
                        {useLocal
                          ? msg("本机密钥")
                          : msg("公开列表 / 其他密钥")}
                      </button>
                    ))}
                  </div>
                  {local && (
                    <button
                      type="button"
                      className="dt-verify"
                      onClick={() => void run({ checkOnly: true })}
                    >
                      <KeyRound size={14} /> {msg("检查密钥")}
                    </button>
                  )}
                </div>
              )}
            </div>
            <label>
              {msg("stat.ink 用户名")}
              <input
                ref={identity}
                autoComplete="off"
                placeholder={msg("@用户名或主页地址")}
                value={user}
                onChange={(e) => setUser(e.target.value)}
              />
            </label>
            {syncKind === "vs" ? (
              <label>
                {msg("读取范围")}
                <select
                  value={reviewMode || pages}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "single" || val === "audit") {
                      setReviewMode(val);
                      setHasKey(false);
                      setVerified(undefined);
                      return;
                    }
                    setReviewMode("");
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
                  {(local || relay) && (
                    <option value="auto">{msg("自动匹配近期上传")}</option>
                  )}
                  <option value="incremental">
                    {msg("增量同步（拉新并补全）")}
                  </option>
                  <option value="backfill">
                    {msg("完整历史补录（公开列表·断点续传）")}
                  </option>
                  <option value="single">
                    {msg("单局补录（链接或编号）")}
                  </option>
                  <option value="audit">{msg("核对公开历史")}</option>
                  {[1, 3, 5].map((n) => (
                    <option key={n} value={n}>
                      {page === "1"
                        ? msg("最近 {0} 局", n * 100)
                        : msg("从第 {0} 页起，最多 {1} 局", page, n * 100)}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label>
                {msg("读取范围")}
                <select
                  value={reviewMode || coopPages}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "single" || val === "audit") {
                      setReviewMode(val);
                      setHasKey(false);
                      setVerified(undefined);
                      return;
                    }
                    setReviewMode("");
                    if (val === "auto") {
                      setCoopPages("auto");
                      setPage("1");
                    } else {
                      if (val === "backfill") {
                        setCoopPages("backfill");
                        setPage(
                          String(
                            matchingCursor && !matchingCursor.reachedEnd
                              ? resumePage
                              : 1,
                          ),
                        );
                      } else setCoopPages(Number(val));
                    }
                  }}
                >
                  <option value="auto">{msg("增量同步（按页核对）")}</option>
                  <option value="backfill">
                    {msg("完整历史补录（公开列表）")}
                  </option>
                  <option value="single">
                    {msg("单局补录（链接或编号）")}
                  </option>
                  <option value="audit">{msg("核对公开历史")}</option>
                  {[1, 3, 5].map((n) => (
                    <option key={n} value={n}>
                      {page === "1"
                        ? msg("读取前 {0} 页打工记录", n)
                        : msg("从第 {0} 页起读 {1} 页", page, n)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {reviewMode === "single" && (
              <label className="dt-wide">
                {msg("单局链接或服务端 UUID")}
                <input
                  value={detailInput}
                  autoComplete="off"
                  onChange={(e) => setDetailInput(e.target.value)}
                  placeholder={msg("粘贴分享链接，或填写记录 id 和上方用户名")}
                />
              </label>
            )}
            {reviewMode === "audit" && (
              <p className="dt-wide muted">
                {msg(
                  "从第一页核对公开历史，最多 100 页。可预览缺失与补全项，不删除本地记录，不改补录断点。",
                )}
              </p>
            )}
            {isBackfill && (
              <>
                <label>
                  {msg("起始页")}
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
                  {msg("单批页数")}
                  <select
                    value={backfillBatch}
                    onChange={(e) =>
                      setBackfillBatch(Number(e.target.value) as 5 | 10)
                    }
                  >
                    <option value={5}>{msg("每次 5 页（最多 500 局）")}</option>
                    <option value={10}>
                      {msg("每次 10 页（最多 1000 局）")}
                    </option>
                  </select>
                </label>
                {matchingCursor && (
                  <div className="dt-wide dt-backfill-card" role="status">
                    <div className="dt-backfill-info">
                      <strong>
                        {matchingCursor.reachedEnd
                          ? msg(
                              "上次补录已到末页 · 累计 {0} 条",
                              matchingCursor.totalRead,
                            )
                          : msg(
                              "上次已补录至第 {0} 页 · 累计 {1} 条",
                              lastCompletedPage,
                              matchingCursor.totalRead,
                            )}
                      </strong>
                      {matchingCursor.lastError && (
                        <small>
                          {msg("上次异常：{0}", matchingCursor.lastError)}
                        </small>
                      )}
                    </div>
                    <div className="dt-backfill-actions">
                      {!matchingCursor.reachedEnd && (
                        <button
                          type="button"
                          className="btn"
                          title={msg("自动回叠 1 页避免遗漏")}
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
                          {msg("从第 {0} 页继续", resumePage)}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          clearBackfill(progressId);
                          setCursor(null);
                          setPage("1");
                        }}
                      >
                        <RotateCcw size={14} /> {msg("重置进度")}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            {web && !reviewMode && !isBackfill && (
              <div className="dt-wide dt-stat-access">
                <p className="muted">
                  {msg(
                    "公开列表无需密钥。核对近期上传时，密钥会经本站只读接口转给 stat.ink，接口只返回上传编号，不保存密钥。",
                  )}
                </p>
                <div className="dt-vault-row">
                  <button
                    type="button"
                    className="dt-verify"
                    aria-pressed={relay}
                    onClick={() => {
                      clear();
                      setRelay(!relay);
                      setHasKey(false);
                      setVerified(undefined);
                      setPage("1");
                      if (syncKind === "vs") setPages(relay ? 1 : "auto");
                    }}
                  >
                    <KeyRound size={14} />
                    {relay ? msg("改用公开列表") : msg("使用密钥核对")}
                  </button>
                  {relay && (
                    <button
                      type="button"
                      className="dt-verify"
                      disabled={!hasKey}
                      onClick={() => void run({ checkOnly: true })}
                    >
                      {msg("检查密钥")}
                    </button>
                  )}
                </div>
                {relay && credential}
              </div>
            )}
            {verified && (
              <div className="dt-wide dt-verified" role="status">
                <ShieldCheck size={16} />
                <strong>
                  {msg("密钥有效 · 近期上传 {0} 个编号", verified.total)}
                </strong>
                <span>
                  {msg(
                    "本档案已匹配 {0} 个，未匹配 {1}",
                    verified.known,
                    verified.unmatched,
                  )}{" "}
                  {msg("个")}
                </span>
              </div>
            )}
            {!reviewMode && hintText && (
              <p className="dt-wide muted dt-hint">{hintText}</p>
            )}
            {!reviewMode &&
              (local || web) &&
              ((syncKind === "vs" &&
                pages !== "auto" &&
                pages !== "incremental" &&
                pages !== "backfill") ||
                (syncKind === "coop" && typeof coopPages === "number")) && (
                <label>
                  {msg("起始页")}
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
            {!reviewMode && !local && !web && !isBackfill && (
              <details className="dt-wide" ref={advanced}>
                <summary>
                  <ChevronDown size={16} /> {msg("起始页与 API 密钥")}
                  <span>
                    {page !== "1" && page ? msg("第 {0} 页", page) : ""}
                    {hasKey ? " " + msg("已按密钥筛选") : ""}
                  </span>
                </summary>
                <div className="dt-advanced">
                  <label>
                    {msg("起始页")}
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
                  {msg("每页最多 100 局；留空密钥可补录全部公开旧局。")}
                </p>
              </details>
            )}
          </>
        ) : (
          <>
            <label>
              {msg("查询类型")}
              <select
                value={query}
                onChange={(e) => {
                  const next = e.target.value as SendouQuery;
                  if (!player || (next !== "user" && next !== "active"))
                    setUser("");
                  setQuery(next);
                }}
              >
                <option value="user">{msg("选手资料")}</option>
                <option value="active">{msg("进行中的比赛")}</option>
                <option value="sendouq">{msg("SendouQ 单场")}</option>
                <option value="tournament">{msg("赛事单场")}</option>
              </select>
            </label>
            <label>
              {player ? msg("站内选手 ID") : msg("单场比赛 ID")}
              <input
                ref={identity}
                inputMode="numeric"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder={player ? msg("数字选手编号") : msg("数字比赛编号")}
              />
            </label>
            <div className="dt-wide">{credential}</div>
            <p className="dt-wide muted">
              {web &&
                msg("浏览器将令牌直接发往 Sendou。请先向站方确认复盘用途。")}
              {msg("结果仅在此预览，不计入个人战绩。")}
            </p>
          </>
        )}
      </fieldset>
      <div ref={feedback}>
        {error && (
          <p className="dt-warning" role="alert">
            {uiLabel(error)}
          </p>
        )}
        {upToDate && (
          <div className="dt-uptodate" role="status">
            <CheckCircle2 size={16} />
            <span>{uiLabel(upToDate.message)}</span>
            {upToDate.canVerifyPublic && (
              <button
                type="button"
                className="btn"
                onClick={() => void run({ forcePublicVerify: true })}
              >
                {msg("仍拉取公开列表核对")}
              </button>
            )}
          </div>
        )}
        {partialBackfill && (
          <div className="dt-partial" role="alert">
            <div>
              <strong>
                {msg(
                  "第 {0} 页读取失败，已保留前",
                  partialBackfill.result.failedPage,
                )}{" "}
                {msg(
                  "{0} 页（ {1} 条）",
                  partialBackfill.result.pagesRead,
                  partialBackfill.result.totalSeen,
                )}
              </strong>
              <p>{partialBackfill.result.partialError}</p>
            </div>
            <div className="dt-partial-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const retryPage = partialBackfill.result.startPage;
                  setPage(String(retryPage));
                  void run({ overridePage: retryPage });
                }}
              >
                {msg("重新读取本批")}
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  const { result, meta } = partialBackfill;
                  previewHistory(result, meta);
                }}
              >
                {msg("先预览已读记录")}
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
            {uiLabel(status) ||
              (loading
                ? msg("正在检查本机配置…")
                : reviewMode
                  ? msg("只读公开数据，无需密钥")
                  : isBackfill
                    ? msg("公开列表补录，进度仅存本机")
                    : local
                      ? msg("本机密钥读取，预览后再导入")
                      : web && relay
                        ? msg("通过本站核对密钥，公开列表仍直连")
                        : stat && !hasKey
                          ? msg("公开战绩无需密钥")
                          : web
                            ? msg("仅查询所选的资料或比赛")
                            : msg("密钥仅发往 {0}，关闭时清空", site))}
          </div>
          <button
            type="button"
            className={busy ? "btn" : "btn primary"}
            disabled={loading || editingCredential}
            onClick={busy ? cancel : () => void run()}
          >
            {busy ? (
              <X size={16} />
            ) : stat ? (
              <RefreshCw size={16} />
            ) : (
              <Search size={16} />
            )}
            {busy ? msg("取消读取") : stat ? msg("同步预览") : msg("查询")}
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
              {msg("自动检查新局")}
            </label>
            <select
              aria-label={msg("自动检查频率")}
              value={autoSyncPrefs.intervalMin}
              disabled={!autoSyncPrefs.enabled}
              onChange={(e) =>
                onAutoSyncPrefsChange({
                  ...autoSyncPrefs,
                  intervalMin: Number(e.target.value) as AutoSyncInterval,
                })
              }
            >
              <option value={5}>{msg("5 分钟")}</option>
              <option value={10}>{msg("10 分钟")}</option>
              <option value={30}>{msg("30 分钟")}</option>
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
                {msg("立即检查")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

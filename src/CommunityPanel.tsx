import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Parsed } from "./importer";
import type { Batch, Battle } from "./model";
import {
  localRead,
  readStatInk,
  screenName,
  statConfig,
  recentUploads,
  uploadCoverage,
} from "./communitySync";
import { readSendou, type SendouQuery, type SendouSummary } from "./sendou";
import { stageName } from "./stageArt";
import { day, clock } from "./labels";

export type Site = "stat.ink" | "sendou.ink";

export function CommunityPanel({
  site,
  batches,
  battles,
  reset,
  preview,
}: {
  site: Site;
  batches: Batch[];
  battles: Battle[];
  reset: () => void;
  preview: (name: string, parsed: Parsed, status: string) => void;
}) {
  const stat = site === "stat.ink";
  const previous = batches.find((b) => /^stat\.ink @\w+ · 第 /.test(b.name));
  const account = previous?.name.split("@")[1].split(" ")[0] ?? "";
  const [user, setUser] = useState(stat ? account : "");
  const [page, setPage] = useState("1");
  const [pages, setPages] = useState<number | "auto">(1);
  const [loading, setLoading] = useState(stat);
  const [configured, setConfigured] = useState(false);
  const [local, setLocal] = useState(false);
  const [verified, setVerified] = useState<ReturnType<typeof uploadCoverage>>();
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
    if (error || summary)
      feedback.current?.scrollIntoView({ block: "nearest" });
  }, [error, summary]);
  function clear() {
    setError("");
    setStatus("");
    setSummary(undefined);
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
  async function run(checkOnly = false) {
    if (busy || loading) return;
    clear();
    if (!checkOnly && stat) {
      try {
        screenName(user);
      } catch {
        return invalid(
          identity.current,
          "请输入 stat.ink 用户名或个人主页地址。",
        );
      }
      if (pages !== "auto" && !start.current?.checkValidity())
        return invalid(start.current, "起始页需填 1 至 99995 之间的整数。");
    } else if (
      !stat &&
      (!/^[1-9]\d*$/.test(user.trim()) || !Number.isSafeInteger(Number(user)))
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
        auth ? (local ? { local: true } : key) : "",
        signal,
      );
    setVerified(undefined);
    try {
      if (checkOnly) {
        setStatus("正在检查本机密钥…");
        const ids = await recentUploads(get);
        if (signal.aborted) return;
        setVerified(uploadCoverage(ids, battles));
        setStatus("");
      } else if (stat) {
        const result = await readStatInk(
          user,
          Number(page),
          pages,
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
        const data = await readSendou(query, user, get, stageName);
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
            {configured && (
              <div className="dt-wide dt-local">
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
                        setPages(useLocal ? "auto" : 1);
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
                    onClick={() => void run(true)}
                  >
                    <KeyRound size={14} /> 检查密钥
                  </button>
                )}
              </div>
            )}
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
            <label>
              读取范围
              <select
                value={pages}
                onChange={(e) => {
                  if (e.target.value === "auto") {
                    setPages("auto");
                    setPage("1");
                  } else setPages(Number(e.target.value));
                }}
              >
                {local && <option value="auto">自动匹配近期上传</option>}
                {[1, 3, 5].map((n) => (
                  <option key={n} value={n}>
                    {page === "1"
                      ? "最近 " + n * 100 + " 局"
                      : "从第 " + page + " 页起，最多 " + n * 100 + " 局"}
                  </option>
                ))}
              </select>
            </label>
            {local && verified && (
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
                : pages === "auto"
                  ? "从最新战绩逐页核对，匹配齐就停止，最多读取 5 页。"
                  : local
                    ? "本机密钥只匹配最近 500 个上传编号。补录更早的战绩可切换到公开列表。"
                    : "只读取已上传的战绩，预览后再决定是否导入。"}
            </p>
            {local && pages !== "auto" && (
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
            {!local && (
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
                  个上传编号匹配的对局，补录旧局请留空。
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
      </div>
    </div>
  );
}

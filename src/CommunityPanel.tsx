import { useEffect, useRef, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import type { Parsed } from "./importer";
import type { Batch } from "./model";
import { localRead, readStatInk } from "./communitySync";
import { readSendou, type SendouQuery, type SendouSummary } from "./sendou";
import { stageName } from "./stageArt";
import { day, clock } from "./labels";

export type Site = "stat.ink" | "sendou.ink";

export function CommunityPanel({
  site,
  batches,
  reset,
  preview,
}: {
  site: Site;
  batches: Batch[];
  reset: () => void;
  preview: (name: string, parsed: Parsed) => void;
}) {
  const stat = site === "stat.ink";
  const previous = batches.find((b) => /^stat\.ink @\w+ · 第 /.test(b.name));
  const [user, setUser] = useState(
    stat ? (previous?.name.split("@")[1].split(" ")[0] ?? "") : "",
  );
  const [page, setPage] = useState("1");
  const [pages, setPages] = useState(1);
  const [query, setQuery] = useState<SendouQuery>("user");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<SendouSummary>();
  const token = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController>(null);
  useEffect(() => () => pending.current?.abort(), []);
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
  async function run() {
    if (busy) return;
    clear();
    const key = token.current?.value.trim() || "";
    if (!stat && !key) {
      setError("请填写 Sendou 读取令牌。");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    const get = (path: string, auth = true) =>
      localRead(site, path, auth ? key : "", signal);
    try {
      if (stat) {
        const result = await readStatInk(
          user,
          Number(page),
          pages,
          !!key,
          get,
          (s) => {
            if (!signal.aborted) setStatus(s);
          },
        );
        if (signal.aborted) return;
        preview(result.name, result.parsed);
        setStatus(result.status);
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
  return (
    <div className="dt-sync">
      <div className="dt-between">
        <strong>{stat ? "同步个人战绩" : "查询选手与比赛"}</strong>
        {stat && previous && (
          <span className="muted">
            上次导入 · {day(previous.time)} {clock(previous.time)}
          </span>
        )}
      </div>
      <p className="muted">
        {stat
          ? "读取已上传到 stat.ink 的战绩，每页最多 100 局。重复同步会保留原有笔记和修订。"
          : "读取 Sendou 站内资料，仅在此处展示。赛事结果不计入个人战绩。请按站方要求先确认用途。"}
      </p>
      <fieldset disabled={busy} className="dt-fields" onChange={clear}>
        {stat ? (
          <>
            <label>
              stat.ink 用户名
              <input
                autoComplete="off"
                placeholder="@用户名或主页地址"
                value={user}
                onChange={(e) => setUser(e.target.value)}
              />
            </label>
            <label>
              起始页
              <input
                type="number"
                min={1}
                max={99995}
                value={page}
                onChange={(e) => setPage(e.target.value)}
              />
            </label>
            <label>
              读取范围
              <select
                value={pages}
                onChange={(e) => setPages(Number(e.target.value))}
              >
                {[1, 3, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} 页 · 最多 {100 * n} 局
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <label>
              查询类型
              <select
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value as SendouQuery);
                  setUser("");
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
                inputMode="numeric"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder={player ? "数字选手编号" : "数字比赛编号"}
              />
            </label>
          </>
        )}
        <label className="dt-wide">
          {stat ? "stat.ink API 密钥（选填）" : "Sendou 读取令牌"}
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            ref={token}
            maxLength={2048}
            placeholder={
              stat ? "留空读取公开战绩" : "粘贴 sendou.ink/api 签发的读取令牌"
            }
          />
        </label>
      </fieldset>
      {stat && (
        <p className="muted">
          填写密钥后，仅预览与该密钥最近 500
          个上传编号匹配的对局。补录更早的战绩时请留空。
        </p>
      )}
      <div className="dt-between">
        <span className="muted">
          <ShieldCheck size={15} /> 仅经本机服务发往 {site}
          ，关闭或换来源即清空密钥。
        </span>
        <button
          type="button"
          className="btn primary"
          onClick={busy ? cancel : run}
        >
          <RefreshCw size={15} />
          {busy ? "取消读取" : stat ? "同步预览" : "查询"}
        </button>
      </div>
      {error && (
        <p className="dt-warning" role="alert">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      {summary && (
        <div className="dt-result" role="status">
          <strong>{summary.title}</strong>
          {summary.lines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      )}
    </div>
  );
}

import { msg, uiLabel } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, ShieldCheck, X } from "lucide-react";
import { readCommunity } from "../import/communitySync";
import {
  readSplashcat,
  type SplashCursor,
  type SplashRange,
} from "../import/splashcat";
import { splashPath, splashUser } from "../import/splashcatPath";
import type { Profile } from "../../../sdk/compat";

export type SplashProgress = { username: string; resume?: SplashCursor };
const key = (id: string) => "matchreel-splashcat:" + id;
function load(id: string): SplashCursor | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key(id)) || "null");
    if (
      !value ||
      typeof value.account !== "string" ||
      !value.account ||
      typeof value.before !== "string"
    )
      return;
    splashPath(value.username, value.before);
    return value;
  } catch {
    return;
  }
}
export function saveSplashProgress(
  id: string,
  { resume, username }: SplashProgress,
) {
  try {
    if (resume) localStorage.setItem(key(id), JSON.stringify(resume));
    else if (load(id)?.username === username) localStorage.removeItem(key(id));
    return resume
      ? msg("可从上次位置继续补录 Splashcat 对战")
      : msg("已读到 Splashcat 历史末页");
  } catch {
    return msg("本机未能保存续传进度");
  }
}
type Result = Awaited<ReturnType<typeof readSplashcat>>;
export function SplashcatPanel({
  profile,
  reset,
  preview,
}: {
  profile: Profile;
  reset: () => void;
  preview: (result: Result, progress?: SplashProgress) => void;
}) {
  const [cursor] = useState(() => load(profile.id));
  const last = profile.batches
    .find((b) => b.name.startsWith("Splashcat @"))
    ?.name.slice("Splashcat @".length);
  const [user, setUser] = useState(cursor?.username ?? last ?? "");
  const [range, setRange] = useState<SplashRange | "resume">(
    cursor ? "resume" : last ? "incremental" : "recent",
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const available = cursor && cursor.username === user.trim().replace(/^@/, "");
  function clear() {
    setStatus("");
    setError("");
    reset();
  }
  async function run() {
    if (pending.current) return;
    clear();
    const controller = new AbortController();
    pending.current = controller;
    const signal = controller.signal;
    setBusy(true);
    try {
      const username = splashUser(user);
      const mode = range === "resume" ? "history" : range;
      const result = await readSplashcat({
        username,
        range: mode,
        battles: profile.battles,
        cursor: range === "resume" ? cursor : undefined,
        signal,
        progress: setStatus,
        get: (path) => readCommunity("splashcat.ink", path, "", signal),
      });
      if (signal.aborted) return;
      if (!result.parsed.rows.length && !result.parsed.errors.length) {
        setStatus(msg("该账号暂无可读取的公开对战。"));
        return;
      }
      setStatus("");
      preview(
        result,
        mode === "history" ? { username, resume: result.resume } : undefined,
      );
    } catch (e) {
      if (!signal.aborted) {
        setStatus("");
        setError(
          e instanceof Error ? e.message : msg("读取失败，请稍后重试。"),
        );
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setStatus(msg("已取消，未写入档案。"));
  }
  return (
    <form
      className="dt-sync"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void run();
      }}
    >
      <fieldset disabled={busy} className="dt-fields" onChange={clear}>
        <label>
          {msg("Splashcat 用户名")}
          <input
            required
            placeholder={msg("@用户名")}
            maxLength={31}
            autoComplete="off"
            spellCheck={false}
            value={user}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setUser(v);
              if (
                range === "resume" &&
                v.trim().replace(/^@/, "") !== cursor?.username
              )
                setRange("history");
            }}
          />
        </label>
        <label>
          {msg("读取范围")}
          <select
            value={range}
            onChange={(e) => setRange(e.target.value as typeof range)}
          >
            <option value="recent">{msg("最近 10 场")}</option>
            <option value="incremental">{msg("增量同步")}</option>
            <option value="history">{msg("历史补录（从最新开始）")}</option>
            {available && <option value="resume">{msg("继续上次补录")}</option>}
          </select>
        </label>
        <p className="dt-wide muted dt-hint">
          {range === "recent"
            ? msg("仅预览公开对战。")
            : range === "incremental"
              ? msg("读到整页已入库记录时停止，每次最多 100 场。")
              : msg("每批最多 100 场，保存进度后可继续读取更早的对战。")}{" "}
          {msg(
            "请核对上传者。与 stat.ink 或 SplatNet 相近的对战默认跳过，可逐局确认合并。",
          )}
        </p>
      </fieldset>
      {error && (
        <p className="dt-warning" role="alert">
          {uiLabel(error)}
        </p>
      )}
      <div className="dt-between dt-run">
        <div className="muted" role="status">
          {busy ? (
            <LoaderCircle className="dt-spin" size={16} />
          ) : (
            <ShieldCheck size={16} />
          )}
          {uiLabel(status) || msg("公开对战无需密钥，确认后写入")}
        </div>
        {busy ? (
          <button key="cancel" type="button" className="btn" onClick={cancel}>
            <X size={16} />
            {msg("取消读取")}
          </button>
        ) : (
          <button key="preview" type="submit" className="btn primary">
            <RefreshCw size={16} />
            {msg("同步预览")}
          </button>
        )}
      </div>
    </form>
  );
}

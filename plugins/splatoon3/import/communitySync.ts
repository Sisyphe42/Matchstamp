import { planImport, parseStatInk, type Parsed } from "./importer";
import type { Battle } from "../../../src/model";
import {
  isCommunityToken,
  isSendouPath,
  webSyncAvailable,
} from "../../../src/communityHost";
import { isPublicStatPath, uploadKind } from "./statPath";
import { splashRequest } from "./splashcatRequest";

export type StatInkGet = (
  path: string,
  authorized: boolean,
) => Promise<unknown>;

export type FetchStatInkPageOptions = {
  signal?: AbortSignal;
  retries?: number;
  retryDelayMs?: number;
  kind?: "vs" | "coop";
  onRetry?: (
    attempt: number,
    maxRetries: number,
    delayMs: number,
    error: unknown,
  ) => void;
};

export type IncrementalStopReason =
  "up-to-date" | "caught-up" | "all-matched" | "end" | "limit";

export type IncrementalOptions = {
  matchedOnly?: boolean;
  maxPages?: number;
  stopStreak?: number;
  signal?: AbortSignal;
  retryDelayMs?: number;
  retries?: number;
  forceRead?: boolean;
  enrichKnown?: boolean;
};

export type IncrementalResult = {
  parsed: Parsed;
  name: string;
  status: string;
  stoppedReason: IncrementalStopReason;
  pagesRead: number;
  totalSeen: number;
  matchedNew: number;
};

export type BackfillOptions = {
  audit?: boolean;
  signal?: AbortSignal;
  retries?: number;
  retryDelayMs?: number;
};

export type BackfillResult<T = Parsed> = {
  parsed: T;
  name: string;
  status: string;
  startPage: number;
  lastPage: number;
  nextPage: number;
  pagesRead: number;
  totalSeen: number;
  reachedEnd: boolean;
  failedPage?: number;
  partialError?: string;
};

export type BackfillCursor = {
  username: string;
  nextPage: number;
  pagesDone: number;
  totalRead: number;
  reachedEnd: boolean;
  updatedAt: number;
  lastError?: string;
};

const BACKFILL_KEY_PREFIX = "matchreel-backfill:";

export async function statConfig(signal: AbortSignal) {
  if (import.meta.env?.MODE === "web")
    return { configured: false, username: "" };
  const response = await fetch("/__matchstamp/stat-config", {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw Error();
  const config = await response.json();
  return {
    configured: config?.configured === true,
    username: typeof config?.username === "string" ? config.username : "",
  };
}

const nextRead = new Map<string, number>();

async function readWebCommunity(
  site: string,
  path: string,
  token: string,
  signal: AbortSignal,
) {
  const body = site === "splashcat.ink" ? splashRequest(path) : undefined;
  const sendou = site === "sendou.ink" && isSendouPath(path);
  const relay = site === "stat.ink" ? uploadKind(path) : undefined;
  const anonymous =
    Boolean(body) || (site === "stat.ink" && isPublicStatPath(path));
  if (token ? !sendou && !relay : !anonymous)
    throw Error("请检查读取来源与凭证。");
  const next = nextRead.get(site) ?? 0;
  if (next === Infinity) throw Error("请求过于频繁，请稍后再试。");
  nextRead.set(site, Infinity);
  try {
    await waitWithSignal(next - Date.now(), signal);
    const timeout = AbortSignal.timeout(body ? 60000 : 30000);
    const url = relay
      ? "/api/stat-uploads"
      : ["https:", "", site].join("/") + (body ? "/graphql" : path);
    const response = await fetch(url, {
      method: body || relay ? "POST" : "GET",
      mode: relay ? "same-origin" : "cors",
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(relay ? { "X-Matchstamp-Kind": relay } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.any([signal, timeout]),
    });
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get("content-type")?.includes("application/json")
    ) {
      await response.body?.cancel();
      if (response.status === 429) throw Error("请求过于频繁，请稍后再试。");
      if (token && [401, 403].includes(response.status))
        throw Error("请求被拒绝，请检查凭证与读取权限。");
      if (relay) throw Error("上传编号核对不可用，请稍后重试或改用公开列表。");
      if (sendou && [400, 404].includes(response.status))
        throw Error("未找到 Sendou 记录，请检查选手或比赛编号。");
      if ([400, 401, 403, 404].includes(response.status))
        throw Error("找不到公开战绩，请检查用户名、编号或页码。");
      throw Error("读取失败，请稍后重试或改用本地文件。");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "",
      size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32 * 1024 * 1024) {
        await reader.cancel();
        throw Error("返回的数据过大，请改用本地文件。");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    if (token && token.length >= 8 && text.includes(token))
      throw Error("返回内容异常，已停止读取。");
    return JSON.parse(text);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof DOMException && error.name === "TimeoutError")
      throw Error("连接超时，未写入任何记录。");
    if (error instanceof TypeError || error instanceof SyntaxError)
      throw Error(site + " 读取失败，请检查网络或稍后重试。");
    throw error;
  } finally {
    nextRead.set(site, Date.now() + 2000);
  }
}

export async function readCommunity(
  site: "stat.ink" | "sendou.ink" | "splatoon3.ink" | "splashcat.ink",
  path: string,
  token: string | { local: true },
  signal: AbortSignal,
): Promise<unknown> {
  if (typeof token === "string" && token && !isCommunityToken(token))
    throw Error("请只粘贴令牌本身，去掉空格与 Bearer 前缀。");
  if (import.meta.env?.MODE === "web") {
    if (typeof token !== "string" || !webSyncAvailable())
      throw Error("请通过 HTTPS 打开网页版并手动选择读取方式。");
    return readWebCommunity(site, path, token, signal);
  }
  const response = await fetch("/__matchstamp/read", {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal,
    headers: {
      "X-Matchstamp-Site": site,
      "X-Matchstamp-Path": path,
      ...(typeof token !== "string"
        ? { "X-Matchstamp-Local-Key": "stat.ink" }
        : token
          ? { Authorization: "Bearer " + token }
          : {}),
    },
  });
  if (response.status === 401 || response.status === 403)
    throw Error("请求被拒绝，请检查令牌、读取权限与本机服务地址。");
  if (response.status === 409)
    throw Error("本机密钥不可用，请检查 .env 或切换到公开列表。");
  if (response.status === 429) throw Error("请求过于频繁，请稍后再试。");
  if (response.status === 404 || response.status === 400)
    throw Error("找不到记录，请检查用户名、编号或页码。");
  if (response.status === 504) throw Error("连接超时，未写入任何记录。");
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/json")
  )
    throw Error("读取失败，请检查网络和本机服务，或改用本地文件。");
  return response.json();
}

export function screenName(input: string) {
  const match = input
    .trim()
    .match(
      /^(?:https:\/\/stat\.ink\/@|@?)(\w{1,64})(?:\/spl3(?:\/index\.json)?)?\/?$/i,
    );
  if (!match) throw Error("请输入 stat.ink 用户名或个人主页地址。");
  return match[1];
}

export async function recentUploads(
  get: (path: string, authorized: boolean) => Promise<unknown>,
) {
  const list = await get("/api/v3/s3s/uuid-list", true);
  if (!Array.isArray(list) || list.some((id) => typeof id !== "string" || !id))
    throw Error("无法识别 stat.ink 返回的上传记录。");
  return new Set<string>(list.map((id) => id.toLowerCase()));
}

// A local recording imported through another provider may already carry this
// UUID. This is a coverage hint only. Full sync still checks every record.
export function uploadCoverage(ids: Set<string>, battles: Battle[]) {
  const known = new Set<string>();
  for (const battle of battles) {
    const id = battle.extra?.["上传编号"];
    if (typeof id === "string" && ids.has(id.toLowerCase()))
      known.add(id.toLowerCase());
  }
  return {
    total: ids.size,
    known: known.size,
    unmatched: ids.size - known.size,
  };
}

export async function readStatInk(
  input: string,
  page: number,
  pages: number | "auto",
  matchedOnly: boolean,
  get: (path: string, authorized: boolean) => Promise<unknown>,
  progress: (message: string) => void,
) {
  const name = screenName(input);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 99995 ||
    (pages === "auto" ? !matchedOnly || page !== 1 : ![1, 3, 5].includes(pages))
  )
    throw Error("请检查起始页与页数。");
  let ids: Set<string> | undefined;
  if (matchedOnly) {
    progress("正在核对最近上传的对局…");
    ids = await recentUploads(get);
    if (!ids.size)
      throw Error("此密钥下没有近期上传编号。可改为读取公开列表。");
  }
  const rows: unknown[] = [];
  const budget = pages === "auto" ? 5 : pages;
  let lastPage = page;
  const seen = new Set<string>();
  const matched = new Set<string>();
  for (let n = page; n < page + budget; n++) {
    progress(
      "正在读取第 " +
        n +
        " 页" +
        (ids
          ? " · 已匹配 " + matched.size + " / " + ids.size + " 个编号"
          : "…"),
    );
    const data = await get("/@" + name + "/spl3/index.json?page=" + n, false);
    if (!Array.isArray(data) || data.length > 100)
      throw Error("stat.ink 未返回可识别的个人列表。");
    const previous = seen.size;
    for (const item of data) {
      if (
        typeof item?.user?.screen_name !== "string" ||
        item.user.screen_name.toLowerCase() !== name.toLowerCase()
      )
        throw Error("列表账号与输入不一致，已停止读取。");
      if (typeof item.id !== "string" || !item.id)
        throw Error("缺少对局编号。");
      // A new upload can shift the last match of one page onto the next.
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const uuid = typeof item.uuid === "string" ? item.uuid.toLowerCase() : "";
      if (ids && !ids.has(uuid)) continue;
      if (ids) matched.add(uuid);
      rows.push(item);
    }
    if (seen.size === previous) break;
    lastPage = n;
    if (data.length < 100 || (ids && matched.size === ids.size)) break;
  }
  if (!seen.size) throw Error("这页没有战绩，请检查用户名与页码。");
  if (!rows.length)
    throw Error("本次列表和该密钥的近期上传编号没有交集。请检查账号和页码。");
  return {
    parsed: parseStatInk(rows),
    name:
      "stat.ink @" +
      name +
      " · 第 " +
      page +
      (lastPage === page ? "" : "–" + lastPage) +
      " 页",
    status:
      "读取 " +
      seen.size +
      " 条" +
      (ids
        ? " · 近期上传匹配 " + matched.size + " / " + ids.size + " 个编号"
        : ""),
  };
}

export async function recentCoopUploads(get: StatInkGet) {
  const list = await get("/api/v3/salmon/uuid-list", true);
  if (!Array.isArray(list) || list.some((id) => typeof id !== "string" || !id))
    throw Error("无法识别 stat.ink 返回的打工上传记录。");
  return new Set<string>(list.map((id) => id.toLowerCase()));
}

function addLinkedStatInkId(entry: unknown, ids: Set<string>) {
  if (Array.isArray(entry)) {
    if (entry[0] === "stat.ink" && typeof entry[2] === "string" && entry[2])
      ids.add(entry[2]);
    return;
  }
  if (typeof entry === "string") {
    try {
      const tuple: unknown = JSON.parse(entry);
      if (
        Array.isArray(tuple) &&
        tuple[0] === "stat.ink" &&
        typeof tuple[2] === "string" &&
        tuple[2]
      )
        ids.add(tuple[2]);
    } catch {
      // Ignore malformed linked-source entry.
    }
  }
}

export function knownStatInkIds(
  battles: Pick<Battle, "source" | "sourceId" | "extra">[],
): Set<string> {
  const ids = new Set<string>();
  for (const battle of battles) {
    if (
      battle.source === "stat.ink" &&
      typeof battle.sourceId === "string" &&
      battle.sourceId
    ) {
      ids.add(battle.sourceId);
    }
    const rawLinked = battle.extra?.["关联来源"];
    if (typeof rawLinked !== "string" || !rawLinked) continue;
    try {
      const parsed: unknown = JSON.parse(rawLinked);
      if (!Array.isArray(parsed)) continue;
      for (const entry of parsed) addLinkedStatInkId(entry, ids);
    } catch {
      // Ignore malformed JSON in extra["关联来源"].
    }
  }
  return ids;
}

export function isRetryableError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === "object") {
    const obj = err as { name?: unknown; status?: unknown };
    if (obj.name === "AbortError") return false;
    if (typeof obj.status === "number") {
      if ([400, 401, 403, 404, 409].includes(obj.status)) return false;
      if (obj.status === 429 || (obj.status >= 500 && obj.status < 600))
        return true;
    }
  }
  const msg =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (
    /被拒绝|找不到|本机密钥不可用|账号|用户名|页码|起始页|缺少对局编号|未返回可识别|没有交集|没有战绩|令牌|密钥/.test(
      msg,
    ) ||
    /\b(?:400|401|403|404|409)\b/.test(msg)
  )
    return false;
  if (
    /请求过于频繁|连接超时|读取失败/.test(msg) ||
    /\b(?:429|5\d\d)\b/.test(msg) ||
    /network|fetch failed|failed to fetch|load failed|timeout|timed out|econnreset|econnrefused|etimedout|enotfound|socket|temporarily unavailable/i.test(
      msg,
    )
  )
    return true;
  if (
    typeof err === "object" &&
    (err as { name?: unknown }).name === "TimeoutError"
  )
    return true;
  return err instanceof TypeError;
}

function makeAbortError(signal?: AbortSignal) {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException("The operation was aborted.", "AbortError");
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(makeAbortError(signal));
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(makeAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function fetchStatInkPage(
  name: string,
  page: number,
  get: StatInkGet,
  options?: FetchStatInkPageOptions,
): Promise<unknown[]> {
  const path =
    options?.kind === "coop"
      ? "/@" + name + "/salmon3.json?page=" + page
      : "/@" + name + "/spl3/index.json?page=" + page;
  const retries = Math.max(0, options?.retries ?? 2);
  const baseDelay = Math.max(0, options?.retryDelayMs ?? 2500);
  const signal = options?.signal;

  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw makeAbortError(signal);
    try {
      const data = await get(path, false);
      if (!Array.isArray(data) || data.length > 100)
        throw Error("stat.ink 未返回可识别的个人列表。");
      return data;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (attempt >= retries || !isRetryableError(err)) throw err;
      const delay = baseDelay * Math.pow(2, attempt);
      options?.onRetry?.(attempt + 1, retries, delay, err);
      await waitWithSignal(delay, signal);
    }
  }
}

export function validateStatInkRecord(
  item: unknown,
  expectedScreenName: string,
): { id: string; uuid: string; raw: Record<string, unknown> } {
  const rec =
    typeof item === "object" && item !== null
      ? (item as Record<string, unknown>)
      : {};
  const user =
    typeof rec.user === "object" && rec.user !== null
      ? (rec.user as Record<string, unknown>)
      : {};
  if (
    typeof user.screen_name !== "string" ||
    user.screen_name.toLowerCase() !== expectedScreenName.toLowerCase()
  )
    throw Error("列表账号与输入不一致，已停止读取。");
  if (typeof rec.id !== "string" || !rec.id) throw Error("缺少对局编号。");
  const uuid = typeof rec.uuid === "string" ? rec.uuid.toLowerCase() : "";
  return { id: rec.id, uuid, raw: rec };
}

export async function readStatInkIncremental(
  input: string,
  battles: Battle[],
  get: StatInkGet,
  progress: (message: string) => void,
  options?: IncrementalOptions,
): Promise<IncrementalResult> {
  const name = screenName(input);
  const maxPages = options?.maxPages ?? 10;
  const stopStreak = options?.stopStreak ?? 20;
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 50)
    throw Error("请检查最大读取页数。");
  if (!Number.isInteger(stopStreak) || stopStreak < 1)
    throw Error("请检查连续已知局早停阈值。");

  const knownIds = knownStatInkIds(battles);
  let ids: Set<string> | undefined;
  if (options?.matchedOnly) {
    progress("正在核对最近上传的对局…");
    ids = await recentUploads(get);
    if (!ids.size)
      throw Error("此密钥下没有近期上传编号。可改为读取公开列表。");
    const cov = uploadCoverage(ids, battles);
    if (cov.unmatched === 0 && !options.forceRead && !options.enrichKnown) {
      return {
        parsed: { rows: [], errors: [] },
        name: "stat.ink @" + name + " · 增量同步",
        status: "近期上传的 " + cov.total + " 局已全部在当前档案中",
        stoppedReason: "up-to-date",
        pagesRead: 0,
        totalSeen: 0,
        matchedNew: 0,
      };
    }
  }

  const rows: unknown[] = [];
  const seen = new Set<string>();
  const matched = new Set<string>();
  let fresh = 0;
  let streak = 0;
  let dupPages = 0;
  let pagesRead = 0;
  let lastPage = 1;
  let stoppedReason: IncrementalStopReason = "limit";

  for (let page = 1; page <= maxPages; page++) {
    if (options?.signal?.aborted) throw makeAbortError(options.signal);
    progress(
      "正在增量读取第 " +
        page +
        " 页" +
        (fresh ? " · 已发现 " + fresh + " 局新记录" : "…"),
    );
    const data = await fetchStatInkPage(name, page, get, {
      signal: options?.signal,
      retries: options?.retries,
      retryDelayMs: options?.retryDelayMs,
      onRetry: (attempt, maxRetries) =>
        progress(
          "第 " +
            page +
            " 页读取受限，正在第 " +
            attempt +
            "/" +
            maxRetries +
            " 次重试…",
        ),
    });
    pagesRead++;
    if (data.length === 0) {
      stoppedReason = "end";
      break;
    }

    let pageUnseen = 0;
    let pageUnknown = 0;
    for (const item of data) {
      const { id, uuid } = validateStatInkRecord(item, name);
      if (seen.has(id)) continue;
      seen.add(id);
      pageUnseen++;
      if (ids && ids.has(uuid)) matched.add(uuid);
      if (knownIds.has(id)) {
        streak++;
      } else {
        streak = 0;
        pageUnknown++;
        if (!ids || ids.has(uuid)) fresh++;
      }
      if (
        (options?.enrichKnown || !knownIds.has(id)) &&
        (!ids || ids.has(uuid))
      )
        rows.push(item);
    }

    // Tolerate up to 2 consecutive 100%-duplicate pages caused by pagination drift.
    if (pageUnseen === 0) {
      dupPages++;
      if (dupPages > 2) {
        stoppedReason = "end";
        break;
      }
      continue;
    }
    dupPages = 0;
    lastPage = page;

    if (ids && matched.size === ids.size) {
      stoppedReason = "all-matched";
      break;
    }
    if (!ids && (pageUnknown === 0 || streak >= stopStreak)) {
      stoppedReason = "caught-up";
      break;
    }
    if (data.length < 100) {
      stoppedReason = "end";
      break;
    }
    if (page === maxPages) {
      stoppedReason = "limit";
      break;
    }
  }

  const parsed: Parsed = rows.length
    ? parseStatInk(rows)
    : { rows: [], errors: [] };
  if (options?.enrichKnown && parsed.rows.length) {
    const plan = planImport(battles, parsed.rows, "preview");
    parsed.rows = plan.filter((p) => p.type !== "repeat").map((p) => p.row);
  }
  const reasonLabel: Record<IncrementalStopReason, string> = {
    "up-to-date": "已是最新",
    "caught-up": "已追平本地记录",
    "all-matched":
      !parsed.rows.length && !parsed.errors.length
        ? "近期上传已全部在当前档案中"
        : "近期上传已全部匹配",
    end: "已到末页",
    limit: "已达单次页数上限",
  };
  const pageSpan = lastPage > 1 ? "1–" + lastPage : "1";
  return {
    parsed,
    name: "stat.ink @" + name + " · 第 " + pageSpan + " 页",
    status:
      parsed.rows.length > 0
        ? "已扫描 " +
          pagesRead +
          " 页（" +
          seen.size +
          " 条）· 发现 " +
          parsed.rows.length +
          " 条待核对 · " +
          reasonLabel[stoppedReason]
        : "已扫描 " +
          pagesRead +
          " 页（" +
          seen.size +
          " 条），本次未发现变化 · " +
          reasonLabel[stoppedReason],
    stoppedReason,
    pagesRead,
    totalSeen: seen.size,
    matchedNew: fresh,
  };
}

export function readStatInkBackfill(
  input: string,
  startPage: number,
  batchPages: number,
  get: StatInkGet,
  progress: (message: string) => void,
  options?: BackfillOptions,
) {
  return readHistory(
    input,
    startPage,
    batchPages,
    get,
    progress,
    options,
    "vs",
    parseStatInk,
  );
}

export async function readHistory<
  T extends { rows: unknown[]; errors: string[] },
>(
  input: string,
  startPage: number,
  batchPages = 5,
  get: StatInkGet,
  progress: (message: string) => void,
  options: BackfillOptions | undefined,
  kind: "vs" | "coop",
  parse: (rows: unknown[]) => T,
): Promise<BackfillResult<T>> {
  const name = screenName(input);
  const label = kind === "coop" ? "stat.ink 打工 @" : "stat.ink @";
  if (
    !Number.isInteger(startPage) ||
    startPage < 1 ||
    startPage > 99995 ||
    !Number.isInteger(batchPages) ||
    batchPages < 1 ||
    batchPages > (options?.audit ? 100 : 20)
  )
    throw Error("请检查起始页与批处理页数。");

  const rows: unknown[] = [];
  const seen = new Set<string>();
  let pagesRead = 0;
  let lastPage = startPage;
  let reachedEnd = false;
  let dupPages = 0;

  for (let offset = 0; offset < batchPages; offset++) {
    const page = startPage + offset;
    if (page > 99995) {
      reachedEnd = true;
      break;
    }
    if (options?.signal?.aborted) throw makeAbortError(options.signal);
    progress(
      "正在补录第 " +
        page +
        " 页" +
        (seen.size ? " · 累计 " + seen.size + " 条" : "…"),
    );

    let data: unknown[];
    try {
      data = await fetchStatInkPage(name, page, get, {
        signal: options?.signal,
        retries: options?.retries,
        retryDelayMs: options?.retryDelayMs,
        kind,
        onRetry: (attempt, maxRetries) =>
          progress(
            "第 " +
              page +
              " 页读取受限，正在第 " +
              attempt +
              "/" +
              maxRetries +
              " 次重试…",
          ),
      });
    } catch (err) {
      if (options?.signal?.aborted || pagesRead === 0 || !rows.length) {
        throw err;
      }
      const partialError = err instanceof Error ? err.message : "读取失败";
      const pageSpan =
        lastPage === startPage ? String(startPage) : startPage + "–" + lastPage;
      return {
        parsed: parse(rows),
        name: label + name + " · 第 " + pageSpan + " 页",
        status:
          "已读取 " +
          seen.size +
          " 条（第 " +
          pageSpan +
          " 页），第 " +
          page +
          " 页失败：" +
          partialError,
        startPage,
        lastPage,
        nextPage: page,
        pagesRead,
        totalSeen: seen.size,
        reachedEnd: false,
        failedPage: page,
        partialError,
      };
    }

    pagesRead++;
    if (data.length === 0) {
      reachedEnd = true;
      break;
    }

    const previous = seen.size;
    for (const item of data) {
      const { id } = validateStatInkRecord(item, name);
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push(item);
    }

    if (seen.size === previous) {
      dupPages++;
      if (dupPages > 2) {
        if (options?.audit)
          throw Error("连续多页重复，无法确认历史完整性，请稍后重试。");
        reachedEnd = true;
        break;
      }
      continue;
    }
    dupPages = 0;
    lastPage = page;

    if (data.length < 100) {
      reachedEnd = true;
      break;
    }
  }

  const nextPage = reachedEnd ? lastPage : lastPage + 1;
  const pageSpan =
    lastPage === startPage ? String(startPage) : startPage + "–" + lastPage;
  const parsed = parse(rows);
  if (!rows.length) parsed.errors = [];
  return {
    parsed,
    name: label + name + " · 第 " + pageSpan + " 页",
    status:
      "读取 " +
      seen.size +
      " 条（第 " +
      pageSpan +
      " 页）" +
      (reachedEnd ? " · 已到末页" : " · 下一批从第 " + nextPage + " 页继续"),
    startPage,
    lastPage,
    nextPage,
    pagesRead,
    totalSeen: seen.size,
    reachedEnd,
  };
}

const backfillEvents = new EventTarget();

export function subscribeBackfill(changed: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(BACKFILL_KEY_PREFIX))
      changed();
  };
  window.addEventListener("storage", onStorage);
  backfillEvents.addEventListener("change", changed);
  return () => {
    window.removeEventListener("storage", onStorage);
    backfillEvents.removeEventListener("change", changed);
  };
}

export function loadBackfill(profileId: string): BackfillCursor | null {
  try {
    const raw = globalThis.localStorage?.getItem(
      BACKFILL_KEY_PREFIX + profileId,
    );
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) return null;
    const rec = data as Record<string, unknown>;
    if (
      typeof rec.username !== "string" ||
      !rec.username ||
      typeof rec.nextPage !== "number" ||
      !Number.isInteger(rec.nextPage) ||
      rec.nextPage < 1 ||
      typeof rec.pagesDone !== "number" ||
      !Number.isFinite(rec.pagesDone) ||
      rec.pagesDone < 0 ||
      typeof rec.totalRead !== "number" ||
      !Number.isFinite(rec.totalRead) ||
      rec.totalRead < 0 ||
      typeof rec.reachedEnd !== "boolean" ||
      typeof rec.updatedAt !== "number" ||
      !Number.isFinite(rec.updatedAt)
    )
      return null;
    return {
      username: rec.username,
      nextPage: rec.nextPage,
      pagesDone: rec.pagesDone,
      totalRead: rec.totalRead,
      reachedEnd: rec.reachedEnd,
      updatedAt: rec.updatedAt,
      ...(typeof rec.lastError === "string" && rec.lastError
        ? { lastError: rec.lastError }
        : {}),
    };
  } catch {
    return null;
  }
}

export function saveBackfill(profileId: string, cursor: BackfillCursor): void {
  try {
    const safe: BackfillCursor = {
      username: cursor.username,
      nextPage: cursor.nextPage,
      pagesDone: cursor.pagesDone,
      totalRead: cursor.totalRead,
      reachedEnd: cursor.reachedEnd,
      updatedAt: cursor.updatedAt,
      ...(cursor.lastError ? { lastError: cursor.lastError } : {}),
    };
    globalThis.localStorage?.setItem(
      BACKFILL_KEY_PREFIX + profileId,
      JSON.stringify(safe),
    );
    backfillEvents.dispatchEvent(new Event("change"));
  } catch {
    // Ignore storage unavailable or quota errors.
  }
}

export function clearBackfill(profileId: string): void {
  try {
    globalThis.localStorage?.removeItem(BACKFILL_KEY_PREFIX + profileId);
    backfillEvents.dispatchEvent(new Event("change"));
  } catch {
    // Ignore storage unavailable errors.
  }
}

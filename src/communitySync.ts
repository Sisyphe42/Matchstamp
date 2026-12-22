import { parseStatInk } from "./importer";
import type { Battle } from "./model";

export async function statConfig(signal: AbortSignal) {
  const response = await fetch("/__matchreel/stat-config", {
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

export async function localRead(
  site: "stat.ink" | "sendou.ink",
  path: string,
  token: string | { local: true },
  signal: AbortSignal,
): Promise<unknown> {
  if (typeof token === "string" && token && !/^[!-~]{1,2048}$/.test(token))
    throw Error("请只粘贴令牌本身，去掉空格与 Bearer 前缀。");
  const response = await fetch("/__matchreel/read", {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal,
    headers: {
      "X-MatchReel-Site": site,
      "X-MatchReel-Path": path,
      ...(typeof token !== "string"
        ? { "X-MatchReel-Local-Key": "stat.ink" }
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

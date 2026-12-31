export type SiteTarget = "development" | "production";

const hosts = {
  development: "matchstamp.vercel.app",
  production: "matchstamp.forsisyphe.xyz",
};

export function siteAddress(target: SiteTarget) {
  return ["https:", "", hosts[target], ""].join("/");
}

export function siteRevision(value: string | undefined) {
  if (value === undefined) return "";
  if (!/^[\da-f]{40}$/.test(value)) throw new Error("站点提交标识无效");
  return '<meta name="matchstamp-revision" content="' + value + '">';
}

export function buildRevision(env: NodeJS.ProcessEnv) {
  return siteRevision(
    env.VERCEL_GIT_COMMIT_SHA || env.MATCHSTAMP_SITE_REVISION || undefined,
  );
}

export function siteTarget(ref: string, version: string): SiteTarget {
  if (ref === "refs/heads/main") return "development";
  if (ref === "refs/tags/v" + version) return "production";
  throw new Error("请选择 main 或与软件版本一致的标签");
}

export async function checkSiteServices(
  url: string,
  checks: ReadonlyMap<string, number>,
  request: typeof fetch = fetch,
) {
  for (const [path, expected] of checks) {
    if (!/^\/api\/[a-z0-9-]+$/.test(path)) throw new Error("站点检查路径无效");
    const response = await request(new URL(path, url), {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    await response.body?.cancel();
    if (
      response.status !== expected ||
      !/^application\/json\b/i.test(response.headers.get("content-type") ?? "")
    ) {
      const retry = response.headers.get("retry-after") ?? "";
      const retryAt = /^\d+$/.test(retry)
        ? Date.now() + Number(retry) * 1000
        : Date.parse(retry);
      throw Object.assign(
        new Error(
          path +
            " 应返回 JSON 和状态码 " +
            expected +
            "，实际为 " +
            response.status,
        ),
        { retryAt },
      );
    }
  }
}

export async function checkSite(
  response: Response,
  version: string,
  revision: string,
  plugins: readonly string[],
) {
  if (
    response.status !== 200 ||
    !/^text\/html\b/i.test(response.headers.get("content-type") ?? "") ||
    !response.body
  ) {
    await response.body?.cancel();
    throw new Error("站点未返回 HTML，状态码 " + response.status);
  }
  const reader = response.body.getReader();
  const head = new Uint8Array(4096);
  let size = 0;
  try {
    while (size < head.length) {
      const { value, done } = await reader.read();
      if (done) break;
      const slice = value.subarray(0, head.length - size);
      head.set(slice, size);
      size += slice.length;
    }
  } finally {
    await reader.cancel();
  }
  const html = new TextDecoder().decode(head.subarray(0, size));
  if (
    !html.includes(
      '<meta name="matchstamp-release" content="web@' + version + '">',
    )
  )
    throw new Error("站点软件版本或构建类型不符");
  if (!revision || !html.includes(siteRevision(revision)))
    throw new Error("站点尚未切换到本次提交");
  const catalog =
    html.match(/<meta name="matchstamp-plugins" content="([^"]*)">/)?.[1] ?? "";
  if (catalog !== plugins.join(",")) throw new Error("站点预装插件版本不符");
}

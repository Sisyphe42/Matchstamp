import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function readWebServices(ids: readonly string[]) {
  const seen = new Set<string>();
  const checks = new Map<string, number>();
  const privateHosts = new Set<string>();
  for (const id of ids) {
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error("无效的发行插件标识");
    const file = join("plugins", id, "server", "web.json");
    if (!existsSync(file)) continue;
    const { routes, serverOnly, anonymousGet } = JSON.parse(
      readFileSync(file, "utf8"),
    );
    for (const path of Object.values(routes)) {
      if (
        typeof path !== "string" ||
        !/^\/api\/[a-z0-9-]+$/.test(path) ||
        seen.has(path)
      )
        throw new Error(id + " 的公开路径无效或重复");
      seen.add(path);
    }
    for (const [key, status] of Object.entries(anonymousGet ?? {})) {
      if (!Object.hasOwn(routes, key) || (status !== 200 && status !== 405))
        throw new Error(id + " 的匿名请求检查无效 " + key);
      checks.set(routes[key], status);
    }
    for (const name of serverOnly ?? []) {
      if (typeof name !== "string" || !name)
        throw new Error(id + " 的服务端专用地址无效");
      privateHosts.add(name);
    }
  }
  return { routes: seen, privateHosts, checks };
}

export function checkPluginRoutes(
  body: string | Buffer,
  ids: readonly string[],
  preinstalled: boolean,
) {
  const { routes, privateHosts } = readWebServices(ids);
  for (const path of routes)
    if (body.includes(path) !== preinstalled)
      throw new Error("公开路径与预装选择不一致 " + path);
  for (const name of privateHosts)
    if (body.includes(name)) throw new Error("服务端专用地址进入网页");
}

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function checkPluginRoutes(
  body: string | Buffer,
  ids: readonly string[],
  preinstalled: boolean,
) {
  const seen = new Set<string>();
  for (const id of ids) {
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error("无效的发行插件标识");
    const file = join("plugins", id, "server", "web.json");
    if (!existsSync(file)) continue;
    const { routes, serverOnly } = JSON.parse(readFileSync(file, "utf8"));
    for (const path of Object.values(routes)) {
      if (
        typeof path !== "string" ||
        !/^\/api\/[a-z0-9-]+$/.test(path) ||
        seen.has(path)
      )
        throw new Error(id + " 的公开路径无效或重复");
      seen.add(path);
      if (body.includes(path) !== preinstalled)
        throw new Error(id + " 的公开路径与预装选择不一致 " + path);
    }
    for (const name of serverOnly ?? []) {
      if (typeof name !== "string" || body.includes(name))
        throw new Error(id + " 的服务端专用地址进入网页");
    }
  }
}

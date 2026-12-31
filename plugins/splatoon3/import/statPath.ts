export type StatKind = "vs" | "coop";
export function uploadKind(path: string): StatKind | undefined {
  if (path === "/api/v3/s3s/uuid-list") return "vs";
  if (path === "/api/v3/salmon/uuid-list") return "coop";
}
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function isStatDetailPath(path: string) {
  const parts = path.split("/");
  return (
    parts.length === 5 &&
    parts[0] === "" &&
    parts[1] === "api" &&
    parts[2] === "v3" &&
    (parts[3] === "battle" || parts[3] === "salmon") &&
    uuid.test(parts[4])
  );
}

export function isPublicStatPath(path: string) {
  return (
    isStatDetailPath(path) ||
    /^\/@\w{1,64}\/(?:spl3\/index|salmon3)\.json\?page=[1-9]\d{0,4}$/.test(
      path,
    )
  );
}

export function statDetailTarget(
  input: string,
  kind: StatKind,
  username: string,
) {
  let id = input.trim();
  let user = username;
  if (!uuid.test(id)) {
    let url: URL;
    try {
      url = new URL(id);
    } catch {
      throw Error("请填写 stat.ink 单局链接或服务端 UUID。");
    }
    if (
      url.protocol !== "https:" ||
      url.host !== "stat.ink" ||
      url.username ||
      url.password
    )
      throw Error("请使用 stat.ink 的单局链接。");
    const parts = url.pathname.replace(/\/$/, "").split("/");
    const match = /^(?:@|%40)(\w{1,64})$/.exec(parts[1]);
    if (parts.length !== 4 || !match || !uuid.test(parts[3]))
      throw Error("链接中未找到账号或服务端 UUID。");
    if (parts[2] !== (kind === "vs" ? "spl3" : "salmon3"))
      throw Error("单局链接与所选的对战或打工类型不一致。");
    if (user && match[1].toLowerCase() !== user.toLowerCase())
      throw Error("链接账号与输入不一致。");
    user = match[1];
    id = parts[3];
  }
  if (!/^\w{1,64}$/.test(user))
    throw Error("按编号补录时请填写 stat.ink 用户名。");
  id = id.toLowerCase();
  return {
    id,
    user,
    path: "/api/v3/" + (kind === "vs" ? "battle" : "salmon") + "/" + id,
  };
}

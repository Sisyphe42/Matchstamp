export function splashUser(input: string) {
  const username = input.trim().replace(/^@/, "");
  if (!/^[\p{L}\p{N}_.+@-]{1,30}$/u.test(username))
    throw Error("请输入有效的 Splashcat 用户名。");
  return username;
}

export function splashPath(
  username: string,
  before: string | null,
  gear = true,
) {
  if (before !== null && !/^[A-Za-z0-9+/_=-]{1,512}$/.test(before))
    throw Error("Splashcat 分页标记无效，请从最新记录重新读取。");
  const params = new URLSearchParams({ username: splashUser(username) });
  if (before !== null) params.set("before", before);
  if (!gear) params.set("gear", "0");
  return "/history?" + params;
}

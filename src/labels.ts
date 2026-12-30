export const modes: Record<string, string> = {
  area: "真格区域",
  yagura: "真格塔楼",
  hoko: "真格鱼虎",
  asari: "真格蛤蜊",
  nawabari: "涂地对战",
  tricolor: "三色夺宝",
};
export const lobbies: Record<string, string> = {
  regular: "一般比赛",
  bankara: "蛮颓比赛",
  splatfest: "祭典比赛",
  bankara_open: "蛮颓 · 开放",
  bankara_challenge: "蛮颓 · 挑战",
  xmatch: "X 比赛",
  splatfest_challenge: "祭典 · 挑战",
  splatfest_open: "祭典 · 开放",
  event: "活动比赛",
  private: "私人比赛",
};
export const modeName = (key: string) =>
  key === "event"
    ? lobbies.event
    : (Object.hasOwn(modes, key) ? modes[key] : key) || "未知";
export const lobbyName = (key: string) =>
  (Object.hasOwn(lobbies, key) ? lobbies[key] : key) || "未知";
export function duration(sec?: number) {
  if (sec == null) return "—";
  const n = Math.floor(sec);
  return [
    n >= 3600 ? Math.floor(n / 3600) : "",
    Math.floor(n / 60) % 60,
    n % 60,
  ]
    .filter((x) => x !== "")
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
export function day(t?: number) {
  if (!t) return "";
  const d = new Date(t);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function clock(t?: number) {
  return t ? new Date(t).toTimeString().slice(0, 5) : "—";
}

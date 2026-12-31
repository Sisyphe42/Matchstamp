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
  bankara_challenge: "蛮颓 · 挑战",
  bankara_open: "蛮颓 · 开放",
  xmatch: "X 比赛",
  event: "活动比赛",
  splatfest: "祭典比赛",
  splatfest_open: "祭典 · 开放",
  splatfest_challenge: "祭典 · 挑战",
  private: "私人比赛",
};
const ruleOrder = [...Object.keys(modes), "event"];
const lobbyOrder = Object.keys(lobbies);
export function filterOptions(field: string, values: string[]) {
  const order =
    field === "mode" ? ruleOrder : field === "lobby" ? lobbyOrder : undefined;
  if (!order) return values;
  return [...values].sort((a, b) => {
    if (!a || !b) return Number(!a) - Number(!b);
    const ai = order.indexOf(a);
    const bi = order.indexOf(b);
    if (ai >= 0 && bi >= 0) return ai - bi;
    if (ai >= 0 || bi >= 0) return ai >= 0 ? -1 : 1;
    return a.localeCompare(b, "zh");
  });
}
export const modeName = (key: string) =>
  key === "event"
    ? lobbies.event
    : (Object.hasOwn(modes, key) ? modes[key] : key) || "未知";
export const lobbyName = (key: string) =>
  (Object.hasOwn(lobbies, key) ? lobbies[key] : key) || "未知";

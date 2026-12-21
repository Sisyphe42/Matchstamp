import { modes } from "./labels";
import weapons from "./weaponNames.json";

// https://docs.sendou.ink/api/endpoints/ — sets can include unplayed maps.
// Keep these summaries separate from the player's own battle records.
export type SendouQuery = "user" | "active" | "sendouq" | "tournament";
export type SendouSummary = { title: string; lines: string[] };

const rules = new Map([
  ["TW", modes.nawabari],
  ["SZ", modes.area],
  ["TC", modes.yagura],
  ["RM", modes.hoko],
  ["CB", modes.asari],
]);

function invalid(): never {
  throw Error("Sendou 返回的数据不完整或格式有变。");
}
function record(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}
function positive(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0)
    invalid();
  return value;
}
function label(value: unknown) {
  if (typeof value !== "string" || !value.trim()) invalid();
  return value.trim();
}

function userSummary(id: string, user: Record<string, unknown>) {
  if (String(positive(user.id)) !== id) invalid();
  const lines: string[] = [];
  if (user.inGameName) lines.push("游戏名 · " + label(user.inGameName));
  if (user.currentRank) {
    const rank = record(user.currentRank);
    const tier = record(rank.tier);
    lines.push(
      `Sendou 第 ${positive(rank.season)} 赛季 · ${label(tier.name)}${tier.isPlus === true ? "+" : ""}`,
    );
  }
  if (Array.isArray(user.weaponPool) && user.weaponPool.length) {
    const names = user.weaponPool.map((w) => {
      const name = label(record(w).name);
      return Object.hasOwn(weapons, name)
        ? weapons[name as keyof typeof weapons][2] || name
        : name;
    });
    lines.push("武器池 · " + names.join("、"));
  }
  if (Array.isArray(user.teams) && user.teams.length)
    lines.push("主队 · #" + positive(record(user.teams[0]).id));
  if (!lines.length) lines.push("暂无公开的游戏名、段位、武器或队伍资料。");
  return { title: `${label(user.name)} · #${id}`, lines };
}

function team(value: unknown) {
  if (value === null) return null;
  const { id, score } = record(value);
  if (typeof score !== "number" || !Number.isSafeInteger(score) || score < 0)
    invalid();
  return { id: positive(id), score };
}

function matchSummary(
  kind: "sendouq" | "tournament",
  id: string,
  match: Record<string, unknown>,
  stageName: (name: string) => string,
) {
  const queue = kind === "sendouq";
  const a = team(queue ? match.teamAlpha : match.teamOne);
  const b = team(queue ? match.teamBravo : match.teamTwo);
  const title = (queue ? "SendouQ" : "赛事对阵") + " #" + id;
  const lines: string[] = [];
  const round = [match.bracketName, match.roundName].filter(Boolean).map(label);
  if (round.length) lines.push(round.join(" · "));
  if (a && b)
    lines.push(`队伍 #${a.id}　${a.score} ∶ ${b.score}　队伍 #${b.id}`);
  else lines.push("对阵待定");

  if (!queue && match.mapList === null) return { title, lines };
  if (!Array.isArray(match.mapList)) invalid();
  for (const [i, entry] of match.mapList.entries()) {
    const { map, winnerTeamId, ko } = record(entry);
    const { mode, stage } = record(map);
    const code = label(mode);
    const rule = rules.get(code) ?? code;
    const name = stageName(label(record(stage).name));
    const result =
      winnerTeamId === null
        ? "待赛"
        : `队伍 #${positive(winnerTeamId)} 胜${ko === true ? " · KO" : ""}`;
    lines.push(`第 ${i + 1} 局 · ${rule} · ${name} · ${result}`);
  }
  return { title, lines };
}

export async function readSendou(
  kind: SendouQuery,
  id: string,
  get: (path: string) => Promise<unknown>,
  stageName: (name: string) => string = (name) => name,
): Promise<SendouSummary> {
  id = id.trim();
  if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id)))
    throw Error("请输入 Sendou 站内的正整数 ID。");
  if (kind === "user")
    return userSummary(id, record(await get("/api/user/" + id)));
  if (kind === "active") {
    const { matchId, lobby } = record(
      await get(`/api/user/${id}/active-match`),
    );
    const title = `选手 #${id}`;
    if (matchId === null && lobby === null)
      return { title, lines: ["当前没有进行中的比赛。"] };
    if (lobby !== "sendouq" && lobby !== "tournament") invalid();
    const match = await readSendou(
      lobby,
      String(positive(matchId)),
      get,
      stageName,
    );
    return { title: title + " · " + match.title, lines: match.lines };
  }
  if (kind !== "sendouq" && kind !== "tournament") invalid();
  const path =
    kind === "sendouq" ? "/api/sendouq/match/" : "/api/tournament-match/";
  return matchSummary(kind, id, record(await get(path + id)), stageName);
}

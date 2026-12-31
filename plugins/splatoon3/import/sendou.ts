import { getLanguage, msg } from "../i18n";
import { term } from "../i18n/game";
import { modes } from "../model/labels";
import { weaponName } from "../model/splatTerms";

// Sets can include unplayed maps.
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
  if (user.inGameName) lines.push(msg("游戏名 · {0}", label(user.inGameName)));
  if (user.currentRank) {
    const rank = record(user.currentRank);
    const tier = record(rank.tier);
    lines.push(
      msg(
        "Sendou 第 {0} 赛季 · {1}",
        positive(rank.season),
        label(tier.name) + (tier.isPlus === true ? "+" : ""),
      ),
    );
  }
  if (Array.isArray(user.weaponPool) && user.weaponPool.length) {
    const names = user.weaponPool.map((w) => weaponName(label(record(w).name)));
    lines.push(
      msg(
        "武器池 · {0}",
        names.map(term).join(getLanguage() === "en" ? ", " : "、"),
      ),
    );
  }
  if (Array.isArray(user.teams) && user.teams.length)
    lines.push(msg("主队 · #{0}", positive(record(user.teams[0]).id)));
  if (!lines.length)
    lines.push(msg("暂无公开的游戏名、段位、武器或队伍资料。"));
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
  const title = (queue ? "SendouQ" : msg("赛事对阵")) + " #" + id;
  const lines: string[] = [];
  const round = [match.bracketName, match.roundName].filter(Boolean).map(label);
  if (round.length) lines.push(round.join(" · "));
  if (a && b)
    lines.push(
      msg("队伍 #{0}　{1} ∶ {2}　队伍 #{3}", a.id, a.score, b.score, b.id),
    );
  else lines.push(msg("对阵待定"));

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
        ? msg("待赛")
        : msg("队伍 #{0} 胜", positive(winnerTeamId)) +
          (ko === true ? " · KO" : "");
    lines.push(
      msg("第 {0} 局 · {1} · {2} · {3}", i + 1, term(rule), term(name), result),
    );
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
    const title = msg("选手 #{0}", id);
    if (matchId === null && lobby === null)
      return { title, lines: [msg("当前没有进行中的比赛。")] };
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

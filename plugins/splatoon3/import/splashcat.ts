import { msg, uiLabel } from "../i18n";
import { parseStatInk, linked, type Parsed } from "./importer";
import { rules, results, tricolorRole, uploadId } from "./splatnetExport";
import type { Battle } from "../../../sdk/compat";
import { splashPath, splashUser } from "./splashcatPath";

type Fields = Record<string, unknown>;
const obj = (v: unknown): Fields =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Fields) : {};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const asset = (v: unknown) => {
  const name = obj(obj(v).name);
  return {
    name: {
      zh_CN: str(name.stringZhCn),
      en_US: str(name.stringEnUs),
      ja_JP: str(name.stringJaJp),
    },
  };
};
function lobby(n: Fields) {
  switch (n.vsMode) {
    case "X_MATCH":
      return "xmatch";
    case "REGULAR":
      return "regular";
    case "PRIVATE":
      return "private";
    case "CHALLENGE":
    case "LEAGUE":
      return "event";
    case "BANKARA":
      return n.anarchyMode === "OPEN"
        ? "bankara_open"
        : n.anarchyMode === "SERIES"
          ? "bankara_challenge"
          : "bankara";
    case "FEST":
      return n.splatfestMode === "PRO"
        ? "splatfest_challenge"
        : n.splatfestMode === "OPEN"
          ? "splatfest_open"
          : "splatfest";
    default:
      throw Error("无法识别比赛模式");
  }
}
function equipment(raw: unknown) {
  const g = obj(raw);
  return {
    gear: asset(g.gear),
    brand: asset(obj(g.gear).brand),
    primary_ability: asset(g.primaryAbility),
    secondary_abilities: Array.isArray(g.secondaryAbilities)
      ? g.secondaryAbilities.map(asset)
      : [],
  };
}
function member(raw: unknown) {
  const p = obj(raw),
    w = obj(p.weapon);
  if (typeof p.isSelf !== "boolean") throw Error("缺少本人标记");
  return {
    me: p.isSelf,
    name: p.name,
    number: p.nameId,
    species: p.species,
    weapon: { ...asset(w), sub: asset(w.sub), special: asset(w.special) },
    disconnected: p.disconnect,
    kill_or_assist: p.kills,
    assist: p.assists,
    death: p.deaths,
    special: p.specials,
    inked: p.paint,
    signal: p.noroshiTry,
    gears: {
      head: equipment(p.headGear),
      clothing: equipment(p.clothingGear),
      shoes: equipment(p.shoesGear),
    },
    nameplate: {
      background: { id: obj(p.nameplateBackground).splatnetId },
      badges: [1, 2, 3].map((i) => ({
        id: obj(p["nameplateBadge" + i]).splatnetId,
      })),
    },
  };
}

function team(raw: unknown) {
  const t = obj(raw);
  if (
    typeof t.isMyTeam !== "boolean" ||
    !Array.isArray(t.players) ||
    !t.players.length ||
    t.players.length > 8
  )
    throw Error("无法识别队伍成员");
  const ratio = t.paintRatio;
  if (
    ratio != null &&
    (typeof ratio !== "number" || !(ratio >= 0 && ratio <= 1))
  )
    throw Error("涂地比例异常");
  if (
    t.score != null &&
    (typeof t.score !== "number" || !(t.score >= 0 && t.score <= 100))
  )
    throw Error("规则计数异常");
  return {
    ours: t.isMyTeam,
    players: t.players.map(member),
    percent: ratio == null ? undefined : ratio * 100,
    score: t.score,
    theme: t.festTeamName,
    role: tricolorRole(t.tricolorRole),
    color: str(t.color).replace(/^(#[a-f0-9]{6})ff$/i, "$1"),
    streak: t.festStreakWinCount,
  };
}

const multipliers = new Map([
  ["DECUPLE", "10x"],
  ["DRAGON", "100x"],
  ["DOUBLE_DRAGON", "333x"],
]);
const clashes = new Map([
  ["CONCH_SHELL_SCRAMBLE", "1x"],
  ["CONCH_SHELL_SCRAMBLE_10", "10x"],
  ["CONCH_SHELL_SCRAMBLE_33", "33x"],
]);

async function convert(node: Fields, account: string) {
  const id = str(node.id),
    start = Date.parse(str(node.playedTime)),
    duration = node.duration;
  if (
    !id ||
    !Number.isFinite(start) ||
    start < 0 ||
    typeof duration !== "number" ||
    !Number.isSafeInteger(duration) ||
    duration < 0
  )
    throw Error("对局编号、时间或局时无效");
  const queue = lobby(node);
  const teams = Array.isArray(node.teams) ? node.teams.map(team) : [];
  const own = teams.filter((t) => t.ours),
    others = teams.filter((t) => !t.ours);
  if (own.length !== 1 || ![1, 2].includes(others.length))
    throw Error("队伍数量异常");
  const me = own[0].players.filter((p) => p.me);
  if (me.length !== 1 || others.some((t) => t.players.some((p) => p.me)))
    throw Error("无法唯一确定本人");
  const rule = teams.length === 3 ? "tricolor" : rules.get(str(node.vsRule));
  const result = results.get(str(node.judgement));
  if (!rule || !result) throw Error("无法识别规则或赛果");
  const match = str(node.splatnetId);
  const uuid =
    /^\d{8}T\d{6}_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(match) &&
    crypto.subtle
      ? await uploadId(match)
      : undefined;
  const ko = node.knockout,
    multiplier = str(node.splatfestCloutMultiplier);
  const fields: Fields = {};
  [own[0], ...others].forEach((t, i) => {
    const prefix = ["our", "their", "third"][i] + "_team_";
    for (const k of [
      "members",
      "percent",
      "count",
      "theme",
      "role",
      "color",
      "win_streak",
    ] as const) {
      fields[prefix + k] =
        k === "members"
          ? t.players
          : k === "count"
            ? t.score
            : k === "win_streak"
              ? t.streak
              : t[k];
    }
  });
  const parsed = parseStatInk([
    {
      ...me[0],
      ...fields,
      id,
      user: { id: account },
      uuid,
      lobby: { key: queue },
      rule: { key: rule },
      result,
      stage: asset(node.vsStage),
      start_at: { time: start / 1000 },
      end_at: { time: start / 1000 + duration },
      knockout:
        ko === "NEITHER"
          ? false
          : ko === "WIN" || ko === "LOSE"
            ? true
            : undefined,
      user_agent: {
        name: node.uploaderAgentName,
        version: node.uploaderAgentVersion,
      },
      created_at: { time: Date.parse(str(node.uploadedAt)) / 1000 },
      rank_exp_change: node.anarchyPointChange,
      x_power_after: queue === "xmatch" ? node.power : undefined,
      bankara_power_after: queue === "bankara_open" ? node.power : undefined,
      event_power: queue === "event" ? node.power : undefined,
      fest_power: node.vsMode === "FEST" ? node.power : undefined,
      fest_dragon: multipliers.get(multiplier),
      conch_clash: clashes.get(multiplier),
      clout_change: node.splatfestCloutContribution,
    },
  ]);
  const row = parsed.rows[0];
  if (!row) throw Error(parsed.errors[0].replace(/^第 1 条 · /, ""));
  row.source = "Splashcat";
  row.duration = duration;
  row.extra = { 原始结果: str(node.judgement) };
  if (uuid) row.extra["上传编号"] = uuid;
  if (str(node.dataType)) row.extra["结算格式"] = str(node.dataType);
  if (str(node.anarchyRank))
    row.extra["段位快照"] =
      str(node.anarchyRank) + (node.anarchySPlusNumber ?? "");
  if (Number.isSafeInteger(node.anarchyPoints))
    row.extra["段位分快照"] = String(node.anarchyPoints);
  return row;
}

export type SplashRange = "recent" | "incremental" | "history";
export type SplashCursor = {
  username: string;
  account: string;
  before: string;
};
export type SplashOptions = {
  username: string;
  range: SplashRange;
  cursor?: SplashCursor;
  battles: Battle[];
  get: (path: string) => Promise<unknown>;
  progress?: (msg: string) => void;
  signal?: AbortSignal;
};
const pageLimit = 10;
export async function readSplashcat({
  username: input,
  range,
  cursor,
  battles,
  get,
  progress,
  signal,
}: SplashOptions) {
  const username = splashUser(input);
  if (cursor && (cursor.username !== username || range !== "history"))
    throw Error("续传账号或读取范围不符。");
  let before = cursor?.before ?? null,
    account = cursor?.account ?? "";
  const seen = new Set<string>(),
    cursors = new Set<string>(),
    known = new Set<string>();
  for (const b of battles) {
    if (b.source === "Splashcat")
      known.add(JSON.stringify([b.source, b.account, b.sourceId]));
    for (const key of linked(b)) known.add(key);
  }
  if (before) cursors.add(before);
  const parsed: Parsed = { rows: [], errors: [] };
  let total = 0,
    pages = 0,
    light = 0,
    stop = "";
  for (; pages < pageLimit;) {
    signal?.throwIfAborted();
    progress?.(msg("正在读取第 {0} 页 · 已核对 {1} 场", pages + 1, seen.size));
    let response: Fields;
    try {
      response = obj(await get(splashPath(username, before)));
      signal?.throwIfAborted();
      if (
        Array.isArray(response.errors) &&
        response.errors.length &&
        response.errors.every((e) => {
          const path = obj(e).path;
          return (
            Array.isArray(path) &&
            path.some((k) =>
              /^(headGear|clothingGear|shoesGear|nameplateBackground|nameplateBadge[123])$/.test(
                k,
              ),
            )
          );
        })
      ) {
        response = obj(await get(splashPath(username, before, false)));
        light++;
      }
      signal?.throwIfAborted();
      if (
        response.errors != null &&
        (!Array.isArray(response.errors) || response.errors.length)
      )
        throw Error("站点未能返回完整结算。");
    } catch (e) {
      signal?.throwIfAborted();
      if (!pages) throw e;
      stop = msg("第 {0} 页读取中断，已保留前面记录", pages + 1);
      break;
    }
    const user = obj(obj(response.data).userByUsername);
    if (!str(user.id))
      throw Error("未找到 Splashcat 用户，请核对用户名和大小写。");
    if (user.username !== username || (account && user.id !== account))
      throw Error("Splashcat 账号不一致，已停止读取。");
    account = str(user.id);
    const list = obj(user.battles),
      page = obj(list.pageInfo),
      edges = list.edges;
    if (
      !Array.isArray(edges) ||
      edges.length > 10 ||
      typeof page.hasPreviousPage !== "boolean" ||
      typeof list.totalCount !== "number" ||
      !Number.isSafeInteger(list.totalCount) ||
      list.totalCount < edges.length
    )
      throw Error("无法识别 Splashcat 分页数据。");
    total = list.totalCount;
    const next = page.hasPreviousPage ? str(page.startCursor) : null;
    if (next !== null) {
      if (!next || next === before || cursors.has(next) || !edges.length)
        throw Error("分页没有前进，请重新读取。");
      splashPath(username, next);
      cursors.add(next);
    }
    let allKnown = true;
    const previous = seen.size;
    for (const [index, edge] of [...edges].reverse().entries()) {
      const node = obj(obj(edge).node),
        id = str(node.id);
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      if (!known.has(JSON.stringify(["Splashcat", account, id])))
        allKnown = false;
      try {
        parsed.rows.push(await convert(node, account));
      } catch (e) {
        parsed.errors.push(
          msg(
            "第 {0} 页第 {1} 场 · {2}",
            pages + 1,
            index + 1,
            uiLabel(e instanceof Error ? e.message : "结算无效"),
          ),
        );
      }
    }
    if (edges.length && seen.size === previous && !parsed.errors.length)
      throw Error("连续页内容重复，已停止读取。");
    pages++;
    before = next;
    if (!before) {
      stop = "已到末页";
      break;
    }
    if (range === "recent") {
      stop = "最近一页";
      break;
    }
    if (range === "incremental" && allKnown) {
      stop = "已读到整页已入库记录";
      break;
    }
  }
  signal?.throwIfAborted();
  const resume =
    range === "history" && before ? { username, account, before } : undefined;
  const status = [
    msg("读取 {0} 页 · {1} / {2} 场", pages, seen.size, total),
    uiLabel(stop || "已达本批上限"),
    light ? msg("有 {0} 页未能读取装备与名牌", light) : "",
    resume ? msg("可续传") : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return { parsed, status, name: "Splashcat @" + username, resume };
}

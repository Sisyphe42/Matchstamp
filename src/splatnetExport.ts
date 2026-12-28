import { parseStatInk, type Parsed } from "./importer";

// s3si.ts FileExporter, v0.6.2. Its VS envelope wraps a VsInfo, not
// the stat.ink upload body. Only project the fields used by the archive.
type Fields = Record<string, unknown>;
function object(x: unknown): Fields {
  return x && typeof x === "object" && !Array.isArray(x) ? (x as Fields) : {};
}

export function isSplatNet(input: unknown) {
  const first = object(Array.isArray(input) ? input[0] : input);
  return first.type === "VS" || typeof first.s3siVersion === "string";
}

function decode(x: unknown) {
  if (typeof x !== "string" || x.length > 512) return "";
  try {
    return atob(x);
  } catch {
    return "";
  }
}

export const rules = new Map([
  ["TURF_WAR", "nawabari"],
  ["TRI_COLOR", "tricolor"],
  ["AREA", "area"],
  ["LOFT", "yagura"],
  ["GOAL", "hoko"],
  ["CLAM", "asari"],
]);
export const results = new Map([
  ["WIN", "win"],
  ["LOSE", "lose"],
  ["DEEMED_LOSE", "lose"],
  ["EXEMPTED_LOSE", "exempted_lose"],
  ["DRAW", "draw"],
]);

function lobby(d: Fields) {
  const vs = object(d.vsMode);
  switch (vs.mode) {
    case "REGULAR":
      return "regular";
    case "PRIVATE":
      return "private";
    case "X_MATCH":
      return "xmatch";
    case "LEAGUE":
      return "event";
    case "BANKARA": {
      const mode = object(d.bankaraMatch).mode;
      if (mode === "OPEN") return "bankara_open";
      if (mode === "CHALLENGE") return "bankara_challenge";
      break;
    }
    case "FEST": {
      const id = decode(vs.id);
      if (id === "VsMode-7") return "splatfest_challenge";
      if (id === "VsMode-6" || id === "VsMode-8") return "splatfest_open";
    }
  }
  throw Error("无法识别 SplatNet 3 比赛队列");
}

function label(raw: unknown) {
  const { name } = object(raw);
  if (typeof name !== "string" || !name.trim())
    throw Error("缺少场地或武器名称");
  // Preserve the export language. The parser falls back to key when
  // translations are absent. Don't save this label as a stat.ink key.
  return { key: name.trim() };
}

function formatColor(raw: unknown): string | undefined {
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  const c = object(raw);
  if (
    typeof c.r === "number" &&
    typeof c.g === "number" &&
    typeof c.b === "number" &&
    [c.r, c.g, c.b].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
  ) {
    const hex = (v: number) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, "0");
    return "#" + hex(c.r) + hex(c.g) + hex(c.b);
  }
}

export function tricolorRole(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return;
  const upper = raw.trim().toUpperCase();
  if (upper === "ATTACK" || upper === "ATTACK1" || upper === "ATTACK2" || upper === "ATTACKER")
    return "attacker";
  if (upper === "DEFENSE" || upper === "DEFENDER") return "defender";
  return raw.trim().toLowerCase();
}

function validPower(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0
    ? raw
    : undefined;
}

function gearPiece(raw: unknown) {
  const g = object(raw);
  const primary = object(g.primaryGearPower).name;
  if (typeof primary !== "string" || !primary.trim()) return;
  const subs = Array.isArray(g.additionalGearPowers)
    ? g.additionalGearPowers
        .map((a) => object(a).name)
        .filter((n): n is string => typeof n === "string" && !!n.trim())
        .map((n) => ({ key: n.trim() }))
    : [];
  const brand = object(g.brand).name;
  return {
    ...(typeof g.name === "string" && g.name.trim()
      ? { gear: { key: g.name.trim() } }
      : {}),
    ...(typeof brand === "string" && brand.trim()
      ? { brand: { key: brand.trim() } }
      : {}),
    primary_ability: { key: primary.trim() },
    ...(subs.length ? { secondary_abilities: subs } : {}),
  };
}

function decodeResourceId(raw: unknown, prefix: string): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return;
  if (/^\d+$/.test(raw.trim())) return raw.trim();
  const decoded = decode(raw.trim());
  const text = decoded || raw.trim();
  const re = new RegExp(`^${prefix}-(.+)$`);
  const m = text.match(re);
  return m ? m[1].trim() : text;
}

export function parseSplatNetNameplate(raw: unknown) {
  const np = object(raw);
  const bgObj = object(np.background);
  const background = decodeResourceId(bgObj.id, "NameplateBackground");
  const textColor = formatColor(bgObj.textColor);
  const badges = Array.isArray(np.badges)
    ? np.badges
        .slice(0, 3)
        .map((b) =>
          b == null ? null : (decodeResourceId(object(b).id, "Badge") ?? null),
        )
    : undefined;
  const hasBadges = Boolean(badges?.some((b) => b != null));
  if (!background && !textColor && !hasBadges) return undefined;
  return {
    ...(background ? { background } : {}),
    ...(textColor ? { textColor } : {}),
    ...(hasBadges && badges ? { badges } : {}),
  };
}

function player(raw: unknown) {
  const p = object(raw),
    r = object(p.result);
  if (typeof p.isMyself !== "boolean") throw Error("缺少本人标记");
  // s3si uses a null result for a disconnected player. Missing data
  // must not turn into either a disconnect or a verified full roster.
  if (
    p.result !== null &&
    [r.kill, r.assist, r.death, r.special].some((v) => typeof v !== "number")
  )
    throw Error("缺少选手结算数据");
  const head = gearPiece(p.headGear),
    clothing = gearPiece(p.clothingGear),
    shoes = gearPiece(p.shoesGear);
  const gears =
    head || clothing || shoes
      ? {
          ...(head ? { head } : {}),
          ...(clothing ? { clothing } : {}),
          ...(shoes ? { shoes } : {}),
        }
      : undefined;
  const wObj = object(p.weapon);
  const subName = object(wObj.subWeapon).name;
  const spName = object(wObj.specialWeapon).name;
  const nameplate = parseSplatNetNameplate(p.nameplate);
  return {
    name: p.name,
    me: p.isMyself,
    weapon: label(p.weapon),
    ...(typeof subName === "string" && subName.trim()
      ? { sub_weapon: subName.trim() }
      : {}),
    ...(typeof spName === "string" && spName.trim()
      ? { special_weapon: spName.trim() }
      : {}),
    disconnected: p.result === null,
    inked: p.paint,
    species: p.species,
    signal: r.noroshiTry,
    kill_or_assist: r.kill,
    assist: r.assist,
    death: r.death,
    special: r.special,
    ...(typeof p.nameId === "string" && p.nameId.trim()
      ? { number: p.nameId.trim() }
      : {}),
    ...(typeof p.byname === "string" && p.byname.trim()
      ? { splashtag_title: p.byname.trim() }
      : {}),
    ...(typeof p.crown === "string" && p.crown.trim()
      ? { crown_type: p.crown.trim() }
      : p.crown === true
        ? { crown: true }
        : {}),
    ...(nameplate ? { nameplate } : {}),
    ...(gears ? { gears } : {}),
  };
}

function team(raw: unknown) {
  const t = object(raw);
  const { players, result } = t;
  if (!Array.isArray(players) || !players.length || players.length > 8)
    throw Error("队伍成员列表格式错误");
  const { paintRatio, score } = object(result);
  if (
    paintRatio != null &&
    (typeof paintRatio !== "number" || !(paintRatio >= 0 && paintRatio <= 1))
  )
    throw Error("涂地比例异常");
  if (
    score != null &&
    (typeof score !== "number" || !(score >= 0 && score <= 100))
  )
    throw Error("规则计数异常");
  return {
    players: players.map(player),
    score,
    percent: paintRatio == null ? undefined : paintRatio * 100,
    theme:
      typeof t.festTeamName === "string" && t.festTeamName.trim()
        ? t.festTeamName.trim()
        : undefined,
    role: tricolorRole(t.tricolorRole),
    color: formatColor(t.color),
    streak:
      typeof t.festStreakWinCount === "number" &&
      Number.isSafeInteger(t.festStreakWinCount) &&
      t.festStreakWinCount >= 0
        ? t.festStreakWinCount
        : undefined,
  };
}

// Reproduce s3si.ts gameId (src/utils.ts, BATTLE_NAMESPACE) for cross-source
// suggestions only. UUIDv5 is an identifier, never proof of account ownership.
export async function uploadId(name: string) {
  const namespace = "b3a2dbf52c094792b78c00b548b70aeb";
  const data = new TextEncoder().encode(name);
  const bytes = new Uint8Array(16 + data.length);
  for (let i = 0; i < 16; i++)
    bytes[i] = parseInt(namespace.slice(2 * i, 2 * i + 2), 16);
  bytes.set(data, 16);
  const hash = new Uint8Array(
    await crypto.subtle.digest("SHA-1", bytes),
    0,
    16,
  );
  hash[6] = (hash[6] & 15) | 80;
  hash[8] = (hash[8] & 63) | 128;
  return Array.from(
    hash,
    (b, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0"),
  ).join("");
}

async function convert(raw: unknown) {
  const file = object(raw),
    data = object(file.data);
  if (file.type !== "VS" || data.type !== "VsInfo")
    throw Error("只支持 s3si.ts 的 VS 对战文件");
  const d = object(data.detail);
  // The same battle may appear under multiple history lists. Follow
  // s3si.ts utils.ts gameId and ignore the list name for identity.
  const id =
    /^VsHistoryDetail-([a-z0-9-]+):\w+:(\d{8}T\d{6}_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(
      decode(d.id),
    );
  if (!id) throw Error("无法识别 SplatNet 3 账号与对局 ID");
  const { playedTime, duration, knockout } = d;
  if (
    typeof playedTime !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(
      playedTime,
    ) ||
    !Number.isFinite(Date.parse(playedTime)) ||
    typeof duration !== "number" ||
    !Number.isSafeInteger(duration) ||
    duration < 0
  )
    throw Error("开局时间或时长无效");
  const start = Math.floor(Date.parse(playedTime) / 1000);
  const rawRule = object(d.vsRule).rule;
  const rule =
    decode(object(d.vsMode).id) === "VsMode-8"
      ? "tricolor"
      : typeof rawRule === "string" && rules.get(rawRule);
  const result = typeof d.judgement === "string" && results.get(d.judgement);
  if (!rule || !result) throw Error("无法识别 SplatNet 3 规则或赛果");
  if (!Array.isArray(d.otherTeams) || ![1, 2].includes(d.otherTeams.length))
    throw Error("无法识别对方队伍");
  const ours = team(d.myTeam),
    others = d.otherTeams.map(team);
  const me = ours.players.filter((p) => p.me);
  if (me.length !== 1 || others.some((t) => t.players.some((p) => p.me)))
    throw Error("无法唯一确定己方本人");
  const [theirs, third] = others;
  const awards = Array.isArray(d.awards)
    ? d.awards
        .map((a) => object(a).name)
        .filter((n): n is string => typeof n === "string" && !!n.trim())
        .map((n) => n.trim())
    : undefined;
  const xMatch = object(d.xMatch),
    bankaraMatch = object(d.bankaraMatch),
    leagueMatch = object(d.leagueMatch),
    festMatch = object(d.festMatch);
  const xPower = validPower(xMatch.lastXPower);
  const bankaraPower = validPower(object(bankaraMatch.bankaraPower).power);
  const earnedUdemaePoint =
    typeof bankaraMatch.earnedUdemaePoint === "number" &&
    Number.isSafeInteger(bankaraMatch.earnedUdemaePoint)
      ? bankaraMatch.earnedUdemaePoint
      : undefined;
  const eventPower = validPower(leagueMatch.myLeaguePower);
  const festPower = validPower(festMatch.myFestPower);
  const progress = object(data.challengeProgress);
  const challenge = object(data.bankaraMatchChallenge);
  const powerBefore = object(data.powerBefore);
  const finished = progress.index === 0;
  const measurement = object(object(data.groupInfo).xMatchMeasurement);
  const parsed = parseStatInk([
    {
      ...me[0],
      id: "splatnet:" + id[2],
      user: { id: "splatnet:" + id[1] },
      rule: { key: rule },
      lobby: { key: lobby(d) },
      stage: label(d.vsStage),
      result,
      start_at: { time: start },
      end_at: { time: start + duration },
      knockout:
        knockout === "NEITHER"
          ? false
          : knockout === "WIN" || knockout === "LOSE"
            ? true
            : undefined,
      our_team_members: ours.players,
      their_team_members: theirs.players,
      third_team_members: third?.players,
      our_team_percent: ours.percent,
      their_team_percent: theirs.percent,
      third_team_percent: third?.percent,
      rank_before: object(data.listNode).udemae,
      rank_after: finished ? challenge.udemaeAfter : undefined,
      rank_up_battle: challenge.isPromo,
      challenge_win: progress.winCount,
      challenge_lose: progress.loseCount,
      bankara_power_before: validPower(powerBefore.bankaraPower),
      series_weapon_power_before: validPower(powerBefore.seriesWeaponPower),
      series_weapon_power_after: validPower(bankaraMatch.weaponPower),
      clout_change: festMatch.contribution,
      x_power_after: finished ? validPower(measurement.xPowerAfter) : undefined,
      our_team_count: ours.score,
      their_team_count: theirs.score,
      ...(awards?.length ? { medals: awards } : {}),
      ...(xPower !== undefined ? { x_power_before: xPower } : {}),
      ...(bankaraPower !== undefined
        ? { bankara_power_after: bankaraPower }
        : {}),
      rank_exp_change: finished
        ? (challenge.earnedUdemaePoint ?? earnedUdemaePoint)
        : earnedUdemaePoint,
      ...(eventPower !== undefined ? { event_power: eventPower } : {}),
      ...(festPower !== undefined ? { fest_power: festPower } : {}),
      ...(ours.theme ? { our_team_theme: ours.theme } : {}),
      ...(ours.role ? { our_team_role: ours.role } : {}),
      ...(ours.color ? { our_team_color: ours.color } : {}),
      ...(ours.streak !== undefined
        ? { our_team_win_streak: ours.streak }
        : {}),
      ...(theirs.theme ? { their_team_theme: theirs.theme } : {}),
      ...(theirs.role ? { their_team_role: theirs.role } : {}),
      ...(theirs.color ? { their_team_color: theirs.color } : {}),
      ...(theirs.streak !== undefined
        ? { their_team_win_streak: theirs.streak }
        : {}),
      ...(third?.theme ? { third_team_theme: third.theme } : {}),
      ...(third?.role ? { third_team_role: third.role } : {}),
      ...(third?.color ? { third_team_color: third.color } : {}),
      ...(third?.streak !== undefined
        ? { third_team_win_streak: third.streak }
        : {}),
    },
  ]);
  const row = parsed.rows[0];
  if (!row) throw Error(parsed.errors[0].replace(/^第 1 条 · /, ""));
  row.source = "SplatNet 3";
  row.extra = { 原始结果: String(d.judgement) };
  if (
    file.origin === "s3s" ||
    file.origin === "nxapi" ||
    file.origin === "Splashcat"
  )
    row.extra["导出工具"] = file.origin;
  if (crypto.subtle) row.extra["上传编号"] = await uploadId(id[2]);
  return row;
}

export async function parseSplatNet(input: unknown): Promise<Parsed> {
  const parsed: Parsed = { rows: [], errors: [] };
  const items = Array.isArray(input) ? input : [input];
  if (!items.length) parsed.errors.push("没有 s3si.ts 对战记录");
  for (const [i, item] of items.entries()) {
    try {
      parsed.rows.push(await convert(item));
    } catch (e) {
      parsed.errors.push(
        "第 " +
          (i + 1) +
          " 条 · " +
          (e instanceof Error ? e.message : "文件格式错误"),
      );
    }
  }
  return parsed;
}

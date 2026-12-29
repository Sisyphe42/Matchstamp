import type {
  Battle,
  CloudFields,
  GearPiece,
  Nameplate,
  Player,
  Profile,
  Revision,
  TeamMeta,
} from "./model";

type Fields = Record<string, unknown>;
const obj = (x: unknown): Fields =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Fields) : {};
const text = (x: unknown) => (typeof x === "string" ? x.trim() : "");
const key = (x: unknown) => text(obj(x).key);
const ident = (x: unknown) =>
  typeof x === "number" && Number.isSafeInteger(x) ? String(x) : text(x);
const number = (x: unknown) =>
  typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined;
function amount(x: unknown, label: string) {
  if (x == null) return;
  if (number(x) === undefined || !Number.isSafeInteger(x))
    throw Error(label + "应为非负整数");
  return x as number;
}
function readable(x: unknown) {
  const n = obj(obj(x).name);
  return (
    text(n.zh_CN) || text(n.zh_TW) || text(n.en_US) || text(n.ja_JP) || key(x)
  );
}
export function cloudFields(d: Fields): CloudFields {
  const agent = obj(d.user_agent);
  const created = number(obj(d.created_at).time);
  const rawLink = text(d.link_url);
  let sourceLink: string | undefined;
  if (rawLink) {
    try {
      const url = new URL(rawLink);
      if (
        ["https:", "http:"].includes(url.protocol) &&
        !url.username &&
        !url.password
      )
        sourceLink = url.origin + url.pathname;
    } catch {
      /* Unusable links do not invalidate the settlement. */
    }
  }
  return {
    sourceAgent:
      [text(agent.name), text(agent.version)].filter(Boolean).join(" ") ||
      undefined,
    sourceCreated:
      created != null && created < 8.64e12
        ? Math.round(created * 1000)
        : undefined,
    sourcePeriod: amount(obj(d.period).period, "轮换编号"),
    stageKey: key(d.stage) || key(d.big_stage) || undefined,
    sourceNote: text(d.note) || undefined,
    sourceLink,
    automated: typeof d.automated === "boolean" ? d.automated : undefined,
  };
}
const uid = () => crypto.randomUUID();
const same = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);
function stats(d: Fields) {
  const assists = amount(d.assist, "助攻"),
    totalKills = amount(d.kill_or_assist, "击倒合计");
  let kills = amount(d.kill, "纯击倒");
  if (totalKills !== undefined && assists !== undefined) {
    if (
      totalKills < assists ||
      (kills !== undefined && kills + assists !== totalKills)
    )
      throw Error("纯击倒、助攻与合计冲突");
    kills = totalKills - assists;
  }
  return {
    kills,
    assists,
    totalKills,
    deaths: amount(d.death, "阵亡"),
    specials: amount(d.special, "特殊武器次数"),
    ink: amount(d.inked, "涂地量"),
  };
}
function parseGear(raw: unknown): GearPiece[] | undefined {
  const g = obj(raw);
  const slots = ["head", "clothing", "shoes"] as const;
  const list: GearPiece[] = [];
  for (const slot of slots) {
    const piece = obj(slot === "head" ? (g.headgear ?? g.head) : g[slot]);
    const main = readable(piece.primary_ability) || text(piece.primary_ability);
    if (!main) continue;
    const name = readable(piece.gear) || text(piece.name);
    const brand = readable(piece.brand) || text(piece.brand);
    const subs = Array.isArray(piece.secondary_abilities)
      ? piece.secondary_abilities
          .map((a) => readable(a) || text(a))
          .filter(Boolean)
      : [];
    const entry: GearPiece = { slot, main };
    if (name) entry.name = name;
    if (brand) entry.brand = brand;
    if (subs.length) entry.subs = subs;
    list.push(entry);
  }
  return list.length ? list : undefined;
}
export function parseNameplate(
  rawNameplate: unknown,
  rawBadges?: unknown,
): Nameplate | undefined {
  const np = obj(rawNameplate);
  const bg =
    text(np.background) ||
    key(np.background) ||
    ident(obj(np.background).id) ||
    text(obj(np.background).key);
  const textColor =
    text(np.textColor) || text(np.text_color) || text(obj(np.colors).text);
  const badgeSource = Array.isArray(np.badges)
    ? np.badges
    : Array.isArray(rawBadges)
      ? rawBadges
      : undefined;
  const badges = badgeSource
    ? badgeSource.slice(0, 3).map((b) => {
        if (b == null) return null;
        if (typeof b === "string") return b.trim() || null;
        const o = obj(b);
        return ident(o.id) || text(o.key) || text(o.name) || null;
      })
    : undefined;
  const hasBadges = Boolean(badges?.some((b) => b != null));
  if (!bg && !textColor && !hasBadges) return undefined;
  return {
    ...(bg ? { background: bg } : {}),
    ...(textColor ? { textColor } : {}),
    ...(hasBadges && badges ? { badges } : {}),
  };
}
function parseMedals(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return;
  const items = raw
    .map((m) => {
      if (typeof m === "string") return text(m);
      const o = obj(m);
      return (
        readable(o) ||
        text(o.name) ||
        text(o.canonical) ||
        readable(o.canonical)
      );
    })
    .filter(Boolean);
  const uniq = [...new Set(items)];
  return uniq.length ? uniq : undefined;
}
function formatRank(rawRank: unknown, rawSPlus: unknown): string | undefined {
  const k = key(rawRank) || text(rawRank);
  const r = readable(rawRank) || k;
  if (!r) return;
  const base = k || r;
  if (base.toLowerCase() === "s+") {
    if (
      typeof rawSPlus === "number" &&
      Number.isSafeInteger(rawSPlus) &&
      rawSPlus >= 0
    )
      return "S+" + rawSPlus;
    return "S+";
  }
  return /^[a-z][+-]?$/i.test(base) ? base.toUpperCase() : r;
}
function parsePower(d: Fields): {
  powerBefore?: number;
  powerAfter?: number;
  powerKind?: string;
} {
  const pairs: Array<[unknown, unknown, string]> = [
    [d.x_power_before, d.x_power_after, "X 战力"],
    [d.bankara_power_before, d.bankara_power_after, "蛮颓开放分"],
    [undefined, d.event_power, "活动战力"],
    [undefined, d.fest_power, "祭典战力"],
    [d.series_weapon_power_before, d.series_weapon_power_after, "武器战力"],
  ];
  for (const [rawBefore, rawAfter, kind] of pairs) {
    const before = number(rawBefore),
      after = number(rawAfter);
    if (before !== undefined || after !== undefined) {
      return {
        ...(before !== undefined ? { powerBefore: before } : {}),
        ...(after !== undefined ? { powerAfter: after } : {}),
        powerKind: kind,
      };
    }
  }
  return {};
}
function parseReplayCode(raw: unknown): string | undefined {
  const code = text(raw);
  if (code.length >= 4 && code.length <= 64 && !/[\u0000-\u001f]/.test(code))
    return code;
}
function parseTeamMeta(
  theme: unknown,
  role: unknown,
  color: unknown,
  streak: unknown,
): TeamMeta {
  const meta: TeamMeta = {};
  const name = text(theme) || readable(theme);
  const r = key(role) || text(role);
  const c = text(color);
  if (name) meta.name = name;
  if (r) meta.role = r;
  if (c) meta.color = c;
  if (typeof streak === "number" && Number.isSafeInteger(streak) && streak >= 0)
    meta.streak = streak;
  return meta;
}
function hasTeamMeta(t: TeamMeta) {
  return (
    t.name !== undefined ||
    t.role !== undefined ||
    t.color !== undefined ||
    t.streak !== undefined
  );
}
function team(raw: unknown): Player[] {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 8)
    throw Error("队伍成员列表格式错误");
  return raw.map((x) => {
    const p = obj(x);
    const tag = ident(p.number);
    const title = text(p.splashtag_title);
    const crown =
      text(p.crown_type) ||
      readable(p.crown_type) ||
      (typeof p.crown === "string"
        ? text(p.crown)
        : p.crown === true
          ? "crown"
          : "");
    const gear = parseGear(p.gears);
    const nameplate = parseNameplate(p.nameplate, p.badges);
    const wObj = obj(p.weapon);
    const sub = readable(wObj.sub) || text(p.sub_weapon) || text(p.sub);
    const special =
      readable(wObj.special) ||
      text(p.special_weapon) ||
      (typeof p.special === "string" ? text(p.special) : "");
    return {
      name: text(p.name),
      me: p.me === true,
      weapon: readable(p.weapon),
      ...(key(p.weapon) ? { weaponKey: key(p.weapon) } : {}),
      ...(sub ? { sub } : {}),
      ...(special ? { special } : {}),
      ...stats(p),
      teamRank: amount(p.rank_in_team, "队内排名"),
      signal: amount(p.signal, "信号"),
      species: key(p.species) || text(p.species) || undefined,
      disconnected:
        typeof p.disconnected === "boolean" ? p.disconnected : undefined,
      ...(tag ? { tag } : {}),
      ...(title ? { title } : {}),
      ...(crown ? { crown } : {}),
      ...(nameplate ? { nameplate } : {}),
      ...(gear ? { gear } : {}),
    };
  });
}

const pendingConfirmation = "待确认双队完整且无掉线";
export function validity(b: Battle, confirmed = true): string | undefined {
  if (b.mode === "tricolor" || (b.players?.length ?? 0) > 2) return "三队比赛";
  if (b.result === "other") return "非常规胜负或胜负未知";
  if (!b.lobby || !b.mode) return "缺少规则或队列";
  if (b.players?.some((t) => t.some((p) => p.disconnected))) return "存在掉线";
  if (
    b.players &&
    (b.players.length !== 2 || b.players.some((t) => t.length !== 4))
  )
    return "成员不齐";
  if (b.players?.some((t) => t.some((p) => p.disconnected === undefined)))
    return "成员状态未知";
  if (!confirmed) return pendingConfirmation;
}
function parseRow(raw: unknown): Battle {
  const d = obj(raw),
    sourceId = ident(d.id),
    account = ident(obj(d.user).id) || text(obj(d.user).screen_name);
  const lobby = key(d.lobby),
    mode = key(d.rule);
  if (
    !sourceId ||
    !account ||
    !lobby ||
    !mode ||
    !text(d.result) ||
    !("our_team_members" in d) ||
    !("their_team_members" in d)
  )
    throw Error("缺少 stat.ink 个人战绩字段或账号与对局 ID");
  const players = [team(d.our_team_members), team(d.their_team_members)],
    third = team(d.third_team_members);
  if (third.length) players.push(third);
  const start = number(obj(d.start_at).time),
    end = number(obj(d.end_at).time);
  const time =
    start !== undefined && start < 8.64e12 ? start * 1000 : undefined;
  const turf = mode === "nawabari" || mode === "tricolor";
  const extra: Record<string, string> = {};
  for (const [label, value] of Object.entries({
    上传编号: /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(
      text(d.uuid),
    )
      ? text(d.uuid).toLowerCase()
      : undefined,
    地图键: key(d.stage),
    武器键: key(d.weapon),
    原始结果: text(d.result),
    赛前段位: key(d.rank_before),
    赛后段位: key(d.rank_after),
    "X 赛前": d.x_power_before,
    "X 赛后": d.x_power_after,
    段位分变化: d.rank_exp_change,
    开放分: d.bankara_power_after,
    活动分: d.event_power,
    祭典分: d.fest_power,
  }))
    if ((typeof value === "string" && value) || typeof value === "number")
      extra[label] = String(value);
  const aliases = [d.stage, d.weapon]
    .flatMap((x) => [
      key(x),
      ...Object.values(obj(obj(x).name)),
      ...(Array.isArray(obj(x).aliases) ? (obj(x).aliases as unknown[]) : []),
    ])
    .map(text)
    .filter(Boolean);
  const medals = parseMedals(d.medals);
  const rankBefore = formatRank(d.rank_before, d.rank_before_s_plus);
  const rankAfter = formatRank(d.rank_after, d.rank_after_s_plus);
  const rankExpChange =
    typeof d.rank_exp_change === "number" &&
    Number.isSafeInteger(d.rank_exp_change)
      ? d.rank_exp_change
      : undefined;
  const rankUp =
    typeof d.rank_up_battle === "boolean" ? d.rank_up_battle : undefined;
  const power = parsePower(d);
  const replayCode = parseReplayCode(d.replay_code);
  const teamMetas: TeamMeta[] = [
    parseTeamMeta(
      d.our_team_theme,
      d.our_team_role,
      d.our_team_color,
      d.our_team_win_streak,
    ),
    parseTeamMeta(
      d.their_team_theme,
      d.their_team_role,
      d.their_team_color,
      d.their_team_win_streak,
    ),
  ];
  const thirdMeta = parseTeamMeta(
    d.third_team_theme,
    d.third_team_role,
    d.third_team_color,
    d.third_team_win_streak,
  );
  if (third.length || hasTeamMeta(thirdMeta)) teamMetas.push(thirdMeta);
  const teams = teamMetas.some(hasTeamMeta) ? teamMetas : undefined;

  const b: Battle = {
    id: uid(),
    source: "stat.ink",
    ...cloudFields(d),
    eventName: readable(d.event) || text(d.event) || undefined,
    eventKey: ident(obj(d.event).id) || key(d.event) || undefined,
    festDragon:
      key(d.fest_dragon) ||
      readable(d.fest_dragon) ||
      text(d.fest_dragon) ||
      undefined,
    conchClash:
      key(d.conch_clash) ||
      readable(d.conch_clash) ||
      text(d.conch_clash) ||
      undefined,
    ourTeamInk: amount(d.our_team_inked, "己方总涂地"),
    theirTeamInk: amount(d.their_team_inked, "对方总涂地"),
    thirdTeamInk: amount(d.third_team_inked, "第三队总涂地"),
    rankExpBefore: Number.isSafeInteger(d.rank_before_exp)
      ? (d.rank_before_exp as number)
      : undefined,
    rankExpAfter: Number.isSafeInteger(d.rank_after_exp)
      ? (d.rank_after_exp as number)
      : undefined,
    cashBefore: amount(d.cash_before, "赛前金钱"),
    cashAfter: amount(d.cash_after, "赛后金钱"),
    weaponKey: key(d.weapon) || undefined,
    sourceId,
    account,
    mode,
    lobby,
    players,
    time,
    duration:
      time !== undefined &&
      end !== undefined &&
      end > time / 1000 &&
      end < 8.64e12
        ? end - time / 1000
        : undefined,
    stage: readable(d.stage),
    weapon: readable(d.weapon),
    version: text(obj(d.game_version).tag),
    result: d.result === "win" || d.result === "lose" ? d.result : "other",
    ko: !turf && typeof d.knockout === "boolean" ? d.knockout : undefined,
    scoreUnit: turf ? "%" : "分",
    ours: number(turf ? d.our_team_percent : d.our_team_count),
    theirs: number(turf ? d.their_team_percent : d.their_team_count),
    ...stats(d),
    third: number(d.third_team_percent),
    signal: amount(d.signal, "结算数据"),
    teamRank: amount(d.rank_in_team, "结算数据"),
    levelBefore: amount(d.level_before, "结算数据"),
    levelAfter: amount(d.level_after, "结算数据"),
    challengeWins: amount(d.challenge_win, "结算数据"),
    challengeLosses: amount(d.challenge_lose, "结算数据"),
    cloutBefore: amount(d.clout_before, "结算数据"),
    cloutAfter: amount(d.clout_after, "结算数据"),
    cloutChange: Number.isSafeInteger(d.clout_change)
      ? (d.clout_change as number)
      : undefined,

    ...(medals ? { medals } : {}),
    ...(rankBefore ? { rankBefore } : {}),
    ...(rankAfter ? { rankAfter } : {}),
    ...(rankExpChange !== undefined ? { rankExpChange } : {}),
    ...(rankUp ? { rankUp } : {}),
    ...power,
    ...(replayCode ? { replayCode } : {}),
    ...(teams ? { teams } : {}),
    extra,
    aliases: [...new Set(aliases)],
  };
  b.issue = validity(b);
  return b;
}

export const template = {
  format: "ink-archive/manual-1",
  battles: [
    {
      id: "match-001",
      title: "第一次练习",
      time: "2026-01-02T20:00:00+08:00",
      duration: 300,
      lobby: "bankara_open",
      mode: "area",
      stage: "地图名",
      weapon: "武器名",
      version: "",
      result: "win",
      confirmed: true,
      ko: false,
      kills: 4,
      assists: 2,
      deaths: 3,
      specials: 2,
      ink: 870,
      ours: 80,
      theirs: 60,
    },
  ],
};
function manualRow(raw: unknown): Battle {
  const d = obj(raw),
    sourceId = ident(d.id);
  if (!sourceId || (!text(d.title) && !text(d.stage) && !text(d.weapon)))
    throw Error("需要唯一 id，并填写标题、地图或武器其中一项");
  const time = d.time ? Date.parse(text(d.time)) : undefined;
  if (time !== undefined && !Number.isFinite(time))
    throw Error("请用 ISO 日期格式填写时间");
  if (d.result != null && !["win", "lose", "other"].includes(text(d.result)))
    throw Error("result 应为 win、lose 或 other");
  if (d.ko != null && typeof d.ko !== "boolean")
    throw Error("ko 应为 true 或 false");
  for (const score of [d.ours, d.theirs]) {
    if (
      score != null &&
      (number(score) === undefined || (score as number) > 100)
    )
      throw Error("比分应为 0 至 100 的数字");
  }
  const turf = d.mode === "nawabari" || d.mode === "tricolor";
  const b: Battle = {
    id: uid(),
    source: "手录模板",
    sourceId,
    title: text(d.title),
    time,
    duration: amount(d.duration, "时长") || undefined,
    lobby: text(d.lobby),
    mode: text(d.mode),
    version: text(d.version),
    stage: text(d.stage),
    weapon: text(d.weapon),
    result: d.result === "win" || d.result === "lose" ? d.result : "other",
    ko: !turf && typeof d.ko === "boolean" ? d.ko : undefined,
    scoreUnit: turf ? "%" : "分",
    ours: number(d.ours),
    theirs: number(d.theirs),
    ...stats({
      kill: d.kills,
      kill_or_assist: d.totalKills,
      assist: d.assists,
      death: d.deaths,
      special: d.specials,
      inked: d.ink,
    }),
  };
  b.issue = validity(b, d.confirmed === true);
  return b;
}

export type Parsed = { rows: Battle[]; errors: string[] };
function parseList(input: unknown, parse: (v: unknown) => Battle): Parsed {
  const rows: Battle[] = [],
    errors: string[] = [];
  if (!Array.isArray(input) || !input.length)
    return { rows, errors: ["需要非空的个人战绩 JSON 数组或手录模板"] };
  for (const [i, raw] of input.entries()) {
    try {
      rows.push(parse(raw));
    } catch (e) {
      errors.push(
        "第 " +
          (i + 1) +
          " 条 · " +
          (e instanceof Error ? e.message : "格式未知"),
      );
    }
  }
  return { rows, errors };
}
export function parseStatInk(input: unknown) {
  return parseList(input, parseRow);
}
export function parseInput(input: unknown) {
  return obj(input).format === template.format
    ? parseList(obj(input).battles, manualRow)
    : parseStatInk(input);
}

const keyOf = (b: Battle) => JSON.stringify([b.source, b.account, b.sourceId]);
const missing = (v: unknown) => v == null || v === "";
const importKeys = [
  "sourceAgent",
  "sourceCreated",
  "sourcePeriod",
  "stageKey",
  "sourceNote",
  "sourceLink",
  "automated",
  "eventName",
  "eventKey",
  "festDragon",
  "conchClash",
  "ourTeamInk",
  "theirTeamInk",
  "thirdTeamInk",
  "rankExpBefore",
  "rankExpAfter",
  "cashBefore",
  "cashAfter",
  "weaponKey",

  "time",
  "duration",
  "stage",
  "weapon",
  "mode",
  "lobby",
  "result",
  "ko",
  "kills",
  "totalKills",
  "assists",
  "deaths",
  "specials",
  "ink",
  "ours",
  "theirs",
  "third",
  "signal",
  "teamRank",
  "levelBefore",
  "levelAfter",
  "challengeWins",
  "challengeLosses",
  "cloutBefore",
  "cloutAfter",
  "cloutChange",
  "scoreUnit",
  "version",
  "players",
  "medals",
  "rankBefore",
  "rankAfter",
  "rankExpChange",
  "rankUp",
  "powerBefore",
  "powerAfter",
  "powerKind",
  "replayCode",
  "teams",
] as const;
export type PlanItem = {
  type: "new" | "update" | "repeat" | "conflict" | "candidate";
  row: Battle;
  target?: Battle;
  fields?: string[];
  line: number;
};
export type Choice = "merge" | "separate";
function signature(b: Battle) {
  return b.time && b.stage && b.weapon && b.mode
    ? JSON.stringify([b.stage, b.weapon, b.mode])
    : "";
}
// Only fill unknown connection states or player enrichment fields if the two
// rosters otherwise agree, including team order and seat positions. Never
// infer identity by name.
function fillPlayers(
  current: Player[][],
  incoming: Player[][],
  allowDisconnect: boolean,
) {
  if (current.length !== incoming.length) return;
  const base = (p: Player) => {
    const {
      disconnected: _d,
      tag: _tag,
      title: _title,
      crown: _crown,
      gear: _gear,
      nameplate: _nameplate,
      species: _species,
      weaponKey: _weaponKey,
      teamRank: _rank,
      signal: _signal,
      sub: _sub,
      special: _special,
      ...rest
    } = p;
    return rest;
  };
  const next: Player[][] = [];
  for (const [t, team] of current.entries()) {
    if (team.length !== incoming[t].length) return;
    const players: Player[] = [];
    for (const [i, old] of team.entries()) {
      const fresh = incoming[t][i];
      if (!same(base(old), base(fresh))) return;
      if (allowDisconnect) {
        if (
          old.disconnected != null &&
          fresh.disconnected != null &&
          old.disconnected !== fresh.disconnected
        )
          return;
      } else if (old.disconnected !== fresh.disconnected) {
        return;
      }
      const merged: Player = {
        ...old,
        disconnected: allowDisconnect
          ? (old.disconnected ?? fresh.disconnected)
          : old.disconnected,
      };
      if (fresh.gear) {
        const gear = [...(old.gear ?? [])];
        for (const piece of fresh.gear) {
          const index = gear.findIndex((p) => p.slot === piece.slot);
          if (index < 0) gear.push(piece);
          else {
            const existing = gear[index];
            for (const key of Object.keys(piece) as (keyof GearPiece)[]) {
              if (
                existing[key] != null &&
                piece[key] != null &&
                !same(existing[key], piece[key])
              )
                return;
            }
            gear[index] = { ...piece, ...existing };
          }
        }
        merged.gear = gear.sort(
          (a, b) =>
            ["head", "clothing", "shoes"].indexOf(a.slot) -
            ["head", "clothing", "shoes"].indexOf(b.slot),
        );
      }
      for (const ext of [
        "tag",
        "title",
        "crown",
        "nameplate",
        "species",
        "weaponKey",
        "teamRank",
        "signal",
        "sub",
        "special",
      ] as const) {
        const ov = old[ext],
          fv = fresh[ext];
        if (ov != null && fv != null && !same(ov, fv)) return;
        if (ov == null && fv != null) Object.assign(merged, { [ext]: fv });
      }
      players.push(merged);
    }
    next.push(players);
  }
  return next;
}
function combine(old: Battle, row: Battle, merge: boolean) {
  const next = { ...old };
  const fields: string[] = [],
    conflicts: string[] = [];
  const manual = new Set(old.extra?.["手改字段"]?.split(","));
  for (const key of importKeys) {
    if (missing(row[key])) continue;
    if (missing(old[key])) {
      if (manual.has(key)) continue;
      Object.assign(next, { [key]: row[key] });
      fields.push(key);
    } else if (!same(old[key], row[key])) {
      const players =
        key === "players" &&
        old.players &&
        row.players &&
        !manual.has("players")
          ? fillPlayers(old.players, row.players, !merge)
          : undefined;
      if (!players) conflicts.push(key);
      else if (!same(old.players, players)) {
        next.players = players;
        fields.push(key);
      }
    }
  }
  if (
    (row.source === "stat.ink" || row.source === "Splashcat") &&
    !old.extra?.["上传编号"] &&
    row.extra?.["上传编号"]
  ) {
    next.extra = { ...old.extra, 上传编号: row.extra["上传编号"] };
    fields.push("extra");
  }
  if (merge) {
    next.extra = { ...row.extra, ...old.extra };
    next.aliases = Array.from(
      new Set([...(old.aliases ?? []), ...(row.aliases ?? [])]),
    );

    next.extra["关联来源"] = JSON.stringify([
      ...new Set([...linked(old), keyOf(row)]),
    ]);
  }
  if (
    next.kills != null &&
    next.totalKills != null &&
    next.assists != null &&
    next.kills + next.assists !== next.totalKills
  ) {
    conflicts.push("totalKills");
    // Never combine data from two different kill-count conventions.
    if (merge)
      for (const k of ["kills", "totalKills", "assists"] as const)
        next[k] = old[k];
  }
  if (fields.length && row.source !== old.source) {
    next.extra = { ...next.extra };
    for (const field of fields) next.extra["补全." + field] = row.source;
  }
  const confirmed =
    old.source === "手录模板" &&
    row.source === old.source &&
    old.issue === pendingConfirmation &&
    !row.issue &&
    !manual.has("issue");
  if (fields.length || merge || confirmed) {
    // Preserve an explicit local refusal of confirmation even when unrelated
    // missing fields are filled by a subsequent file.
    next.issue = validity(
      next,
      !old.issue || (!manual.has("issue") && !row.issue),
    );
    if (next.issue !== old.issue) fields.push("issue");
  }
  return { next, fields, conflicts };
}
export function linked(b: Pick<Battle, "extra">): string[] {
  try {
    const v = JSON.parse(b.extra?.["关联来源"] || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
// Battles from either provider may have been merged into manual records.
// Their linked identities must constrain subsequent imports in exactly the
// same way as primary source IDs.
type Identity = Pick<Battle, "source" | "account" | "extra">;
export function checkAccounts(existing: Identity[], rows: Identity[]) {
  for (const source of ["stat.ink", "SplatNet 3", "Splashcat"]) {
    const incoming = new Set(
      rows.filter((b) => b.source === source).map((b) => b.account),
    );
    if (!incoming.size) continue;
    if (incoming.size > 1)
      throw Error(
        "文件包含多个 " + source + " 账号，请按账号拆分并分别导入独立档案。",
      );
    const check = (id: unknown) => {
      if (typeof id !== "string" || !incoming.has(id))
        throw Error(
          source +
            " 账号与当前档案不一致。请先切换或创建独立档案，未写入任何记录。",
        );
    };
    for (const b of existing) {
      if (b.source === source) check(b.account);
      for (const key of linked(b)) {
        let identity: unknown;
        try {
          identity = JSON.parse(key);
        } catch {
          continue;
        }
        if (Array.isArray(identity) && identity[0] === source)
          check(identity[1]);
      }
    }
  }
}
export function planImport(existing: Battle[], rows: Battle[]): PlanItem[] {
  checkAccounts(existing, rows);
  const byId = new Map<string, Battle>(),
    byMatch = new Map<string, Battle[]>(),
    byUpload = new Map<string, Battle[]>(),
    splashUploads = new Map<string, Battle>();
  for (const b of existing) {
    if (b.sourceId) byId.set(keyOf(b), b);
    const links = linked(b);
    for (const k of links) byId.set(k, b);
    const upload = b.extra?.["上传编号"];
    if (upload) {
      if (
        b.source === "Splashcat" ||
        links.some((key) => key.startsWith('["Splashcat",'))
      )
        splashUploads.set(upload, b);
      if (!byUpload.has(upload)) byUpload.set(upload, []);
      byUpload.get(upload)!.push(b);
    }
    const sig = signature(b);
    if (sig) {
      if (!byMatch.has(sig)) byMatch.set(sig, []);
      byMatch.get(sig)!.push(b);
    }
  }
  const seen = new Map<string, Battle>();
  return rows.map((row, i) => {
    const k = keyOf(row),
      target = byId.get(k),
      line = i + 1;
    const upload = row.extra?.["上传编号"];
    if (row.source === "Splashcat" && upload) {
      const previous = splashUploads.get(upload);
      if (previous && !target && keyOf(previous) !== k)
        return {
          type: "conflict",
          target: previous,
          row,
          line,
          fields: ["sourceId"],
        };
      if (
        target?.source === "Splashcat" &&
        target.extra?.["上传编号"] &&
        target.extra["上传编号"] !== upload
      )
        return { type: "conflict", target, row, line, fields: ["extra"] };
      splashUploads.set(upload, target ?? row);
    }
    if (seen.has(k)) {
      const prev = seen.get(k)!;
      const fields = importKeys.filter((key) => !same(prev[key], row[key]));
      return {
        row,
        line,
        type: fields.length ? "conflict" : "repeat",
        fields,
        target: prev,
      };
    }
    seen.set(k, row);
    if (target) {
      if (linked(target).includes(k)) {
        const { fields } = combine(target, row, true);
        return {
          type: fields.length ? "update" : "repeat",
          fields,
          target,
          row,
          line,
        };
      }
      const { fields, conflicts } = combine(target, row, false);
      if (conflicts.length)
        return { type: "conflict", target, row, line, fields: conflicts };
      return {
        type: fields.length ? "update" : "repeat",
        target,
        row,
        line,
        fields,
      };
    }
    // The same game can have different localized names in the two exports.
    // Still require explicit confirmation, even when client UUIDs match.
    const matched = upload
      ? byUpload.get(upload)?.filter((b) => b.source !== row.source)
      : undefined;
    const candidates = matched?.length
      ? matched
      : byMatch
          .get(signature(row))
          ?.filter(
            (b) =>
              b.source !== row.source &&
              Math.abs(b.time! - row.time!) <= 60000 &&
              (!b.duration ||
                !row.duration ||
                Math.abs(b.duration - row.duration) <= 5),
          );
    if (candidates?.length) {
      const target = candidates.length === 1 ? candidates[0] : undefined;
      return {
        type: "candidate",
        row,
        target,
        line,
        fields: target ? combine(target, row, true).conflicts : [],
      };
    }
    return { type: "new", row, line };
  });
}
export function revision(
  profile: Profile,
  label: string,
  before?: Battle,
  after?: Battle,
  prefix = "",
) {
  profile.history.push({
    id: prefix + uid(),
    label,
    time: Date.now(),
    before,
    after,
  });
}

// Earlier rows in the same file may already have filled some of the fields.
export function planWrites(
  plan: PlanItem[],
  choices: Record<number, Choice>,
  current: (target: Battle) => Battle | undefined = (target) => target,
) {
  const latest = new Map<string, Battle>();
  const writes = new Map<PlanItem, { before?: Battle; after: Battle }>();
  for (const item of plan) {
    const { type, row, line, target } = item;
    if (
      type === "new" ||
      (type === "candidate" && choices[line] === "separate")
    ) {
      writes.set(item, { after: row });
    } else if (
      target &&
      (type === "update" || (type === "candidate" && choices[line] === "merge"))
    ) {
      const before = latest.get(target.id) ?? current(target);
      if (!before) continue;
      const { next } = combine(
        before,
        row,
        type === "candidate" || linked(before).includes(keyOf(row)),
      );
      latest.set(target.id, next);
      writes.set(item, { before, after: next });
    }
  }
  return writes;
}

export function commitImport(
  p: Profile,
  plan: PlanItem[],
  name: string,
  choices: Record<number, Choice>,
  message: string,
) {
  checkAccounts(
    [...p.battles, ...(p.coops ?? [])],
    plan.map((i) => i.row),
  );
  const batch = uid();
  const index = new Map(p.battles.map((b, i) => [b.id, i]));
  const writes = planWrites(plan, choices, (target) => {
    const ix = index.get(target.id);
    return ix === undefined ? undefined : p.battles[ix];
  });
  for (const [{ type }, { before, after }] of writes) {
    if (!before) {
      const added = { ...after, batch };
      p.battles.push(added);
      revision(p, "导入新增", undefined, added, batch + ":");
    } else {
      p.battles[index.get(before.id)!] = after;
      revision(
        p,
        type === "candidate" ? "确认合并" : "补全字段",
        before,
        after,
        batch + ":",
      );
    }
  }
  const count = writes.size;
  p.batches.unshift({ id: batch, time: Date.now(), name, count, message });
  return batch;
}
export function updateBattle(p: Profile, b: Battle, label = "手动修订") {
  const i = p.battles.findIndex((x) => x.id === b.id);
  if (i === -1) {
    p.battles.unshift(b);
    revision(p, "手录新增", undefined, b);
  } else {
    revision(p, label, p.battles[i], b);
    p.battles[i] = b;
  }
}
function revertExtra(current: Battle, before: Battle, after: Battle) {
  const extra = { ...current.extra };
  for (const key of Object.keys({ ...before.extra, ...after.extra })) {
    const previous = before.extra?.[key];
    const imported = after.extra?.[key];
    if (previous === imported) continue;
    if (key === "关联来源" && extra[key] !== imported) {
      // Later batches can add links or withdraw earlier ones independently.
      const added = new Set(linked(after));
      for (const link of linked(before)) added.delete(link);
      const remaining = linked(current).filter((link) => !added.has(link));
      if (remaining.length) extra[key] = JSON.stringify(remaining);
      else delete extra[key];
    } else if (extra[key] === imported) {
      if (previous === undefined) delete extra[key];
      else extra[key] = previous;
    }
  }
  return Object.keys(extra).length ? extra : undefined;
}
function revert(current: Battle, rev: Revision): Battle {
  const next = { ...current };
  if (!rev.after || !rev.before) return next;
  for (const k of Object.keys({
    ...rev.after,
    ...rev.before,
  }) as (keyof Battle)[]) {
    if (same(rev.before[k], rev.after[k])) continue;
    if (same(current[k], rev.after[k]))
      Object.assign(next, { [k]: rev.before[k] });
    else if (k === "extra")
      next.extra = revertExtra(current, rev.before, rev.after);
  }
  return next;
}
// A revision can outlive an import, and restoring it must not resurrect a
// withdrawn source ID or destroy unrelated annotations added afterwards.
export function restoreRevision(current: Battle, rev: Revision): Battle {
  const original = rev.before;
  if (!original || original.id !== current.id) return current;
  const detached = original.batch !== current.batch;
  return {
    ...original,
    id: current.id,
    batch: current.batch,
    account: current.account,
    source: current.source,
    sourceId: current.sourceId,
    issue: detached ? "来源已撤销，待确认" : original.issue,
    extra: detached ? current.extra : original.extra,
    notes: current.notes,
    tags: current.tags,
    favorite: current.favorite,
    session: current.session,
  };
}
export type UndoBatchItem = {
  battle: Battle;
  linked: boolean;
} & (
  | { action: "remove"; after?: undefined }
  | { action: "keep" | "revert" | "unchanged"; after: Battle }
);

// A batch can touch the same battle more than once. Replay its changes
// backwards before classifying the final effect on that battle.
function planBatchUndo(p: Profile, batch: string) {
  const record = p.batches.find((b) => b.id === batch);
  if (!record || record.message?.startsWith("已撤销")) return;
  const revisions = new Map<string, Revision[]>();
  for (const r of p.history) {
    if (!r.after || !r.id.startsWith(batch + ":")) continue;
    const previous = revisions.get(r.after.id);
    if (previous) previous.push(r);
    else revisions.set(r.after.id, [r]);
  }
  const linkedIds = new Set([
    ...p.media.flatMap((m) => m.links.map((l) => l.battleId)),
    ...(p.aiReviews ?? [])
      .filter((r) => r.target === "battle")
      .map((r) => r.targetId),
  ]);
  const changes = new Map<string, UndoBatchItem>();
  for (const battle of p.battles) {
    const history = revisions.get(battle.id);
    if (!history) continue;
    const linked = linkedIds.has(battle.id);
    let after = battle;
    let added = false;
    for (const r of history.reverse()) {
      if (r.before) {
        after = revert(after, r);
        continue;
      }
      if (!linked && same(after, r.after)) {
        changes.set(battle.id, { battle, linked, action: "remove" });
        break;
      }
      added = true;
      after = {
        ...after,
        sourceId: undefined,
        account: undefined,
        batch: undefined,
        source: "手录",
        issue: "导入已撤销，保留关联或修订，待确认",
      };
    }
    if (!changes.has(battle.id)) {
      const action = added
        ? "keep"
        : same(battle, after)
          ? "unchanged"
          : "revert";
      changes.set(battle.id, { battle, linked, action, after });
    }
  }
  return { record, changes };
}

export function previewUndoBatch(p: Profile, batch: string): UndoBatchItem[] {
  const plan = planBatchUndo(p, batch);
  return plan ? Array.from(plan.changes.values()) : [];
}

export function undoBatch(p: Profile, batch: string) {
  const plan = planBatchUndo(p, batch);
  if (!plan) return;
  const { record, changes } = plan;
  p.battles = p.battles.flatMap((battle) => {
    const item = changes.get(battle.id);
    if (item?.action === "remove") return [];
    return item?.after ?? battle;
  });
  p.history = p.history.filter(
    (r) =>
      !r.id.startsWith(batch + ":") &&
      changes.get(r.after?.id ?? r.before?.id ?? "")?.action !== "remove",
  );
  record.message = "已撤销 · " + (record.message || "");
}

import { getLanguage, msg, uiLabel } from "../i18n";
import { verifyImport, type ImportDecision } from "./importIdentity";
import {
  coopGradeName,
  coopStageCanonicalName,
  localizeCoop,
} from "../model/splatTerms";
import { suppliedRandom } from "../model/coopRotation";
export {
  coopStageCanonicalName,
  coopBossCanonicalName,
  coopEventCanonicalName,
  coopFailReasonName,
} from "../model/splatTerms";
import {
  fetchStatInkPage,
  readHistory,
  type BackfillOptions,
  type StatInkGet,
} from "./communitySync";
import {
  statInkName,
  cloudFields,
  checkAccounts,
  linked,
  parseNameplate,
} from "./importer";
import { parseSplatNetNameplate } from "./splatnetExport";
import type {
  CoopBossStat,
  CoopPlayer,
  CoopScales,
  CoopShift,
  CoopWave,
  Profile,
} from "../../../sdk/compat";

export type ParsedCoop = { rows: CoopShift[]; errors: string[] };
export type CoopPlanItem = {
  type: "new" | "repeat" | "update" | "conflict";
  next?: CoopShift;
  reason?: string;
  row: CoopShift;
  match?: CoopShift;
};
export type CoopStageSummary = {
  stage: string;
  known: number;
  total: number;
  cleared: number;
  avgGolden: number | null;
};
export type CoopSummary = {
  total: number;
  cleared: number;
  known: number;
  clearRate: number;
  avgGolden: number | null;
  maxGolden: number | null;
  avgHazard: number | null;
  rewards?: { points: number; samples: number };
  kingSeen: number;
  kingKnown: number;
  kingDefeated: number;
  hasScaleRecord: boolean;
  scales: { bronze: number; silver: number; gold: number };
  stages: CoopStageSummary[];
};
export type ReadStatInkCoopOptions = {
  incremental?: boolean;
  consecutiveStop?: number;
  maxPages?: number;
  signal?: AbortSignal;
};
export type ReadStatInkCoopResult = {
  parsed: ParsedCoop;
  name: string;
  status: string;
  pagesRead: number;
  stoppedEarly: boolean;
};

type Fields = Record<string, unknown>;
const obj = (x: unknown): Fields =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Fields) : {};
const text = (x: unknown) => (typeof x === "string" ? x.trim() : "");
const key = (x: unknown) => text(obj(x).key);
const ident = (x: unknown) =>
  typeof x === "number" && Number.isSafeInteger(x) ? String(x) : text(x);
const num = (x: unknown): number | undefined =>
  typeof x === "number" &&
  Number.isFinite(x) &&
  x >= 0 &&
  x <= Number.MAX_SAFE_INTEGER
    ? x
    : undefined;
const int = (x: unknown): number | undefined => {
  const n = num(x);
  return n !== undefined && Number.isInteger(n) ? n : undefined;
};
const signedInt = (x: unknown): number | undefined =>
  typeof x === "number" && Number.isSafeInteger(x) ? x : undefined;
const uid = () => crypto.randomUUID();
const uuidRe = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export { coopRuleName } from "../model/coopRotation";

function suppliedWeapons(...sources: unknown[]) {
  for (const weapons of sources) {
    if (!Array.isArray(weapons)) continue;
    const names = weapons.map((weapon) => {
      const w = obj(weapon);
      const image = text(obj(w.image).url);
      return suppliedRandom(w, image) ?? statInkName(weapon);
    });
    if (names.some(Boolean)) return names;
  }
}

export function coopTideName(tide?: string): string {
  if (!tide) return "";
  switch (tide.toLowerCase()) {
    case "low":
      return "干潮";
    case "normal":
      return "普通";
    case "high":
      return "满潮";
    default:
      return tide;
  }
}

export function isStatInkCoop(input: unknown): boolean {
  const item = Array.isArray(input) ? input[0] : input;
  const d = obj(item);
  if (!Object.keys(d).length) return false;
  if (
    "our_team_members" in d ||
    "their_team_members" in d ||
    d.type === "VS" ||
    d.type === "COOP"
  )
    return false;
  return (
    "big_run" in d ||
    "eggstra_work" in d ||
    "hazard_level" in d ||
    "danger_rate" in d ||
    "clear_extra" in d ||
    "golden_eggs" in d ||
    "king_salmonid" in d ||
    "clear_waves" in d ||
    (Array.isArray(d.waves) &&
      ("id" in d || "user" in d || "stage" in d || "big_stage" in d))
  );
}

function parseStatInkWaves(
  raw: unknown,
  clearedWaves: number | undefined,
  target: number,
  kingResult: unknown,
): CoopWave[] | undefined {
  if (!Array.isArray(raw) || !raw.length) return;
  const waves: CoopWave[] = [];
  for (const [idx, item] of raw.entries()) {
    const w = obj(item);
    const waveNum = int(w.wave) ?? idx + 1;
    const tide = key(w.tide) || statInkName(w.tide);
    const event = statInkName(w.event);
    const quota = int(w.golden_quota);
    const delivered = int(w.golden_delivered);
    const appearances = int(w.golden_appearances);
    let cleared: boolean | undefined;
    if (waveNum > target) {
      cleared =
        typeof kingResult === "boolean"
          ? kingResult
          : typeof w.cleared === "boolean"
            ? w.cleared
            : undefined;
    } else if (typeof w.cleared === "boolean") cleared = w.cleared;
    else if (clearedWaves !== undefined && waveNum >= 1)
      cleared = waveNum <= clearedWaves;
    else if (quota !== undefined && delivered !== undefined)
      cleared = delivered >= quota;
    const entry: CoopWave = { num: waveNum };
    const uses = Object.values(obj(w.special_uses)).flatMap((value) => {
      const use = obj(value);
      const name = statInkName(use.special);
      const count = int(use.count);
      return name && count && count <= 8 ? Array<string>(count).fill(name) : [];
    });
    if (uses.length) entry.specialUses = uses;
    if (num(w.danger_rate) != null) entry.hazardLevel = num(w.danger_rate);
    if (tide) entry.tide = tide;
    if (event) entry.event = event;
    if (quota !== undefined) entry.quota = quota;
    if (delivered !== undefined) entry.delivered = delivered;
    if (appearances !== undefined) entry.appearances = appearances;
    if (cleared !== undefined) entry.cleared = cleared;
    waves.push(entry);
  }
  return waves.length ? waves : undefined;
}

function coopPlayer(name: string, rawSpecies: unknown): CoopPlayer {
  const species = (key(rawSpecies) || text(rawSpecies)).toUpperCase();
  if (species === "INKLING" || species === "OCTOLING") return { name, species };
  return { name };
}

function parseStatInkPlayers(raw: unknown): CoopPlayer[] | undefined {
  if (!Array.isArray(raw) || !raw.length) return;
  const players: CoopPlayer[] = [];
  for (const item of raw) {
    const p = obj(item);
    const name = text(p.name) || "未知打工仔";
    const weapons = Array.isArray(p.weapons) ? p.weapons.map(statInkName) : [];
    const entry = coopPlayer(name, p.species);
    const nameplate = parseNameplate(p.nameplate, p.badges);
    if (nameplate) entry.nameplate = nameplate;
    if (ident(p.number)) entry.tag = ident(p.number);
    if (text(p.splashtag_title)) entry.title = text(p.splashtag_title);
    const special = statInkName(p.special);
    if (special) entry.special = special;
    const uniform = statInkName(p.uniform);
    if (uniform) entry.uniform = uniform;
    if (p.me === true) entry.me = true;
    if (weapons.length) entry.weapons = weapons;
    if (Array.isArray(p.weapons) && p.weapons.some(key))
      entry.weaponKeys = p.weapons.map(key);
    const golden = int(p.golden_eggs);
    const assist = int(p.golden_assist);
    const power = int(p.power_eggs);
    const rescues = int(p.rescue);
    const rescued = int(p.rescued);
    const bosses = int(p.defeat_boss);
    if (golden !== undefined) entry.golden = golden;
    if (assist !== undefined) entry.assist = assist;
    if (power !== undefined) entry.power = power;
    if (rescues !== undefined) entry.rescues = rescues;
    if (rescued !== undefined) entry.rescued = rescued;
    if (bosses !== undefined) entry.bosses = bosses;
    if (typeof p.disconnected === "boolean")
      entry.disconnected = p.disconnected;
    players.push(entry);
  }
  return players.length ? players : undefined;
}

function parseStatInkBosses(raw: unknown): CoopBossStat[] | undefined {
  const entries: Fields[] = Array.isArray(raw)
    ? raw.map((item): Fields => ({ __key: "", ...obj(item) }))
    : raw && typeof raw === "object"
      ? Object.entries(raw as Fields).map(([k, v]): Fields => ({
          __key: k,
          ...obj(v),
        }))
      : [];
  const bosses: CoopBossStat[] = [];
  for (const b of entries) {
    const name =
      statInkName(b.boss) || text(b.name) || statInkName(b) || text(b.__key);
    if (!name) continue;
    const appearances = int(b.appearances);
    const teamDefeated = int(b.teamDefeated) ?? int(b.defeated);
    const defeated =
      int(b.defeated_by_me) ??
      (int(b.teamDefeated) !== undefined ? int(b.defeated) : undefined);
    const stat: CoopBossStat = { name };
    const bossKey = key(b.boss) || text(b.__key);
    if (bossKey) stat.bossKey = bossKey;
    if (appearances !== undefined) stat.appearances = appearances;
    if (teamDefeated !== undefined) stat.teamDefeated = teamDefeated;
    if (defeated !== undefined) stat.defeated = defeated;
    bosses.push(stat);
  }
  return bosses.length ? bosses : undefined;
}

function parseStatInkCoopRow(raw: unknown): CoopShift {
  const d = obj(raw);
  if ("our_team_members" in d || "their_team_members" in d)
    throw Error("这是对战数据而非打工记录");
  const sourceId = ident(d.id);
  const account = ident(obj(d.user).id) || text(obj(d.user).screen_name);
  if (!sourceId || !account) throw Error("缺少 stat.ink 打工记录编号或账号");

  const start = num(obj(d.start_at).time);
  const time =
    start !== undefined && start < 8.64e12
      ? Math.round(start * 1000)
      : undefined;
  const stage = statInkName(d.stage) || statInkName(d.big_stage) || "未知场地";
  const rule: CoopShift["rule"] =
    d.eggstra_work === true
      ? "eggstra_work"
      : d.big_run === true
        ? "big_run"
        : "regular";
  const hazardLevel = num(d.danger_rate) ?? num(d.hazard_level);
  const gradeBefore = coopGradeName(statInkName(d.title_before)) || undefined;
  const grade = coopGradeName(statInkName(d.title_after)) || undefined;
  const expBefore = int(d.title_exp_before);
  const expAfter = int(d.title_exp_after);
  const gradePoint = expAfter;
  const gradePointDelta =
    gradeBefore &&
    gradeBefore === grade &&
    expBefore !== undefined &&
    expAfter !== undefined
      ? expAfter - expBefore
      : undefined;

  const clearedWaves = int(d.clear_waves);
  const targetWaves = rule === "eggstra_work" ? 5 : 3;
  const cleared =
    clearedWaves != null
      ? clearedWaves >= targetWaves
      : d.fail_reason != null
        ? false
        : undefined;
  const waves = parseStatInkWaves(
    d.waves,
    clearedWaves,
    targetWaves,
    d.clear_extra,
  );
  let goldenEggs = int(d.golden_eggs);
  if (
    goldenEggs === undefined &&
    waves?.some((w) => w.delivered !== undefined)
  ) {
    goldenEggs = waves.reduce((sum, w) => sum + (w.delivered ?? 0), 0);
  }
  const powerEggs = int(d.power_eggs);
  const king = statInkName(d.king_salmonid) || undefined;
  const kingDefeated =
    typeof d.clear_extra === "boolean" ? d.clear_extra : undefined;

  const sObj = obj(d.scales);
  const bronze = int(d.bronze_scale) ?? int(sObj.bronze);
  const silver = int(d.silver_scale) ?? int(sObj.silver);
  const gold = int(d.gold_scale) ?? int(sObj.gold);
  const scales: CoopScales | undefined =
    bronze !== undefined || silver !== undefined || gold !== undefined
      ? {
          ...(bronze !== undefined ? { bronze } : {}),
          ...(silver !== undefined ? { silver } : {}),
          ...(gold !== undefined ? { gold } : {}),
        }
      : undefined;

  const players = parseStatInkPlayers(d.players);
  const bosses = parseStatInkBosses(d.bosses);

  const extra: Record<string, string> = {};
  const rawUuid = text(d.uuid);
  if (int(d.golden_eggs) == null && goldenEggs != null)
    extra["金鲑鱼卵"] = "按波次合计";
  if (gradePointDelta != null) extra["评价变化"] = "按前后评价点数计算";
  if (uuidRe.test(rawUuid)) extra["上传编号"] = rawUuid.toLowerCase();
  const failReason = statInkName(d.fail_reason);
  if (failReason) extra["失败原因"] = failReason;

  const shift: CoopShift = {
    id: uid(),
    source: "stat.ink",
    ...cloudFields(d),
    kingKey: key(d.king_salmonid) || undefined,
    predictedKing: statInkName(d.guessed_king_salmonid) || undefined,
    scenarioCode: text(d.scenario_code) || undefined,
    private: typeof d.private === "boolean" ? d.private : undefined,
    gradeBefore,
    gradePointBefore: expBefore,
    jobScore: int(d.job_score),
    jobRate: num(d.job_rate),
    jobPoint: int(d.job_point),
    jobBonus: int(d.job_bonus),
    kingMeter: int(d.king_smell),
    version: text(obj(d.game_version).tag) || undefined,
    suppliedWeapons: suppliedWeapons(
      obj(d.shift).weapons,
      d.supplied_weapons,
      d.weapons,
    ),
    shiftStart: Date.parse(text(obj(d.shift).from)) || undefined,
    shiftEnd: Date.parse(text(obj(d.shift).to)) || undefined,
    sourceId,
    account,
    stage,
    rule,
    cleared,
    ...(time !== undefined ? { time } : {}),
    ...(hazardLevel !== undefined ? { hazardLevel } : {}),
    ...(grade ? { grade } : {}),
    ...(gradePoint !== undefined ? { gradePoint } : {}),
    ...(gradePointDelta !== undefined ? { gradePointDelta } : {}),
    ...(clearedWaves !== undefined ? { clearedWaves } : {}),
    ...(goldenEggs !== undefined ? { goldenEggs } : {}),
    ...(powerEggs !== undefined ? { powerEggs } : {}),
    ...(king ? { king } : {}),
    ...(kingDefeated !== undefined ? { kingDefeated } : {}),
    ...(scales ? { scales } : {}),
    ...(waves ? { waves } : {}),
    ...(players ? { players } : {}),
    ...(bosses ? { bosses } : {}),
    ...(Object.keys(extra).length ? { extra } : {}),
  };
  localizeCoop(shift);
  return shift;
}

export function parseStatInkCoop(input: unknown): ParsedCoop {
  const rows: CoopShift[] = [],
    errors: string[] = [];
  const list = Array.isArray(input)
    ? input
    : input && typeof input === "object"
      ? [input]
      : [];
  if (!list.length)
    return { rows, errors: ["需要非空的 stat.ink 打工记录 JSON"] };
  for (const [i, raw] of list.entries()) {
    try {
      rows.push(parseStatInkCoopRow(raw));
    } catch (e) {
      errors.push(
        msg(
          "第 {0} 条 · {1}",
          i + 1,
          uiLabel(e instanceof Error ? e.message : "格式未知"),
        ),
      );
    }
  }
  return { rows, errors };
}

export function isSplatNetCoop(input: unknown): boolean {
  const first = obj(Array.isArray(input) ? input[0] : input);
  if (first.type === "COOP") return true;
  const data = obj(first.data);
  return (
    data.type === "CoopInfo" &&
    typeof data.detail === "object" &&
    data.detail !== null
  );
}

function decodeBase64(x: unknown): string {
  if (typeof x !== "string" || x.length > 512) return "";
  try {
    return atob(x);
  } catch {
    return "";
  }
}

// Match s3s / s3si.ts SALMON_NAMESPACE so cross-source upload UUIDs match stat.ink.
async function salmonUploadId(
  name: string,
  namespace = "f1911910605e11eda6227085c2057a9d",
) {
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

function splatNetTide(raw: unknown): string | undefined {
  if (raw === 0) return "low";
  if (raw === 1) return "normal";
  if (raw === 2) return "high";
  if (typeof raw === "string" && raw.trim()) return raw.trim().toLowerCase();
}

async function parseSplatNetCoopRow(raw: unknown): Promise<CoopShift> {
  const file = obj(raw),
    data = obj(file.data);
  if (file.type !== "COOP" || data.type !== "CoopInfo")
    throw Error("只支持 s3si.ts 的 COOP 打工文件");
  const d = obj(data.detail);
  const decodedId = decodeBase64(d.id);
  const idMatch =
    /^CoopHistoryDetail-([a-z0-9-]+):(?:\w+:)?(\d{8}T\d{6}_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(
      decodedId,
    );
  if (!idMatch) throw Error("无法识别 SplatNet 3 账号与打工编号");

  const { playedTime } = d;
  if (
    typeof playedTime !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(
      playedTime,
    ) ||
    !Number.isFinite(Date.parse(playedTime))
  )
    throw Error("打工时间无效");
  const time = Date.parse(playedTime);

  const stage = text(obj(d.coopStage).name) || "未知场地";
  const rule: CoopShift["rule"] =
    d.rule === "BIG_RUN"
      ? "big_run"
      : d.rule === "TEAM_CONTEST"
        ? "eggstra_work"
        : "regular";
  const targetWaves = rule === "eggstra_work" ? 5 : 3;

  const rawDanger = num(d.dangerRate);
  const hazardLevel =
    rawDanger !== undefined ? Number((rawDanger * 100).toFixed(6)) : undefined;

  const grade = coopGradeName(text(obj(d.afterGrade).name)) || undefined;
  const gradePoint = int(d.afterGradePoint);
  const before = int(obj(data.gradeBefore).gradePoint);
  const gradeBefore =
    coopGradeName(text(obj(obj(data.gradeBefore).grade).name)) || undefined;
  const gradePointDelta =
    gradeBefore && grade && gradeBefore !== grade
      ? undefined
      : (signedInt(d.gradePointDiff) ??
        (gradeBefore &&
        gradeBefore === grade &&
        gradePoint != null &&
        before != null
          ? gradePoint - before
          : undefined));
  const group = obj(data.groupInfo);

  const bossResult = obj(d.bossResult);
  const king = text(obj(bossResult.boss).name) || undefined;
  const kingDefeated =
    typeof bossResult.hasDefeatBoss === "boolean"
      ? bossResult.hasDefeatBoss
      : undefined;

  const jobPoint = int(d.jobPoint);
  const jobScore = int(d.jobScore);
  const jobRate = num(d.jobRate);
  const jobBonus = int(d.jobBonus);
  const supplied = suppliedWeapons(
    d.weapons,
    group.weapons,
    obj(group.setting).weapons,
  );

  const rawResultWave = int(d.resultWave);
  const waves: CoopWave[] = [];
  if (Array.isArray(d.waveResults)) {
    for (const [idx, rawWave] of d.waveResults.entries()) {
      const w = obj(rawWave);
      const waveNum = int(w.waveNumber) ?? idx + 1;
      const tide = splatNetTide(w.waterLevel);
      const event = text(obj(w.eventWave).name) || undefined;
      const quota = int(w.deliverNorm);
      const delivered = int(w.teamDeliverCount);
      const appearances = int(w.goldenPopCount);
      const specialUses = Array.isArray(w.specialWeapons)
        ? w.specialWeapons
            .map((sp) => text(obj(sp).name) || text(sp))
            .filter(Boolean)
        : undefined;
      let cleared: boolean | undefined;
      if (
        quota === undefined &&
        waveNum > targetWaves &&
        kingDefeated !== undefined
      ) {
        cleared = kingDefeated;
      } else if (rawResultWave !== undefined) {
        if (rawResultWave === 0)
          cleared = waveNum <= targetWaves ? true : kingDefeated;
        else cleared = waveNum < rawResultWave;
      } else if (quota !== undefined && delivered !== undefined) {
        cleared = delivered >= quota;
      }
      const entry: CoopWave = { num: waveNum };
      if (tide) entry.tide = tide;
      if (event) entry.event = event;
      if (quota !== undefined) entry.quota = quota;
      if (delivered !== undefined) entry.delivered = delivered;
      if (appearances !== undefined) entry.appearances = appearances;
      if (cleared !== undefined) entry.cleared = cleared;
      if (specialUses?.length) entry.specialUses = specialUses;
      waves.push(entry);
    }
  }

  let cleared: boolean | undefined;
  let clearedWaves: number | undefined;
  if (rawResultWave !== undefined) {
    cleared = rawResultWave === 0;
    clearedWaves =
      rawResultWave === 0 ? targetWaves : Math.max(0, rawResultWave - 1);
  } else {
    const regularCleared = waves.filter(
      (w) => w.num <= targetWaves && w.cleared === true,
    ).length;
    clearedWaves = waves.length ? regularCleared : undefined;
    cleared =
      regularCleared >= targetWaves
        ? true
        : waves.some((w) => w.num <= targetWaves && w.cleared === false)
          ? false
          : undefined;
  }

  const rawMembers: Array<{ data: Fields; me: boolean }> = [];
  if (d.myResult && typeof d.myResult === "object")
    rawMembers.push({ data: obj(d.myResult), me: true });
  if (Array.isArray(d.memberResults)) {
    for (const m of d.memberResults) {
      if (m && typeof m === "object")
        rawMembers.push({ data: obj(m), me: false });
    }
  }
  const players: CoopPlayer[] = rawMembers.map(({ data: m, me }) => {
    const playerObj = obj(m.player);
    const name = text(playerObj.name) || text(m.name) || "未知打工仔";
    const weapons = Array.isArray(m.weapons)
      ? m.weapons.map((w) => text(obj(w).name) || text(w))
      : [];
    const entry = coopPlayer(name, playerObj.species);
    const nameplate = parseSplatNetNameplate(playerObj.nameplate);
    if (nameplate) entry.nameplate = nameplate;
    if (me) entry.me = true;
    if (weapons.length) entry.weapons = weapons;
    const special = text(obj(m.specialWeapon).name) || text(m.specialWeapon);
    const uniform =
      text(obj(playerObj.uniform).name) ||
      text(obj(m.uniform).name) ||
      text(m.uniform);
    const tag = text(playerObj.nameId);
    const title = text(playerObj.byname);
    if (special) entry.special = special;
    if (uniform) entry.uniform = uniform;
    if (tag) entry.tag = tag;
    if (title) entry.title = title;
    const golden = int(m.goldenDeliverCount);
    const assist = int(m.goldenAssistCount);
    const power = int(m.deliverCount);
    const rescues = int(m.rescueCount);
    const rescued = int(m.rescuedCount);
    const bosses = int(m.defeatEnemyCount);
    if (golden !== undefined) entry.golden = golden;
    if (assist !== undefined) entry.assist = assist;
    if (power !== undefined) entry.power = power;
    if (rescues !== undefined) entry.rescues = rescues;
    if (rescued !== undefined) entry.rescued = rescued;
    if (bosses !== undefined) entry.bosses = bosses;
    if (typeof m.disconnected === "boolean")
      entry.disconnected = m.disconnected;
    return entry;
  });

  let goldenEggs: number | undefined;
  if (waves.some((w) => w.delivered !== undefined)) {
    goldenEggs = waves.reduce((sum, w) => sum + (w.delivered ?? 0), 0);
  } else if (players.some((p) => p.golden !== undefined)) {
    goldenEggs = players.reduce((sum, p) => sum + (p.golden ?? 0), 0);
  }
  const powerEggs = players.some((p) => p.power !== undefined)
    ? players.reduce((sum, p) => sum + (p.power ?? 0), 0)
    : undefined;

  const sObj = obj(d.scale);
  const bronze = int(sObj.bronze);
  const silver = int(sObj.silver);
  const gold = int(sObj.gold);
  const scales: CoopScales | undefined =
    bronze !== undefined || silver !== undefined || gold !== undefined
      ? {
          ...(bronze !== undefined ? { bronze } : {}),
          ...(silver !== undefined ? { silver } : {}),
          ...(gold !== undefined ? { gold } : {}),
        }
      : undefined;

  const bosses: CoopBossStat[] = [];
  if (Array.isArray(d.enemyResults)) {
    for (const rawEnemy of d.enemyResults) {
      const e = obj(rawEnemy);
      const name = text(obj(e.enemy).name) || text(e.name);
      if (!name) continue;
      const stat: CoopBossStat = { name };
      const appearances = int(e.popCount);
      const teamDefeated = int(e.teamDefeatCount);
      const defeated = int(e.defeatCount);
      if (appearances !== undefined) stat.appearances = appearances;
      if (teamDefeated !== undefined) stat.teamDefeated = teamDefeated;
      if (defeated !== undefined) stat.defeated = defeated;
      bosses.push(stat);
    }
  }

  const extra: Record<string, string> = {};
  if (crypto.subtle) {
    extra["上传编号"] = await salmonUploadId(decodedId);
    extra["兼容编号"] = await salmonUploadId(idMatch[2]);
    extra["旧版编号"] = await salmonUploadId(
      idMatch[2],
      "63941e1ce32e4b569a1df6fbe19ef6e1",
    );
  }
  if (goldenEggs != null)
    extra["金鲑鱼卵"] = waves.some((w) => w.delivered != null)
      ? "按波次合计"
      : "按成员合计";
  if (powerEggs != null) extra["鲑鱼卵"] = "按成员合计";
  const rawFail = obj(d.failReason);
  if (
    file.origin === "s3s" ||
    file.origin === "nxapi" ||
    file.origin === "Splashcat"
  )
    extra["导出工具"] = file.origin;
  const failReason = text(rawFail.name) || text(d.failReason);
  if (failReason) extra["失败原因"] = failReason;

  const shift: CoopShift = {
    id: uid(),
    source: "SplatNet 3",
    private: ["PRIVATE_CUSTOM", "PRIVATE_SCENARIO"].some(
      (mode) => group.mode === mode || d.rule === mode,
    )
      ? true
      : group.mode === "REGULAR"
        ? false
        : undefined,
    gradeBefore,
    gradePointBefore: before,
    shiftStart: Date.parse(text(group.startTime)) || undefined,
    shiftEnd: Date.parse(text(group.endTime)) || undefined,
    scenarioCode: text(d.scenarioCode) || undefined,
    kingMeter: int(d.smellMeter),
    sourceId: "splatnet:" + idMatch[2],
    account: "splatnet:" + idMatch[1],
    time,
    stage,
    rule,
    cleared,
    ...(hazardLevel !== undefined ? { hazardLevel } : {}),
    ...(supplied ? { suppliedWeapons: supplied } : {}),
    ...(grade ? { grade } : {}),
    ...(gradePoint !== undefined ? { gradePoint } : {}),
    ...(gradePointDelta !== undefined ? { gradePointDelta } : {}),
    ...(jobPoint !== undefined ? { jobPoint } : {}),
    ...(jobScore !== undefined ? { jobScore } : {}),
    ...(jobRate !== undefined ? { jobRate } : {}),
    ...(jobBonus !== undefined ? { jobBonus } : {}),
    ...(clearedWaves !== undefined ? { clearedWaves } : {}),
    ...(goldenEggs !== undefined ? { goldenEggs } : {}),
    ...(powerEggs !== undefined ? { powerEggs } : {}),
    ...(king ? { king } : {}),
    ...(kingDefeated !== undefined ? { kingDefeated } : {}),
    ...(scales ? { scales } : {}),
    ...(waves.length ? { waves } : {}),
    ...(players.length ? { players } : {}),
    ...(bosses.length ? { bosses } : {}),
    ...(Object.keys(extra).length ? { extra } : {}),
  };
  localizeCoop(shift);
  return shift;
}

export async function parseSplatNetCoop(input: unknown): Promise<ParsedCoop> {
  const parsed: ParsedCoop = { rows: [], errors: [] };
  const items = Array.isArray(input) ? input : [input];
  if (!items.length) parsed.errors.push("没有 s3si.ts 打工记录");
  for (const [i, item] of items.entries()) {
    try {
      parsed.rows.push(await parseSplatNetCoopRow(item));
    } catch (e) {
      parsed.errors.push(
        msg(
          "第 {0} 条 · {1}",
          i + 1,
          uiLabel(e instanceof Error ? e.message : "文件格式错误"),
        ),
      );
    }
  }
  return parsed;
}

const coopKey = (c: CoopShift) =>
  JSON.stringify([c.source, c.account, c.sourceId]);

export function coopUploads(c: CoopShift) {
  return ["上传编号", "兼容编号", "旧版编号", "关联编号"]
    .map((k) => c.extra?.[k]?.toLowerCase())
    .filter((v): v is string => !!v);
}

const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const protectedFields = new Set([
  "id",
  "source",
  "sourceId",
  "account",
  "batch",
  "notes",
  "tags",
  "favorite",
  "recording",
]);

function fillMissing<T extends object>(old: T, fresh: T): T {
  const next = { ...old };
  for (const key of Object.keys(fresh) as (keyof T)[]) {
    if (old[key] == null && fresh[key] != null) next[key] = fresh[key];
  }
  return next;
}

function enrichShift(old: CoopShift, row: CoopShift): CoopPlanItem {
  const corrected =
    old.rule === "eggstra_work" &&
    old.clearedWaves === row.clearedWaves &&
    old.clearedWaves != null &&
    old.clearedWaves < 5 &&
    old.cleared &&
    row.cleared === false;
  const conflicts: string[] = [];
  for (const [key, label] of [
    ["private", "私人打工"],
    ["rule", "规则"],
    ["cleared", "结果"],
    ["goldenEggs", "金鲑鱼卵"],
    ["powerEggs", "鲑鱼卵"],
    ["kingDefeated", "头目结果"],
    ["clearedWaves", "波数"],
    ["jobPoint", "获得点数"],
    ["jobScore", "分数"],
    ["hazardLevel", "危险度"],
  ] as const) {
    if (
      old[key] != null &&
      row[key] != null &&
      old[key] !== row[key] &&
      !(key === "cleared" && corrected)
    )
      conflicts.push(label);
  }
  if (old.time && row.time && Math.abs(old.time - row.time) > 60000)
    conflicts.push("时间");
  if (conflicts.length)
    return {
      type: "conflict",
      row,
      match: old,
      reason: msg(
        "{0}不一致，保留原记录",
        conflicts
          .map((label) => uiLabel(label))
          .join(getLanguage() === "en" ? ", " : "、"),
      ),
    };
  const next = { ...old };
  // Older stat.ink imports treated an absent result as a failure.
  if (
    old.source === "stat.ink" &&
    row.source === old.source &&
    old.sourceId === row.sourceId &&
    old.cleared === false &&
    old.clearedWaves == null &&
    !old.extra?.["失败原因"] &&
    row.cleared == null &&
    !old.extra?.["补全.cleared"]
  )
    delete next.cleared;
  const extra = fillMissing(old.extra ?? {}, row.extra ?? {});
  if (
    row.gradeBefore &&
    row.grade &&
    row.gradeBefore !== row.grade &&
    row.gradePointBefore != null &&
    row.gradePoint != null &&
    old.gradePointDelta === row.gradePoint - row.gradePointBefore
  ) {
    delete next.gradePointDelta;
    delete extra["评价变化"];
  }
  if (old.source !== row.source) {
    extra["关联来源"] = JSON.stringify([
      ...new Set([...linked(old), coopKey(row)]),
    ]);
    if (row.extra?.["上传编号"]) extra["关联编号"] = row.extra["上传编号"];
  }
  if (
    row.source === "SplatNet 3" &&
    row.extra?.["兼容编号"] === old.extra?.["上传编号"] &&
    row.extra?.["上传编号"]
  ) {
    extra["上传编号"] = row.extra["上传编号"];
  }
  for (const key of Object.keys(row) as (keyof CoopShift)[]) {
    if (protectedFields.has(key) || key === "extra" || row[key] == null)
      continue;
    if (
      old[key] == null ||
      (key === "stage" && old.stage === "未知场地") ||
      (key === "cleared" && corrected)
    )
      Object.assign(next, { [key]: row[key] });
  }
  if (old.scales && row.scales)
    next.scales = fillMissing(old.scales, row.scales);
  if (old.waves && row.waves) {
    next.waves = old.waves.map((w) => {
      const incoming = row.waves?.find((v) => v.num === w.num);
      if (!incoming) return w;
      const wave = fillMissing(w, incoming);
      if (
        w.num > (old.rule === "eggstra_work" ? 5 : 3) &&
        next.kingDefeated != null
      )
        wave.cleared = next.kingDefeated;
      return wave;
    });
    for (const w of row.waves)
      if (!next.waves.some((v) => v.num === w.num)) next.waves.push(w);
    next.waves.sort((a, b) => a.num - b.num);
  }
  if (old.players && row.players)
    next.players = old.players.map((p, index) => {
      const candidates = row.players!.filter((q) =>
        p.me ? q.me : !q.me && p.tag && p.tag === q.tag && p.name === q.name,
      );
      const sameSeat = row.players![index];
      const incoming =
        candidates.length === 1
          ? candidates[0]
          : old.source === row.source &&
              sameSeat?.name === p.name &&
              sameSeat.me === p.me &&
              !p.tag &&
              p.name !== "未知打工仔" &&
              row.players!.filter((q) => q.name === p.name).length === 1
            ? sameSeat
            : undefined;
      if (!incoming) return p;
      const merged = fillMissing(p, incoming);
      const slots = incoming.weapons;
      if (slots && p.weapons && old.source === row.source) {
        if (equal(slots.filter(Boolean), p.weapons)) merged.weapons = slots;
        else if (slots.length === p.weapons.length)
          merged.weapons = p.weapons.map((w, i) => w || slots[i]);
      }
      return merged;
    });
  if (old.bosses && row.bosses)
    next.bosses = old.bosses.map((b) => {
      const incoming = row.bosses!.find((v) => v.name === b.name);
      return incoming ? fillMissing(b, incoming) : b;
    });
  for (const key of Object.keys({ ...old, ...next }) as (keyof CoopShift)[]) {
    if (!equal(old[key], next[key])) extra["补全." + key] = row.source;
  }
  if (Object.keys(extra).length) next.extra = extra;
  return equal(old, next)
    ? { type: "repeat", row, match: old }
    : { type: "update", row, match: old, next };
}

export function planCoopImport(
  existing: CoopShift[],
  rows: CoopShift[],
  mode?: "preview",
): CoopPlanItem[] {
  checkAccounts(existing, rows, mode);
  const byKey = new Map<string, CoopShift>();
  const byUpload = new Map<string, CoopShift | null>();
  const index = (c: CoopShift) => {
    if (c.sourceId) byKey.set(coopKey(c), c);
    for (const key of linked(c)) byKey.set(key, c);
    for (const id of coopUploads(c)) {
      byUpload.set(
        id,
        byUpload.has(id) && byUpload.get(id)?.id !== c.id ? null : c,
      );
    }
  };
  existing.forEach(index);
  const seen = new Set<string>();
  return rows.map((row) => {
    const direct = row.sourceId && byKey.get(coopKey(row));
    const matches = coopUploads(row)
      .map((id) => byUpload.get(id))
      .filter((v) => v !== undefined);
    const match = direct || matches[0];
    if (!direct && matches.some((v) => !v || v.id !== match?.id))
      return { type: "conflict", row, reason: "上传编号对应多条记录" };
    if (match) {
      if (match.source === row.source && match.account !== row.account)
        return { type: "conflict", row, match, reason: "上传编号属于不同账号" };
      const item = enrichShift(match, row);
      if (seen.has(match.id) && item.type !== "conflict")
        return { type: "repeat", row, match };
      if (item.type === "update") seen.add(match.id);
      return item;
    }
    index(row);
    seen.add(row.id);
    return { type: "new", row };
  });
}

function snapshot(c: CoopShift): CoopShift {
  const { notes, tags, favorite, recording, batch, ...data } = c;
  return data;
}

export function commitCoopImport(
  profile: Profile,
  plan: CoopPlanItem[],
  name: string,
  decision?: ImportDecision,
) {
  const rows = plan.map((i) => i.row);
  const renameTo = verifyImport(profile, rows, decision);
  const current = planCoopImport(profile.coops ?? [], rows, "preview");
  if (
    current.some(
      (item, i) =>
        item.type !== plan[i].type || item.match?.id !== plan[i].match?.id,
    )
  )
    throw Error("档案有变化，请重新预览。");
  const fresh = current.filter((i) => i.type === "new");
  const updates = current.filter((i) => i.type === "update");
  if (!fresh.length && !updates.length)
    return { batch: "", added: 0, updated: 0 };
  const batch = uid();
  if (renameTo) profile.name = renameTo;
  const coops = (profile.coops ??= []);
  const positions = new Map(coops.map((c, i) => [c.id, i]));
  const changes = updates.map((item) => {
    coops[positions.get(item.match!.id)!] = item.next!;
    return { before: snapshot(item.match!), after: snapshot(item.next!) };
  });
  for (const item of fresh) coops.push({ ...item.row, batch });
  coops.sort(
    (a, b) => (b.time || 0) - (a.time || 0) || a.id.localeCompare(b.id),
  );
  profile.batches.unshift({
    id: batch,
    time: Date.now(),
    name,
    count: fresh.length + updates.length,
    kind: "coop",
    ...(changes.length ? { coopChanges: changes } : {}),
  });
  return { batch, added: fresh.length, updated: updates.length };
}

export function keepShift(c: CoopShift) {
  return !!(
    c.favorite ||
    c.notes ||
    c.tags?.length ||
    c.recording ||
    Object.keys(c.extra ?? {}).some((k) => k.startsWith("补全.")) ||
    linked(c).length
  );
}

export function undoCoopBatch(profile: Profile, batchId: string): number {
  let removed = 0;
  const batch = profile.batches.find((b) => b.id === batchId);
  const changes = new Map(
    batch?.coopChanges?.map((change) => [change.after.id, change]),
  );
  if (profile.coops)
    profile.coops = profile.coops.filter((c) => {
      const change = changes.get(c.id);
      if (change && change.before.id === c.id) {
        for (const key of Object.keys({
          ...change.before,
          ...change.after,
        }) as (keyof CoopShift)[]) {
          if (protectedFields.has(key) || !equal(c[key], change.after[key]))
            continue;
          if (key === "king" && c.recording?.kingHp) continue;
          if (change.before[key] == null) delete c[key];
          else Object.assign(c, { [key]: change.before[key] });
        }
      }
      if (c.batch !== batchId) return true;
      if (
        keepShift(c) ||
        profile.aiReviews?.some(
          (r) => r.target === "coop" && r.targetId === c.id,
        )
      ) {
        delete c.batch;
        return true;
      }
      removed++;
      return false;
    });
  profile.batches = profile.batches.filter((b) => b.id !== batchId);
  return removed;
}

export function coopWaveWeapons(shift: CoopShift): string[] {
  const weapons = shift.players?.find((player) => player.me)?.weapons;
  return Array.from({ length: shift.waves?.length || 3 }, (_, i) =>
    text(weapons?.[i]),
  );
}

export function coopSummary(
  shifts: CoopShift[],
  privateOnly = false,
): CoopSummary {
  const coops = shifts.filter((s) => !!s.private === privateOnly);
  const total = coops.length;
  let known = 0;
  let cleared = 0;
  let goldenSum = 0;
  let goldenCount = 0;
  let maxGolden = 0;
  let hazardSum = 0;
  let hazardCount = 0;
  const rewards = { points: 0, samples: 0 };
  let kingSeen = 0;
  let kingKnown = 0;
  let hasScaleRecord = false;
  let kingDefeated = 0;
  const scales = { bronze: 0, silver: 0, gold: 0 };
  const stageMap = new Map<
    string,
    {
      total: number;
      known: number;
      cleared: number;
      goldenSum: number;
      goldenCount: number;
    }
  >();

  for (const c of coops) {
    if (c.jobPoint != null) {
      rewards.points += c.jobPoint;
      rewards.samples++;
    }
    if (c.cleared != null) known++;
    if (c.cleared) cleared++;
    if (c.goldenEggs !== undefined) {
      goldenSum += c.goldenEggs;
      goldenCount++;
      if (c.goldenEggs > maxGolden) maxGolden = c.goldenEggs;
    }
    if (c.hazardLevel !== undefined) {
      hazardSum += c.hazardLevel;
      hazardCount++;
    }
    if (c.king || c.kingDefeated !== undefined) kingSeen++;
    if (c.kingDefeated != null) kingKnown++;
    if (c.kingDefeated === true) kingDefeated++;
    if (c.scales) {
      if (Object.values(c.scales).some((n) => n != null)) hasScaleRecord = true;
      scales.bronze += c.scales.bronze ?? 0;
      scales.silver += c.scales.silver ?? 0;
      scales.gold += c.scales.gold ?? 0;
    }
    const stage = coopStageCanonicalName(c.stage, c.stageKey);
    const st = stageMap.get(stage) ?? {
      total: 0,
      known: 0,
      cleared: 0,
      goldenSum: 0,
      goldenCount: 0,
    };
    st.total++;
    if (c.cleared != null) st.known++;
    if (c.cleared) st.cleared++;
    if (c.goldenEggs !== undefined) {
      st.goldenSum += c.goldenEggs;
      st.goldenCount++;
    }
    stageMap.set(stage, st);
  }

  const stages: CoopStageSummary[] = Array.from(stageMap.entries())
    .map(([stage, s]) => ({
      stage,
      total: s.total,
      known: s.known,
      cleared: s.cleared,
      avgGolden: s.goldenCount ? s.goldenSum / s.goldenCount : null,
    }))
    .sort((a, b) => b.total - a.total || a.stage.localeCompare(b.stage));

  return {
    total,
    cleared,
    known,
    clearRate: known ? cleared / known : 0,
    avgGolden: goldenCount ? goldenSum / goldenCount : null,
    maxGolden: goldenCount ? maxGolden : null,
    avgHazard: hazardCount ? hazardSum / hazardCount : null,
    ...(rewards.samples ? { rewards } : {}),
    kingSeen,
    kingKnown,
    kingDefeated,
    hasScaleRecord,
    scales,
    stages,
  };
}

export function readCoopBackfill(
  input: string,
  startPage: number,
  pages: number,
  get: StatInkGet,
  progress: (message: string) => void,
  options?: BackfillOptions,
) {
  return readHistory(
    coopScreenName(input),
    startPage,
    pages,
    get,
    progress,
    options,
    "coop",
    parseStatInkCoop,
  );
}

export function coopUploadCoverage(
  ids: Set<string> | null,
  shifts: CoopShift[],
) {
  if (!ids) return { total: 0, known: 0, unmatched: 0 };
  const known = new Set<string>();
  for (const shift of shifts)
    for (const id of coopUploads(shift)) if (ids.has(id)) known.add(id);
  return {
    total: ids.size,
    known: known.size,
    unmatched: ids.size - known.size,
  };
}

function coopScreenName(input: string): string {
  const match = input
    .trim()
    .match(
      /^(?:https:\/\/stat\.ink\/@|@?)(\w{1,64})(?:\/(?:salmon3(?:\.json)?|spl3(?:\/index\.json)?))?\/?$/i,
    );
  if (!match) throw Error("请输入 stat.ink 用户名或个人主页地址。");
  return match[1];
}

export async function readStatInkCoop(
  input: string,
  page: number,
  pages: number | "auto",
  matchedOnly: boolean,
  existingCoops: CoopShift[],
  get: (path: string, authorized: boolean) => Promise<unknown>,
  progress: (message: string) => void,
  options: ReadStatInkCoopOptions = {},
): Promise<ReadStatInkCoopResult> {
  const name = coopScreenName(input);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 99995 ||
    (pages !== "auto" && (!Number.isInteger(pages) || pages < 1 || pages > 50))
  )
    throw Error("请检查起始页与页数。");

  let ids: Set<string> | undefined;
  if (matchedOnly) {
    progress(msg("正在核对最近上传的打工记录…"));
    const list = await get("/api/v3/salmon/uuid-list", true);
    if (
      !Array.isArray(list) ||
      list.some((id) => typeof id !== "string" || !id)
    )
      throw Error("无法识别 stat.ink 返回的打工上传记录。");
    ids = new Set(list.map((id) => id.toLowerCase()));
    if (!ids.size)
      throw Error("此密钥下没有近期打工上传编号。可改为读取公开列表。");
  }

  const knownIds = new Set<string>();
  const knownUploads = new Set<string>();
  for (const c of existingCoops) {
    if (c.source === "stat.ink" && c.sourceId) knownIds.add(c.sourceId);
    for (const up of coopUploads(c)) knownUploads.add(up);
  }
  const incremental =
    options.incremental ?? (existingCoops.length > 0 && page === 1);
  const consecutiveStop = Math.max(1, options.consecutiveStop ?? 5);
  const budget = pages === "auto" ? (options.maxPages ?? 10) : pages;

  const rawRows: unknown[] = [];
  const seen = new Set<string>();
  const matched = new Set<string>();
  let lastPage = page;
  let pagesRead = 0;
  let consecutiveKnown = 0;
  let stoppedEarly = false;

  for (let n = page; n < page + budget; n++) {
    progress(
      msg("正在读取打工第 {0} 页", n) +
        (ids
          ? " · " + msg("已匹配 {0} / {1} 个编号", matched.size, ids.size)
          : "…"),
    );
    const data = await fetchStatInkPage(name, n, get, {
      kind: "coop",
      signal: options.signal,
    });
    if (!Array.isArray(data) || data.length > 100)
      throw Error("stat.ink 未返回可识别的打工列表。");
    pagesRead++;
    const previous = seen.size;
    let pageSeen = 0;
    let pageFresh = 0;
    for (const item of data) {
      const d = obj(item);
      const userName = text(obj(d.user).screen_name);
      if (!userName || userName.toLowerCase() !== name.toLowerCase())
        throw Error("打工列表账号与输入不一致，已停止读取。");
      const itemId = ident(d.id);
      if (!itemId) throw Error("缺少打工记录编号。");
      if (seen.has(itemId)) continue;
      seen.add(itemId);
      pageSeen++;

      const uuid = text(d.uuid).toLowerCase();
      const isKnown =
        knownIds.has(itemId) || (uuid !== "" && knownUploads.has(uuid));
      if (!isKnown) pageFresh++;

      if (!ids || ids.has(uuid)) {
        if (ids) matched.add(uuid);
        rawRows.push(item);
      }

      if (incremental) {
        if (isKnown) {
          consecutiveKnown++;
        } else {
          consecutiveKnown = 0;
        }
      }
    }
    if (seen.size === previous) break;
    lastPage = n;
    if (
      incremental &&
      pageSeen > 0 &&
      (pageFresh === 0 || consecutiveKnown >= consecutiveStop) &&
      (!ids || matched.size === ids.size)
    )
      stoppedEarly = true;
    if (stoppedEarly || data.length < 100 || (ids && matched.size === ids.size))
      break;
  }

  if (!seen.size) throw Error("这页没有打工记录，请检查用户名与页码。");
  if (!rawRows.length)
    throw Error(
      "本次打工列表和该密钥的近期上传编号没有交集。请检查账号和页码。",
    );

  return {
    parsed: parseStatInkCoop(rawRows),
    name:
      "stat.ink 打工 @" +
      name +
      " · 第 " +
      page +
      (lastPage === page ? "" : "–" + lastPage) +
      " 页",
    status:
      msg("读取 {0} 场打工", seen.size) +
      (stoppedEarly ? msg("（已衔接本地记录并早停）") : "") +
      (ids
        ? " · " + msg("近期上传匹配 {0} / {1} 个编号", matched.size, ids.size)
        : ""),
    pagesRead,
    stoppedEarly,
  };
}

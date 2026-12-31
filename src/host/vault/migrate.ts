import { defaultGameId, isCustomGame } from "../../games";
import type { Battle, CoopShift, Game, Profile } from "../../model";
import { validReviewTargets } from "../../reviews";
import type { Vault } from "../../storage";
import {
  GENERIC_BATTLE_KEYS,
  type BaseRecord,
  type PluginRecord,
  type ProfileV2,
  type VaultV2,
} from "./schema";

type Check = (value: unknown) => boolean;
type Obj = Record<string, unknown>;

const GENERIC_BATTLE_KEY_SET = new Set<string>(GENERIC_BATTLE_KEYS);
const BACKUP_ERROR = "备份结构或引用无效，未写入任何数据";

const string = (v: unknown): v is string => typeof v === "string";
const flag: Check = (v) => typeof v === "boolean";
const number = (v: unknown): v is number =>
  typeof v === "number" &&
  Number.isFinite(v) &&
  v >= 0 &&
  v <= Number.MAX_SAFE_INTEGER;
const integer: Check = (v) => number(v) && Number.isInteger(v);
const signedInteger: Check = (v) =>
  typeof v === "number" && Number.isSafeInteger(v);
const time: Check = (v) =>
  typeof v === "number" && Number.isSafeInteger(v) && Math.abs(v) < 8.64e15;
const record = (v: unknown): v is Obj =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const cleanKey = (k: string) =>
  k !== "__proto__" &&
  k !== "prototype" &&
  k !== "constructor" &&
  !Object.hasOwn(Object.prototype, k);
const id = (v: unknown): v is string =>
  string(v) && !!v.trim() && cleanKey(v) && !/[\u0000-\u001f]/.test(v);
const validGameId = (v: unknown): v is string =>
  string(v) &&
  cleanKey(v) &&
  (v === defaultGameId || /^[a-z0-9][a-z0-9_-]*$/i.test(v));
const oneOf =
  (...values: string[]): Check =>
  (v) =>
    string(v) && values.includes(v);
const maybe =
  (check: Check): Check =>
  (v) =>
    v === undefined || check(v);
const list =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(check);
const strings = list(string);
const mapping =
  (check: Check): Check =>
  (v) =>
    record(v) && Object.entries(v).every(([k, x]) => cleanKey(k) && check(x));

function shape(fields: Record<string, Check>): Check {
  const keys = Object.keys(fields);
  return (value) =>
    record(value) &&
    Object.keys(value).every((k) => Object.hasOwn(fields, k)) &&
    keys.every((k) => fields[k](value[k]));
}

function unique(check: Check, ids = new Set<string>()): Check {
  return list((v) => {
    if (!record(v) || !id(v.id) || ids.has(v.id) || !check(v)) return false;
    ids.add(v.id);
    return true;
  });
}

export function hasUnsafeKeyDeep(
  value: unknown,
  seen = new WeakSet<object>(),
): boolean {
  if (value === null || typeof value !== "object") return false;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeKeyDeep(item, seen));
  }
  for (const key of Object.keys(value as Obj)) {
    if (!cleanKey(key)) return true;
    if (hasUnsafeKeyDeep((value as Obj)[key], seen)) return true;
  }
  return false;
}

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(cloneValue) as T;
  const out: Obj = {};
  for (const key of Object.keys(value as Obj)) {
    if (!cleanKey(key)) continue;
    const item = (value as Obj)[key];
    if (item !== undefined) out[key] = cloneValue(item);
  }
  return out as T;
}

const filterKeys = oneOf(
  "mode",
  "stage",
  "weapon",
  "lobby",
  "version",
  "result",
  "ko",
  "medals",
  "time",
  "duration",
  "kills",
  "assists",
  "deaths",
  "specials",
  "specialWeapon",
  "ink",
  "title",
  "rank",
  "power",
  "score",
  "hasNotes",
  "hasMedia",
  "tags",
  "source",
  "status",
  "session",
);
const scope = shape({
  kind: maybe(oneOf("standard", "valid", "archive")),
  period: maybe(oneOf("latest", "today", "session", "n20", "n50", "all")),
  from: maybe(string),
  to: maybe(string),
  query: maybe(string),
  fav: maybe(flag),
  fields: maybe(
    (v) => mapping(strings)(v) && record(v) && Object.keys(v).every(filterKeys),
  ),
  limit: maybe((v) => integer(v) && v !== 0),
});
const preferences = shape({
  demoFilms: maybe(strings),
  start: maybe(
    oneOf("home", "battles", "analysis", "media", "notes", "settings"),
  ),
  scope: maybe(scope),
  views: maybe(list(shape({ name: string, q: scope }))),
  hidden: maybe(strings),
  columns: maybe(strings),
  columnOrder: maybe(strings),
  ruleOrder: maybe(strings),
  hiddenRules: maybe(strings),
  dense: maybe(flag),
  gap: maybe((v) => integer(v) && v !== 0),
});
const stats = {
  kills: maybe(integer),
  totalKills: maybe(integer),
  assists: maybe(integer),
  deaths: maybe(integer),
  specials: maybe(integer),
  ink: maybe(integer),
};
const gearPiece = shape({
  slot: oneOf("head", "clothing", "shoes"),
  name: maybe(string),
  brand: maybe(string),
  main: string,
  subs: maybe(strings),
});
const nameplate = shape({
  background: maybe(string),
  textColor: maybe(string),
  badges: maybe(list((v) => v === null || string(v))),
});
const teamMeta = shape({
  name: maybe(string),
  role: maybe(string),
  color: maybe(string),
  streak: maybe(integer),
});
const player = shape({
  weaponKey: maybe(string),
  name: string,
  weapon: string,
  species: maybe(string),
  signal: maybe(integer),
  teamRank: maybe(integer),
  sub: maybe(string),
  special: maybe(string),
  me: maybe(flag),
  disconnected: maybe(flag),
  tag: maybe(string),
  title: maybe(string),
  crown: maybe(string),
  nameplate: maybe(nameplate),
  gear: maybe(list(gearPiece)),
  ...stats,
});
const cloudFields = {
  sourceAgent: maybe(string),
  sourceCreated: maybe(time),
  sourcePeriod: maybe(integer),
  stageKey: maybe(string),
  sourceNote: maybe(string),
  sourceLink: maybe(string),
  automated: maybe(flag),
};
const genericBattleFields = {
  id,
  title: maybe(string),
  time: maybe(time),
  duration: maybe(number),
  mode: string,
  stage: string,
  weapon: string,
  version: string,
  result: oneOf("win", "lose", "other"),
  ours: maybe(number),
  theirs: maybe(number),
  scoreUnit: maybe(string),
  source: string,
  sourceId: maybe(string),
  account: maybe(string),
  batch: maybe(id),
  issue: maybe(string),
  favorite: maybe(flag),
  notes: maybe(string),
  tags: maybe(strings),
  session: maybe(string),
  aliases: maybe(strings),
  extra: maybe(mapping(string)),
};
const battle = shape({
  ...cloudFields,
  eventName: maybe(string),
  eventKey: maybe(string),
  festDragon: maybe(string),
  conchClash: maybe(string),
  ourTeamInk: maybe(integer),
  theirTeamInk: maybe(integer),
  thirdTeamInk: maybe(integer),
  rankExpBefore: maybe(signedInteger),
  rankExpAfter: maybe(signedInteger),
  cashBefore: maybe(integer),
  cashAfter: maybe(integer),
  weaponKey: maybe(string),
  ...genericBattleFields,
  lobby: string,
  ko: maybe(flag),
  ...stats,
  cloutChange: maybe(signedInteger),
  cloutAfter: maybe(integer),
  cloutBefore: maybe(integer),
  challengeLosses: maybe(integer),
  challengeWins: maybe(integer),
  levelAfter: maybe(integer),
  levelBefore: maybe(integer),
  teamRank: maybe(integer),
  signal: maybe(integer),
  third: maybe(number),
  players: maybe(list(list(player))),
  medals: maybe(strings),
  medalTiers: maybe(list(oneOf("gold", "silver", "unknown"))),
  rankBefore: maybe(string),
  rankAfter: maybe(string),
  rankExpChange: maybe(signedInteger),
  rankUp: maybe(flag),
  powerBefore: maybe(number),
  powerAfter: maybe(number),
  powerKind: maybe(string),
  replayCode: maybe(string),
  teams: maybe(list(teamMeta)),
});
const knownBattleExtChecks: Record<string, Check> = {
  ...cloudFields,
  eventName: maybe(string),
  eventKey: maybe(string),
  festDragon: maybe(string),
  conchClash: maybe(string),
  ourTeamInk: maybe(integer),
  theirTeamInk: maybe(integer),
  thirdTeamInk: maybe(integer),
  rankExpBefore: maybe(signedInteger),
  rankExpAfter: maybe(signedInteger),
  cashBefore: maybe(integer),
  cashAfter: maybe(integer),
  weaponKey: maybe(string),
  lobby: maybe(string),
  ko: maybe(flag),
  ...stats,
  cloutChange: maybe(signedInteger),
  cloutAfter: maybe(integer),
  cloutBefore: maybe(integer),
  challengeLosses: maybe(integer),
  challengeWins: maybe(integer),
  levelAfter: maybe(integer),
  levelBefore: maybe(integer),
  teamRank: maybe(integer),
  signal: maybe(integer),
  third: maybe(number),
  players: maybe(list(list(player))),
  medals: maybe(strings),
  medalTiers: maybe(list(oneOf("gold", "silver", "unknown"))),
  rankBefore: maybe(string),
  rankAfter: maybe(string),
  rankExpChange: maybe(signedInteger),
  rankUp: maybe(flag),
  powerBefore: maybe(number),
  powerAfter: maybe(number),
  powerKind: maybe(string),
  replayCode: maybe(string),
  teams: maybe(list(teamMeta)),
};
const validExtObject: Check = (v) => {
  if (!record(v) || hasUnsafeKeyDeep(v)) return false;
  for (const [key, val] of Object.entries(v)) {
    if (Object.hasOwn(knownBattleExtChecks, key) && !knownBattleExtChecks[key](val)) {
      return false;
    }
  }
  return true;
};
const baseRecord = shape({
  ...genericBattleFields,
  ext: maybe(validExtObject),
});
const coopWave = shape({
  num: integer,
  tide: maybe(string),
  event: maybe(string),
  quota: maybe(integer),
  delivered: maybe(integer),
  appearances: maybe(integer),
  cleared: maybe(flag),
  hazardLevel: maybe(number),
  specialUses: maybe(strings),
});
const coopPlayer = shape({
  name: string,
  species: maybe(oneOf("INKLING", "OCTOLING")),
  me: maybe(flag),
  weapons: maybe(strings),
  weaponKeys: maybe(strings),
  special: maybe(string),
  uniform: maybe(string),
  tag: maybe(string),
  title: maybe(string),
  nameplate: maybe(nameplate),
  golden: maybe(integer),
  assist: maybe(integer),
  power: maybe(integer),
  rescues: maybe(integer),
  rescued: maybe(integer),
  bosses: maybe(integer),
  disconnected: maybe(flag),
});
const coopBossStat = shape({
  bossKey: maybe(string),
  name: string,
  appearances: maybe(integer),
  teamDefeated: maybe(integer),
  defeated: maybe(integer),
});
const coopScales = shape({
  bronze: maybe(integer),
  silver: maybe(integer),
  gold: maybe(integer),
});
const coopShift = shape({
  ...cloudFields,
  predictedKing: maybe(string),
  scenarioCode: maybe(string),
  kingKey: maybe(string),
  id,
  source: string,
  sourceId: maybe(string),
  account: maybe(string),
  batch: maybe(id),
  time: maybe(time),
  stage: string,
  rule: oneOf("regular", "big_run", "eggstra_work"),
  shiftEnd: maybe(time),
  shiftStart: maybe(time),
  kingMeter: maybe(integer),
  version: maybe(string),
  suppliedWeapons: maybe(strings),
  hazardLevel: maybe(number),
  private: maybe(flag),
  gradeBefore: maybe(string),
  gradePointBefore: maybe(integer),
  grade: maybe(string),
  gradePoint: maybe(integer),
  gradePointDelta: maybe(signedInteger),
  jobPoint: maybe(integer),
  jobScore: maybe(integer),
  jobRate: maybe(number),
  jobBonus: maybe(integer),
  cleared: maybe(flag),
  clearedWaves: maybe(integer),
  goldenEggs: maybe(integer),
  powerEggs: maybe(integer),
  king: maybe(string),
  kingDefeated: maybe(flag),
  scales: maybe(coopScales),
  recording: maybe(
    shape({
      mediaId: id,
      time: maybe(number),
      kingHp: maybe(mapping((v) => number(v) && v <= 100)),
    }),
  ),
  waves: maybe(list(coopWave)),
  players: maybe(list(coopPlayer)),
  bosses: maybe(list(coopBossStat)),
  favorite: maybe(flag),
  notes: maybe(string),
  tags: maybe(strings),
  extra: maybe(mapping(string)),
});
const batch = shape({
  id,
  time,
  name: string,
  count: integer,
  message: maybe(string),
  kind: maybe(oneOf("vs", "coop")),
  coopChanges: maybe(list(shape({ before: coopShift, after: coopShift }))),
});
const revision = shape({
  id,
  time,
  label: string,
  before: maybe(battle),
  after: maybe(battle),
});
const revisionV2 = shape({
  id,
  time,
  label: string,
  before: maybe((v) => battle(v) || baseRecord(v)),
  after: maybe((v) => battle(v) || baseRecord(v)),
});
const mark = shape({
  id,
  revision: maybe(id),
  time: number,
  end: maybe(number),
  title: string,
  notes: maybe(string),
  tags: maybe(strings),
});
const link = shape({
  battleId: id,
  start: number,
  end: maybe(number),
  offset: maybe(number),
});
const trigger = shape({
  kind: oneOf(
    "kill",
    "death",
    "result",
    "cut",
    "graph",
    "bookmark",
    "review",
    "proposal",
    "manual",
  ),
  time: number,
  end: maybe(number),
  title: string,
  evidence: string,
  originId: maybe(id),
});
const highlight = shape({
  id,
  source: oneOf("local", "builtin", "external", "manual"),
  state: oneOf("pending", "accepted", "ignored"),
  start: number,
  end: number,
  title: string,
  triggers: list(trigger),
  tags: maybe(strings),
  notes: maybe(string),
  favorite: maybe(flag),
  noteBattleId: maybe(id),
  revision: maybe(id),
});
const media = shape({
  highlightSignals: maybe(list(trigger)),
  highlights: maybe(list(highlight)),
  via: maybe(oneOf("external")),
  id,
  kind: oneOf("image", "video", "code"),
  name: string,
  notes: maybe(string),
  code: maybe(string),
  fingerprint: maybe(string),
  duration: maybe(number),
  position: maybe(number),
  links: list(link),
  marks: list(mark),
});
const review = shape({
  id,
  target: oneOf("battle", "coop", "media"),
  targetId: id,
  source: oneOf("external", "builtin"),
  model: maybe((v) => string(v) && v.length <= 128 && /^[^\s\p{C}]+$/u.test(v)),
  createdAt: time,
  time: maybe(number),
  end: maybe(number),
  title: (v) => string(v) && !!v.trim() && v.length <= 100,
  text: (v) => string(v) && !!v.trim() && v.length <= 4000,
});
const pluginRecord: Check = (v) => record(v) && !hasUnsafeKeyDeep(v);
const collections: Check = (v) =>
  record(v) &&
  Object.entries(v).every(
    ([k, items]) => id(k) && unique(pluginRecord)(items),
  );

export type LegacyLinkValidator = (
  profile: Profile,
  ctx: { batches: ReadonlySet<string>; videos: ReadonlySet<string> },
) => boolean;

let legacyLinkValidator: LegacyLinkValidator | undefined;

export function setLegacyLinkValidator(fn: LegacyLinkValidator | undefined): void {
  legacyLinkValidator = fn;
}

function validCoopLinks(
  coops: readonly CoopShift[],
  batches: ReadonlySet<string>,
  videos: ReadonlySet<string>,
): boolean {
  for (const c of coops) {
    if (c.batch && !batches.has(c.batch)) return false;
    if (!c.recording) continue;
    if (!videos.has(c.recording.mediaId)) return false;
    const hpKeys = Object.keys(c.recording.kingHp ?? {});
    if (hpKeys.length > 0 && (!c.king?.trim() || hpKeys.some((k) => !cleanKey(k) || !k.trim())))
      return false;
  }
  return true;
}

function validMediaAndLinks(
  items: Profile["media"],
  battles: ReadonlySet<string>,
  highlightReel?: string[],
): boolean {
  const marks = new Set<string>();
  const clips = new Set<string>();
  const accepted = new Set<string>();
  for (const m of items) {
    if (m.kind !== "video" && (m.highlights || m.highlightSignals))
      return false;
    for (const t of m.highlightSignals ?? []) {
      if (
        t.end != null ||
        t.originId ||
        !["kill", "death", "result", "cut", "graph"].includes(t.kind)
      )
        return false;
    }
    for (const h of m.highlights ?? []) {
      if (
        clips.has(h.id) ||
        h.id.startsWith("draft:") ||
        h.start >= h.end ||
        !h.title.trim() ||
        !h.triggers.length ||
        h.triggers.some((t) => t.end != null && t.time >= t.end) ||
        (h.noteBattleId &&
          (h.state !== "accepted" || !battles.has(h.noteBattleId)))
      )
        return false;
      clips.add(h.id);
      if (h.state === "accepted") accepted.add(h.id);
    }
    if (m.kind === "video") {
      const segments = [...m.links].sort((a, b) => a.start - b.start);
      for (let i = 1; i < segments.length; i++) {
        if (segments[i].start < (segments[i - 1].end ?? Infinity)) return false;
      }
    }
    for (const l of m.links) {
      if (!battles.has(l.battleId) || (l.end !== undefined && l.end <= l.start))
        return false;
    }
    for (const a of m.marks) {
      if (marks.has(a.id) || (a.end !== undefined && a.end <= a.time))
        return false;
      marks.add(a.id);
    }
  }
  for (const clipId of highlightReel ?? []) {
    if (!accepted.delete(clipId)) return false;
  }
  return true;
}

export function validateStoredProfile(value: unknown): value is Profile {
  const records = list((item) => record(item) && id(item.id));
  return (
    record(value) &&
    id(value.id) &&
    string(value.name) &&
    !!value.name.trim() &&
    record(value.prefs) &&
    maybe(isCustomGame)(value.game) &&
    [value.battles, value.media, value.history, value.batches].every(records) &&
    maybe(records)(value.coops) &&
    maybe(mapping(records))(value.collections) &&
    maybe(records)(value.aiReviews) &&
    maybe(strings)(value.highlightReel)
  );
}

export function preservesStoredRecords(before: Profile, after: Profile) {
  function retains(original: { id: string }[] = [], updated: { id: string }[] = []) {
    const ids = new Set(updated.map((item) => item.id));
    return ids.size === updated.length && original.every((item) => ids.has(item.id));
  }
  return (
    retains(before.battles, after.battles) &&
    retains(before.coops, after.coops) &&
    retains(before.media, after.media) &&
    retains(before.history, after.history) &&
    retains(before.batches, after.batches) &&
    retains(before.aiReviews, after.aiReviews) &&
    Object.entries(before.collections ?? {}).every(([key, records]) =>
      retains(records, after.collections?.[key]),
    )
  );
}

export function validateProfileV1(value: unknown): value is Profile {
  const battles = new Set<string>();
  const batches = new Set<string>();
  if (
    !shape({
      id,
      name: string,
      demo: maybe(flag),
      demoRulesAdded: maybe(flag),
      game: maybe(isCustomGame),
      prefs: preferences,
      aiReviews: maybe(unique(review)),
      highlightReel: maybe(list(id)),
      battles: unique(battle, battles),
      coops: maybe(unique(coopShift)),
      media: unique(media),
      history: unique(revision),
      batches: unique(batch, batches),
    })(value)
  )
    return false;
  const p = value as Profile;
  if (!p.name.trim() || !validReviewTargets(p)) return false;
  for (const b of p.battles) if (b.batch && !batches.has(b.batch)) return false;
  const videos = new Set(
    p.media.filter((m) => m.kind === "video").map((m) => m.id),
  );
  if (!validCoopLinks(p.coops ?? [], batches, videos)) return false;
  if (legacyLinkValidator && !legacyLinkValidator(p, { batches, videos }))
    return false;
  for (const r of p.history) {
    const key = r.after?.id ?? r.before?.id;
    if (!key || !battles.has(key) || (r.before && r.before.id !== key))
      return false;
  }
  return validMediaAndLinks(p.media, battles, p.highlightReel);
}

export function validateProfileV2(value: unknown): value is ProfileV2 {
  const battles = new Set<string>();
  const batches = new Set<string>();
  if (
    !shape({
      id,
      gameId: validGameId,
      name: string,
      demo: maybe(flag),
      demoRulesAdded: maybe(flag),
      game: maybe(isCustomGame),
      prefs: preferences,
      aiReviews: maybe(unique(review)),
      highlightReel: maybe(list(id)),
      battles: unique(baseRecord, battles),
      collections: maybe(collections),
      media: unique(media),
      history: unique(revisionV2),
      batches: unique(batch, batches),
    })(value)
  )
    return false;
  const p = value as ProfileV2;
  if (!p.name.trim()) return false;
  if (p.game && p.game.id !== p.gameId) return false;
  const reviewView = {
    ...p,
    battles: p.battles as unknown as Battle[],
    coops: Array.isArray(p.collections?.coop)
      ? (p.collections.coop as unknown as CoopShift[])
      : undefined,
  } as Profile;
  if (!validReviewTargets(reviewView)) return false;
  for (const b of p.battles) if (b.batch && !batches.has(b.batch)) return false;
  const videos = new Set(
    p.media.filter((m) => m.kind === "video").map((m) => m.id),
  );
  if (p.gameId === defaultGameId && Array.isArray(p.collections?.coop)) {
    if (!unique(coopShift)(p.collections.coop)) return false;
    if (
      !validCoopLinks(
        p.collections.coop as unknown as CoopShift[],
        batches,
        videos,
      )
    )
      return false;
    if (legacyLinkValidator && !legacyLinkValidator(reviewView, { batches, videos }))
      return false;
  }
  for (const r of p.history) {
    const key = r.after?.id ?? r.before?.id;
    if (!key || !battles.has(key) || (r.before && r.before.id !== key))
      return false;
  }
  return validMediaAndLinks(p.media, battles, p.highlightReel);
}

function migrateBattleToV2(input: Battle | BaseRecord): BaseRecord {
  const raw = input as Obj;
  const out: Obj = {};
  const ext: Obj = record(raw.ext) ? cloneValue(raw.ext) : {};

  for (const key of Object.keys(raw)) {
    if (!cleanKey(key) || key === "ext") continue;
    const value = raw[key];
    if (value === undefined) continue;
    if (GENERIC_BATTLE_KEY_SET.has(key)) {
      out[key] = cloneValue(value);
    } else {
      ext[key] = cloneValue(value);
    }
  }
  if (Object.keys(ext).length > 0) {
    out.ext = ext;
  }
  return out as BaseRecord;
}

export function migrateProfileV1ToV2(input: Profile | ProfileV2): ProfileV2 {
  const raw = input as Profile & Partial<ProfileV2>;
  const resolvedGameId =
    typeof raw.gameId === "string" && raw.gameId
      ? raw.gameId
      : (raw.game?.id ?? defaultGameId);

  const nextCollections: Record<string, PluginRecord[]> = {};
  if (record(raw.collections)) {
    for (const [key, items] of Object.entries(raw.collections)) {
      if (!cleanKey(key) || !Array.isArray(items)) continue;
      nextCollections[key] = cloneValue(items);
    }
  }
  if (Array.isArray(raw.coops)) {
    nextCollections.coop = cloneValue(raw.coops) as unknown as PluginRecord[];
  }

  // Keep history snapshots intact so existing revision diffs and restores match 1-to-1.
  const out: ProfileV2 = {
    id: raw.id,
    gameId: resolvedGameId,
    name: raw.name,
    ...(raw.demo !== undefined ? { demo: raw.demo } : {}),
    ...(raw.demoRulesAdded !== undefined
      ? { demoRulesAdded: raw.demoRulesAdded }
      : {}),
    ...(raw.game !== undefined ? { game: cloneValue(raw.game) } : {}),
    battles: raw.battles.map(migrateBattleToV2),
    ...(Object.keys(nextCollections).length > 0
      ? { collections: nextCollections }
      : {}),
    media: cloneValue(raw.media),
    history: cloneValue(raw.history),
    batches: cloneValue(raw.batches),
    ...(raw.aiReviews !== undefined
      ? { aiReviews: cloneValue(raw.aiReviews) }
      : {}),
    ...(raw.highlightReel !== undefined
      ? { highlightReel: cloneValue(raw.highlightReel) }
      : {}),
    prefs: cloneValue(raw.prefs),
  };
  return out;
}

export function migrateVaultV1ToV2(vault: Vault | VaultV2): VaultV2 {
  const games: Record<string, Game> = {};
  if (record(vault.games)) {
    for (const [key, game] of Object.entries(vault.games)) {
      if (!cleanKey(key) || !game) continue;
      games[key] = cloneValue(game);
    }
  }
  for (const profile of vault.profiles) {
    if (
      profile.game &&
      cleanKey(profile.game.id) &&
      !Object.hasOwn(games, profile.game.id)
    ) {
      games[profile.game.id] = cloneValue(profile.game);
    }
  }

  return {
    schemaVersion: 2,
    games,
    profiles: vault.profiles.map((p) => migrateProfileV1ToV2(p)),
    current: vault.current,
    ...(vault.lastProfiles !== undefined
      ? { lastProfiles: cloneValue(vault.lastProfiles) }
      : {}),
    ...(vault.plugins !== undefined
      ? { plugins: cloneValue(vault.plugins) }
      : {}),
    ...(vault.pluginState !== undefined
      ? { pluginState: cloneValue(vault.pluginState) }
      : {}),
    rev: vault.rev,
    ...(vault.commit !== undefined ? { commit: vault.commit } : {}),
  };
}

export function projectProfileV2ToLegacy(
  profile: ProfileV2,
  games?: Record<string, Game>,
): Profile {
  const resolvedGame =
    profile.gameId !== defaultGameId
      ? (profile.game ?? games?.[profile.gameId])
      : undefined;

  const battles: Battle[] = profile.battles.map((row) => {
    const out: Obj = {};
    for (const key of Object.keys(row as Obj)) {
      if (!cleanKey(key) || key === "ext") continue;
      const value = (row as Obj)[key];
      if (value !== undefined) out[key] = cloneValue(value);
    }
    if (record(row.ext)) {
      const unknownExt: Obj = {};
      for (const [key, value] of Object.entries(row.ext)) {
        if (
          !cleanKey(key) ||
          key === "id" ||
          key === "ext" ||
          GENERIC_BATTLE_KEY_SET.has(key) ||
          value === undefined
        ) {
          continue;
        }
        if (Object.hasOwn(knownBattleExtChecks, key)) {
          out[key] = cloneValue(value);
        } else {
          unknownExt[key] = cloneValue(value);
        }
      }
      if (Object.keys(unknownExt).length > 0) {
        out.ext = unknownExt;
      }
    }
    if (typeof out.lobby !== "string") out.lobby = "";
    if (typeof out.version !== "string") out.version = "";
    return out as Battle;
  });

  const extraCollections: Record<string, PluginRecord[]> = {};
  if (record(profile.collections)) {
    for (const [key, items] of Object.entries(profile.collections)) {
      if (key === "coop" || !cleanKey(key) || !Array.isArray(items)) continue;
      extraCollections[key] = cloneValue(items);
    }
  }

  const out: Profile = {
    id: profile.id,
    name: profile.name,
    ...(profile.demo !== undefined ? { demo: profile.demo } : {}),
    ...(profile.demoRulesAdded !== undefined
      ? { demoRulesAdded: profile.demoRulesAdded }
      : {}),
    ...(resolvedGame !== undefined ? { game: cloneValue(resolvedGame) } : {}),
    battles,
    ...(Array.isArray(profile.collections?.coop)
      ? { coops: cloneValue(profile.collections.coop) as unknown as CoopShift[] }
      : {}),
    ...(Object.keys(extraCollections).length > 0
      ? { collections: extraCollections }
      : {}),
    media: cloneValue(profile.media),
    history: cloneValue(profile.history),
    batches: cloneValue(profile.batches),
    ...(profile.aiReviews !== undefined
      ? { aiReviews: cloneValue(profile.aiReviews) }
      : {}),
    ...(profile.highlightReel !== undefined
      ? { highlightReel: cloneValue(profile.highlightReel) }
      : {}),
    prefs: cloneValue(profile.prefs),
  };
  return out;
}

export function backupV2(profile: ProfileV2 | Profile, game?: Game): string {
  const v2 = migrateProfileV1ToV2(profile);
  const resolvedGame =
    v2.gameId !== defaultGameId ? (game ?? v2.game) : undefined;
  return JSON.stringify({
    type: "ink-archive",
    version: 2,
    ...(resolvedGame ? { game: cloneValue(resolvedGame) } : {}),
    profile: v2,
  });
}

export function validateBackupV2(json: string): {
  version: 1 | 2;
  profile: ProfileV2;
  game?: Game;
} {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw Error(BACKUP_ERROR);
  }
  if (!record(data) || hasUnsafeKeyDeep(data) || data.type !== "ink-archive") {
    throw Error(BACKUP_ERROR);
  }
  if (data.version === 1) {
    if (!validateProfileV1(data.profile)) throw Error(BACKUP_ERROR);
    const migrated = migrateProfileV1ToV2(data.profile);
    return {
      version: 1,
      profile: migrated,
      ...(migrated.game ? { game: cloneValue(migrated.game) } : {}),
    };
  }
  if (data.version === 2) {
    const allowedTop = new Set(["type", "version", "profile", "game"]);
    if (
      !Object.keys(data).every((k) => allowedTop.has(k)) ||
      !validateProfileV2(data.profile)
    ) {
      throw Error(BACKUP_ERROR);
    }
    const p = data.profile as ProfileV2;
    if (
      data.game !== undefined &&
      (!isCustomGame(data.game) || data.game.id !== p.gameId)
    ) {
      throw Error(BACKUP_ERROR);
    }
    const resolvedGame =
      data.game !== undefined
        ? (data.game as Game)
        : p.game !== undefined
          ? p.game
          : undefined;
    if (p.gameId !== defaultGameId && !resolvedGame) {
      throw Error(BACKUP_ERROR);
    }
    return {
      version: 2,
      profile: cloneValue(p),
      ...(resolvedGame ? { game: cloneValue(resolvedGame) } : {}),
    };
  }
  throw Error(BACKUP_ERROR);
}

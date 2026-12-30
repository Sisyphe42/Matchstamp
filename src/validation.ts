import { validReviewTargets } from "./reviews";
import type { Profile } from "./model";
import { kingNames } from "./coopRecording";
import { isCustomGame } from "./games";

// Only versioned project backups are accepted here. External records have
// separate adapters and must not be cast to internal profile objects.
type Check = (value: unknown) => boolean;
type Obj = Record<string, unknown>;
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
  k !== "prototype" && !Object.hasOwn(Object.prototype, k);
const id = (v: unknown): v is string =>
  string(v) && !!v.trim() && cleanKey(v) && !/[\u0000-\u001f]/.test(v);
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
const filterKeys = oneOf(
  "mode",
  "stage",
  "weapon",
  "lobby",
  "version",
  "result",
  "ko",
  "tags",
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

  id,
  title: maybe(string),
  time: maybe(time),
  duration: maybe(number),
  mode: string,
  lobby: string,
  stage: string,
  weapon: string,
  version: string,
  result: oneOf("win", "lose", "other"),
  ko: maybe(flag),
  ...stats,
  ours: maybe(number),
  theirs: maybe(number),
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
  scoreUnit: maybe(string),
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
  kind: oneOf("kill", "death", "result", "cut", "graph", "bookmark", "review", "proposal", "manual"),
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
function validProfile(value: unknown): value is Profile {
  const battles = new Set<string>(),
    batches = new Set<string>(),
    marks = new Set<string>();
  // Allocate fresh uniqueness sets per backup. A backup may be restored twice
  // into distinct local profiles without changing its internal references.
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
  for (const c of p.coops ?? []) {
    if (c.batch && !batches.has(c.batch)) return false;
    if (!c.recording) continue;
    if (!videos.has(c.recording.mediaId)) return false;
    const kings = kingNames(c.king);
    if (
      Object.keys(c.recording.kingHp ?? {}).some(
        (name) => !kings.includes(name),
      )
    )
      return false;
  }
  for (const r of p.history) {
    const key = r.after?.id ?? r.before?.id;
    if (!key || !battles.has(key) || (r.before && r.before.id !== key))
      return false;
  }
  const clips = new Set<string>();
  const accepted = new Set<string>();
  for (const m of p.media) {
    if (m.kind !== "video" && (m.highlights || m.highlightSignals)) return false;
    for (const t of m.highlightSignals ?? []) {
      if (t.end != null || t.originId || !["kill","death","result","cut","graph"].includes(t.kind))
        return false;
    }
    for (const h of m.highlights ?? []) {
      if (clips.has(h.id) || h.id.startsWith("draft:") || h.start >= h.end ||
          !h.title.trim() || !h.triggers.length ||
          h.triggers.some(t => t.end != null && t.time >= t.end) ||
          (h.noteBattleId && (h.state !== "accepted" || !battles.has(h.noteBattleId)))) return false;
      clips.add(h.id);
      if (h.state === "accepted") accepted.add(h.id);
    }
    // Video segments use half-open ranges. Adjacent segments are fine,
    // but an overlap would silently send seeks to a different match.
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
  for (const id of p.highlightReel ?? []) if (!accepted.delete(id)) return false;
  return true;
}
export function validateBackup(json: string): Profile {
  const data: unknown = JSON.parse(json);
  if (
    !record(data) ||
    data.type !== "ink-archive" ||
    data.version !== 1 ||
    !validProfile(data.profile)
  )
    throw Error("备份结构或引用无效，未写入任何数据");
  return data.profile;
}

import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { destination } from "../server/proxy";
import { readStatInkBackfill, type StatInkGet } from "../import/communitySync";
import {
  readCoopBackfill,
  commitCoopImport,
  planCoopImport,
  parseStatInkCoop,
  undoCoopBatch,
} from "../import/coopImport";
import { planImport, commitImport, parseStatInk } from "../import/importer";
import { blank, type Profile } from "../../../sdk/compat";
import { eligible, standard } from "../model/workspaceCore";

export async function verifyImport(
  user: string | undefined,
  roundTrip: (p: Profile) => Profile,
) {
  if (!user || !/^\w{1,64}$/.test(user))
    throw Error("请提供公开的 stat.ink 用户名。");
  const p = blank("verification");
  type Member = {
    gears?: { headgear?: { primary_ability?: unknown } };
    weapons?: ({ key?: string } | null)[];
    special?: unknown;
    uniform?: unknown;
  };
  type Raw = {
    id: string;
    our_team_members?: Member[];
    their_team_members?: Member[];
    third_team_members?: Member[];
    players?: Member[];
    event?: unknown;
    fest_dragon?: unknown;
    guessed_king_salmonid?: unknown;
    king_salmonid?: unknown;
    private?: boolean;
    title_before?: { key?: string };
    title_after?: { key?: string };
    job_point?: number;
    clear_extra?: boolean;
    waves?: { special_uses?: Record<string, { count: number }> }[];
  };
  const raw = new Map<string, Raw>();
  let next = 0;
  const get: StatInkGet = async (path, auth) => {
    assert.equal(auth, false);
    const url = destination("stat.ink", path, "");
    assert.ok(url);
    await sleep(Math.max(0, next - Date.now()));
    try {
      const response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw Error("HTTP " + response.status);
      const page = (await response.json()) as Raw[];
      assert.ok(Array.isArray(page) && page.length <= 100);
      for (const r of page) raw.set(r.id, r);
      return page;
    } finally {
      next = Date.now() + 2100;
    }
  };
  const progress = () => {};
  const opts = { retries: 0 };
  const vs = await readStatInkBackfill(user, 1, 10, get, progress, opts);
  assert.ok(!vs.partialError);
  assert.equal(vs.parsed.errors.length, 0);
  const battles = vs.parsed.rows;
  assert.equal(battles.length, raw.size);
  if (battles.length) commitImport(p, planImport([], battles), "VS", {}, "");
  assert.equal(p.battles.length, battles.length);
  const roster = [...raw.values()].flatMap((r) => [
    ...(r.our_team_members ?? []),
    ...(r.their_team_members ?? []),
    ...(r.third_team_members ?? []),
  ]);
  const head = roster.filter(
    (m) => m.gears?.headgear?.primary_ability != null,
  ).length;
  assert.equal(
    battles
      .flatMap((b) => b.players?.flat() ?? [])
      .filter((m) => m.gear?.some((g) => g.slot === "head")).length,
    head,
  );
  for (const b of battles) {
    const data = raw.get(b.sourceId!)!;
    assert.equal(!!(b.eventName || b.eventKey), data.event != null);
    assert.equal(!!b.festDragon, data.fest_dragon != null);
  }
  const older = structuredClone(p.battles);
  for (const m of older.flatMap((b) => b.players?.flat() ?? [])) {
    if (m.gear) m.gear = m.gear.filter((g) => g.slot !== "head");
    delete m.teamRank;
    delete m.signal;
    delete m.species;
  }
  const updated = planImport(older, battles).filter(
    (i) => i.type === "update",
  ).length;
  console.log({
    vs: raw.size,
    events: battles.filter((b) => b.eventName || b.eventKey).length,
    multipliers: battles.filter((b) => b.festDragon).length,
    end: vs.reachedEnd,
    archived: battles.filter((b) => b.issue).length,
    standard: battles.filter((b) => eligible(b) && standard.includes(b.lobby))
      .length,
    slots: roster.length,
    head,
    updated,
  });
  const vsRows = [...raw.values()];
  raw.clear();
  const coop = await readCoopBackfill(user, 1, 10, get, progress, opts);
  assert.ok(!coop.partialError);
  assert.equal(coop.parsed.errors.length, 0);
  const shifts = coop.parsed.rows;
  assert.equal(shifts.length, raw.size);
  const records = [...raw.values()];
  const members = records.flatMap((r) => r.players ?? []);
  const parsed = shifts.flatMap((r) => r.players ?? []);
  assert.equal(parsed.length, members.length);
  for (const key of ["special", "uniform"] as const)
    assert.equal(
      parsed.filter((m) => m[key] != null).length,
      members.filter((m) => m[key] != null).length,
    );
  let forecasts = 0,
    gradeChanges = 0,
    emptySlots = 0;
  for (const s of shifts) {
    const data = raw.get(s.sourceId!)!;
    assert.equal(s.private, data.private ?? undefined);
    if (data.guessed_king_salmonid && !data.king_salmonid) {
      assert.ok(s.predictedKing);
      assert.equal(s.king, undefined);
      forecasts++;
    }
    const before = data.title_before?.key,
      after = data.title_after?.key;
    if (before && after && before !== after) {
      assert.equal(s.gradePointDelta, undefined);
      gradeChanges++;
    }
    for (const [i, m] of (data.players ?? []).entries()) {
      if (!m.weapons?.length) continue;
      const player = s.players![i];
      assert.equal(player.weapons?.length, m.weapons.length);
      for (const [j, w] of m.weapons.entries()) {
        if (!w) {
          assert.equal(player.weapons?.[j], "");
          emptySlots++;
        }
        if (w?.key) assert.equal(player.weaponKeys?.[j], w.key);
      }
    }
  }
  const points = records.filter((r) => r.job_point != null).length;
  assert.equal(shifts.filter((r) => r.jobPoint != null).length, points);
  const uses = records
    .flatMap((r) => r.waves ?? [])
    .filter((w) =>
      Object.values(w.special_uses ?? {}).some((s) => s.count > 0),
    ).length;
  assert.equal(
    shifts.flatMap((r) => r.waves ?? []).filter((w) => w.specialUses?.length)
      .length,
    uses,
  );
  const kings = records.filter((r) => r.clear_extra === true).length;
  assert.equal(shifts.filter((r) => r.kingDefeated).length, kings);
  assert.ok(
    shifts.every(
      (r) =>
        !r.kingDefeated || r.waves?.find((w) => w.num === 4)?.cleared !== false,
    ),
  );
  const old = structuredClone(shifts);
  for (const s of old) {
    delete s.jobPoint;
    for (const w of s.waves ?? []) delete w.specialUses;
  }
  commitCoopImport(p, planCoopImport([], old), "COOP");
  const patch = commitCoopImport(
    p,
    planCoopImport(p.coops ?? [], shifts),
    "COOP+",
  );
  const restored = roundTrip(p);
  assert.equal(restored.coops?.length ?? 0, shifts.length);
  assert.equal(restored.battles.length, battles.length);
  assert.ok(
    planImport(restored.battles, parseStatInk(vsRows).rows).every(
      (i) => i.type === "repeat",
    ),
  );
  assert.ok(
    planCoopImport(restored.coops ?? [], parseStatInkCoop(records).rows).every(
      (i) => i.type === "repeat",
    ),
  );
  if (patch.batch) undoCoopBatch(restored, patch.batch);
  assert.ok(restored.coops?.every((s) => s.jobPoint == null) ?? true);
  console.log({
    coop: raw.size,
    forecasts,
    gradeChanges,
    emptySlots,
    private: shifts.filter((s) => s.private).length,
    end: coop.reachedEnd,
    points,
    uses,
    kings,
    extraCleared: shifts.filter(
      (r) =>
        r.kingDefeated &&
        r.waves?.some((w) => w.num === 4 && w.cleared === true),
    ).length,
    members: members.length,
    uniform: parsed.filter((m) => m.uniform).length,
    special: parsed.filter((m) => m.special).length,
    updated: patch.updated,
  });
  console.log("通过备份恢复、重复导入和打工补全撤销检查。");
}

import "../src/bootstrapCore";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";
import { backup, blank, sessionIndex, sortRows } from "../src/core";
import { example, filterRows } from "../plugins/splatoon3/model/workspaceCore";
import { upgradeVault } from "../src/host/vault/upgrade";
import { upgradeDemoProfile } from "../plugins/splatoon3/model/upgrade";
import { demoCoops } from "../plugins/splatoon3/model/demoData";
import { statisticalRule } from "../plugins/splatoon3/model/battleRules";
import { lobbies, modes } from "../plugins/splatoon3/model/labels";
import {
  BUNDLED_BRAND_ALIASES,
  BUNDLED_COOP_ENEMY_ALIASES,
  BUNDLED_COOP_SKIN_ALIASES,
  BUNDLED_SKILL_ALIASES,
  BUNDLED_SPECIAL_ALIASES,
  BUNDLED_SUB_ALIASES,
  BUNDLED_WEAPON_ALIASES,
} from "../plugins/splatoon3/model/splatAliases";
import type { Vault } from "../src/storage";
import { validateBackup } from "../src/validation";
import weaponNames from "../plugins/splatoon3/data/weaponNames.json" with { type: "json" };

test("demo profile passes strict validateBackup round-trip", () => {
  const demo = example();
  const restored = validateBackup(backup(demo));
  assert.equal(restored.battles.length, 100);
  assert.equal(restored.coops?.length, 12);
  assert.equal(restored.media.length, 2);
  assert.equal((restored.prefs.views as unknown[] | undefined)?.length, 2);
});

test("latest demo day covers every standard rule and preserves the review examples", () => {
  const demo = example();
  const sorted = sortRows(demo.battles);
  const sessions = sessionIndex(sorted, 30);
  const latest = filterRows(
    sorted,
    { kind: "standard", period: "latest" },
    sessions,
  );

  assert.equal(demo.battles.length, 100);
  assert.equal(latest.length, 30);
  assert.equal(
    latest.reduce((sum, b) => sum + (b.deaths ?? 0), 0),
    141,
  );
  assert.deepEqual(
    new Set(latest.map(statisticalRule)),
    new Set(["area", "yagura", "hoko", "asari", "nawabari"]),
  );
  assert.equal(new Set(latest.map((b) => b.stage)).size, 6);
  assert.equal(new Set(latest.map((b) => b.weapon)).size, 4);
  assert.equal(latest.filter((b) => b.mode === "area").length, 7);
  assert.equal(
    latest.filter((b) => b.mode === "area" && b.stage === "海女美术大学")
      .length,
    4,
  );

  // sample-59 is newest by timestamp and must stay unfavorited with empty tags for e2e/archive.mjs
  assert.equal(sorted[0].id, "sample-59");
  assert.equal(sorted[0].favorite, false);
  assert.deepEqual(sorted[0].tags, []);
  assert.equal(demo.battles[1].favorite, false);
});

test("demo covers each mode, events and three-team results with appropriate squads", () => {
  const battles = validateBackup(backup(example())).battles;
  assert.deepEqual(
    new Set(battles.map(statisticalRule)),
    new Set([...Object.keys(modes), "event"]),
  );
  for (const key of new Set(battles.map(statisticalRule))) {
    const results = battles
      .filter((b) => statisticalRule(b) === key)
      .map((b) => b.result);
    assert.deepEqual(new Set(results), new Set(["win", "lose"]));
  }
  for (const b of battles) {
    assert.equal(b.players?.flat().length, 8);
    assert.equal(b.players?.flat().filter((p) => p.me).length, 1);
    assert.equal(b.players?.length, b.teams?.length);
    assert.ok(b.medals?.length);
    assert.ok(b.players?.flat().every((p) => p.gear?.length === 3));
    if (b.mode === "tricolor") {
      assert.equal(typeof b.third, "number");
      assert.deepEqual(b.players?.map((t) => t.length).sort(), [2, 2, 4]);
      assert.equal(b.teams?.filter((t) => t.role === "defender").length, 1);
    }
    if (b.mode === "nawabari" || b.mode === "tricolor") {
      assert.equal(b.duration, 180);
      assert.equal(b.scoreUnit, "%");
      assert.equal(b.ko, undefined);
      assert.equal(b.rankAfter, undefined);
    }
  }
});

test("demo expansion respects existing records, deleted examples and personal profiles", () => {
  const p = example();
  p.id = "demo-splatoon3";
  delete p.demoRulesAdded;
  const firstExtra = { ...p.battles[60], notes: "自定义记录" };
  p.battles = [...p.battles.slice(1, 60), firstExtra];
  const demo = upgradeDemoProfile(p);
  assert.equal(demo.battles.length, 99);
  assert.equal(
    demo.battles.find((b) => b.id === firstExtra.id),
    firstExtra,
  );
  assert.equal(
    demo.battles.some((b) => b.id === "sample-0"),
    false,
  );
  demo.battles.pop();
  const reloaded = validateBackup(backup(demo));
  assert.equal(upgradeDemoProfile(reloaded), reloaded);
  assert.equal(reloaded.battles.length, 98);
  for (const untouched of [
    { ...p, demo: false },
    { ...p, id: "personal" },
    { ...p, battles: [] },
  ]) {
    assert.equal(upgradeDemoProfile(untouched), untouched);
  }
});

test("the 60 open series demo battles include rich rank, power, medals, teams, replay codes, gear and reviews", () => {
  const demo = example();
  const battles = demo.battles.filter((b) => b.lobby === "bankara_open");
  assert.equal(battles.length, 60);

  assert.equal(battles[0].rankBefore, "S+2");
  assert.equal(battles[59].rankAfter, "S+5");

  const rankUps = battles.filter((b) => b.rankUp);
  assert.equal(rankUps.length, 3);
  for (const b of rankUps) {
    assert.equal(b.result, "win");
    assert.notEqual(b.rankBefore, b.rankAfter);
  }

  for (let i = 0; i < battles.length; i++) {
    const b = battles[i];
    assert.ok(b.rankBefore && b.rankAfter);
    assert.equal(typeof b.rankExpChange, "number");
    assert.ok(Number.isInteger(b.rankExpChange));
    if (b.result === "win") assert.ok((b.rankExpChange ?? 0) > 0);
    else assert.ok((b.rankExpChange ?? 0) < 0);

    assert.equal(b.powerKind, "蛮颓开放分");
    assert.equal(typeof b.powerBefore, "number");
    assert.equal(typeof b.powerAfter, "number");
    if (i > 0) {
      assert.equal(b.powerBefore, battles[i - 1].powerAfter);
      assert.equal(b.rankBefore, battles[i - 1].rankAfter);
    }

    assert.ok(b.medals && b.medals.length >= 1 && b.medals.length <= 3);
    assert.equal(new Set(b.medals).size, b.medals.length);

    assert.equal(b.teams?.length, 2);
    assert.match(b.teams![0].color ?? "", /^#[0-9a-f]{6}$/i);
    assert.match(b.teams![1].color ?? "", /^#[0-9a-f]{6}$/i);

    assert.equal(b.players?.length, 2);
    for (const team of b.players!) {
      assert.equal(team.length, 4);
      for (const player of team) {
        assert.match(player.tag ?? "", /^\d{4}$/);
        assert.ok(player.title && player.title.length > 0);
        assert.equal(player.gear?.length, 3);
        assert.deepEqual(
          player.gear!.map((g) => g.slot),
          ["head", "clothing", "shoes"],
        );
        for (const piece of player.gear!) {
          assert.ok(piece.name && piece.main);
          assert.ok(
            piece.subs && piece.subs.length >= 2 && piece.subs.length <= 3,
          );
        }
      }
    }
  }

  const withReplay = battles.filter((b) => b.replayCode);
  assert.equal(withReplay.length, 12);
  for (const b of withReplay) {
    assert.match(
      b.replayCode!,
      /^R[A-Z0-9]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/,
    );
  }

  const withStreak = battles.filter((b) => (b.teams?.[0]?.streak ?? 0) >= 2);
  assert.ok(withStreak.length > 0);
  for (const b of withStreak) {
    assert.equal(b.result, "win");
    assert.ok(b.teams![0].streak! <= 4);
  }

  const reviewed = battles.filter((b) => b.notes && b.notes.trim().length > 0);
  assert.equal(reviewed.length, 8);
  const favorites = battles.filter((b) => b.favorite);
  assert.equal(favorites.length, 4);
  assert.ok(favorites.every((b) => b.id !== "sample-59"));
});

test("demo coops provide 12 complete Salmon Run shifts without dangling batches", () => {
  const demo = example();
  const coops = demo.coops ?? [];
  assert.equal(coops.length, 12);

  assert.equal(coops.filter((c) => c.rule === "regular").length, 8);
  assert.equal(coops.filter((c) => c.rule === "big_run").length, 2);
  assert.equal(coops.filter((c) => c.rule === "eggstra_work").length, 2);

  const stages = new Set(coops.map((c) => c.stage));
  assert.equal(stages.size, 6);
  assert.ok(
    coops
      .filter((c) => c.rule === "big_run")
      .every((c) => c.stage === "海女美术大学"),
  );

  assert.equal(coops.filter((c) => c.cleared).length, 9);
  const failed = coops.filter((c) => !c.cleared);
  assert.equal(failed.length, 3);
  for (const c of failed) {
    assert.ok(c.extra?.["失败原因"]);
    assert.ok(c.clearedWaves === 1 || c.clearedWaves === 2);
  }

  const kings = coops.filter((c) => c.king);
  assert.equal(kings.length, 4);
  assert.equal(kings.filter((c) => c.kingDefeated === true).length, 2);
  assert.equal(kings.filter((c) => c.kingDefeated === false).length, 2);
  for (const c of kings) {
    assert.ok(c.scales);
    assert.ok(
      (c.scales.bronze ?? 0) + (c.scales.silver ?? 0) + (c.scales.gold ?? 0) >
        0,
    );
  }

  for (const c of coops) {
    assert.equal(c.batch, undefined);
    assert.ok(
      c.hazardLevel !== undefined &&
        c.hazardLevel >= 155 &&
        c.hazardLevel <= 235,
    );
    assert.equal(c.grade, "传说");
    assert.ok(
      c.gradePoint !== undefined && c.gradePoint >= 40 && c.gradePoint <= 260,
    );
    assert.ok(c.waves && c.waves.length >= 2);
    if (c.rule === "eggstra_work") assert.equal(c.waves.length, 5);
    assert.equal(c.players?.length, 4);
    assert.ok(c.players!.some((p) => p.me));
    for (const p of c.players!) {
      assert.ok(p.weapons && p.weapons.length >= 3);
    }
    assert.ok(c.bosses && c.bosses.length >= 5);
  }

  const notedCoops = coops.filter((c) => c.notes && c.favorite);
  assert.equal(notedCoops.length, 3);
});

test("bundled battle and coop artwork", async (t) => {
  const names = new Set(Object.values(weaponNames).flat());
  const shifts = demoCoops();
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    esbuild: { jsx: "automatic" },
  });
  t.after(() => server.close());
  const { WeaponSticker, StatSticker, gameBadge } =
    await server.ssrLoadModule("/plugins/splatoon3/ui/Stickers.tsx");
  const { RuleIcon } = await server.ssrLoadModule("/plugins/splatoon3/ui/RuleIcon.tsx");
  const {
    CoopBossIcon, TideIcon, SalmometerIcon, CoopStageIcon, RescueIcon,
    EggIcon, HazardMaxIcon, LobbyIcon,
  } = await server.ssrLoadModule("/plugins/splatoon3/ui/GameIcons.tsx");
  const assets = await server.ssrLoadModule("/plugins/splatoon3/assets/splatAssets.ts");
  const { resolveCoopScaleImage, resolveOfficialSpecialImage } = assets;

  function checkImage(src: string, minSize: number) {
    assert.match(src, /^\/plugins\/splatoon3\/assets\/splatAssets\/.*\.png$/);
    const png = readFileSync("." + src);
    assert.ok(png.readUInt32BE(16) >= minSize, src);
    assert.ok(png.readUInt32BE(20) >= minSize, src);
  }

  await t.test("规则、比赛和统计标记使用内置高清图", () => {
    const rules = Object.keys(modes).map((mode) => RuleIcon({ mode }).props.src);
    assert.equal(new Set(rules).size, rules.length);
    for (const src of rules) checkImage(src, 128);
    for (const lobby of Object.keys(lobbies)) {
      checkImage(LobbyIcon({ lobby }).props.src, 128);
    }
    for (let index = 0; index < 5; index++) {
      checkImage(StatSticker({ index }).props.src, 96);
    }
    checkImage(gameBadge, 128);
    assert.equal(RuleIcon({ mode: "未知" }), null);
    assert.equal(LobbyIcon({ lobby: "未知" }), null);
  });

  await t.test("各语言别名和素材编号都解析到同一张原图", () => {
    for (const [entries, resolve, minSize] of [
      [BUNDLED_WEAPON_ALIASES, assets.resolveOfficialWeaponImage, 256],
      [BUNDLED_SKILL_ALIASES, assets.resolveOfficialSkillImage, 96],
      [BUNDLED_SUB_ALIASES, assets.resolveOfficialSubImage, 64],
      [BUNDLED_SPECIAL_ALIASES, resolveOfficialSpecialImage, 128],
      [BUNDLED_COOP_ENEMY_ALIASES, assets.resolveCoopEnemyImage, 128],
      [BUNDLED_COOP_SKIN_ALIASES, assets.resolveCoopSkinImage, 128],
      [BUNDLED_BRAND_ALIASES, assets.resolveBrandImage, 64],
    ] as const) {
      for (const [stem, aliases] of entries) {
        const src = resolve(stem);
        checkImage(src, minSize);
        assert.ok(src.endsWith("/" + stem + ".png"), stem);
        for (const alias of aliases) assert.equal(resolve(alias), src, alias);
      }
    }
  });

  await t.test("all weapons", () => {
    const images = new Set();
    for (const [stem, aliases] of Object.entries(weaponNames)) {
      const file = aliases.at(-1);
      for (const name of [stem, ...aliases]) {
        const src = WeaponSticker({ name })?.props.src;
        assert.ok(src?.endsWith("/weapon/" + file + ".png"), name);
        images.add(src);
      }
    }
    assert.equal(images.size, 174);
    assert.match(WeaponSticker({ name: "九六加仑" }).props.src, /Shooter_Heavy_00/);
    assert.equal(WeaponSticker({ name: "未知武器" }), null);
    const specials = new Set(shifts.flatMap(s => s.players!.map(p => p.special!)));
    assert.equal(specials.size, 9);
    for (const name of specials) {
      assert.match(resolveOfficialSpecialImage(name, "coop"), /coopUI/);
      assert.match(resolveOfficialSpecialImage(name), /subspe/);
    }
    for (const shift of shifts) {
      for (const name of shift.suppliedWeapons ?? []) {
        assert.ok(WeaponSticker({ name }), `${shift.id}: supplied ${name}`);
      }
      for (const player of shift.players!) {
        for (const name of player.weapons!) {
          assert.ok(names.has(name) || name.startsWith("熊先生印章"), `${shift.id}: ${name}`);
          assert.ok(WeaponSticker({ name })?.props.src, name);
        }
      }
    }
  });
  await t.test("grizzco rare weapons and night/meter icons", () => {
    for (const name of [
      "熊先生印章爆破枪",
      "熊先生印章防空伞",
      "熊先生印章狙击枪",
      "熊先生印章机动枪",
      "熊先生印章滚筒",
      "熊先生印章泼桶",
      "熊先生印章刮水刀",
      "熊先生印章猎鱼弓",
    ]) {
      assert.ok(WeaponSticker({ name })?.props.src, name);
    }
    assert.ok(WeaponSticker({ name: "随机武器" }), "随机武器");
    assert.ok(WeaponSticker({ name: "黄金随机" }), "黄金随机");
    for (const tide of ["low", "normal", "high"]) {
      const icon = TideIcon({ tide, night: true });
      assert.match(icon.props.className, new RegExp(tide + " night"));
      assert.match(icon.props.children.props.src, /wave-bg/);
    }
    assert.equal(TideIcon({ tide: "unknown" }), null);
    assert.ok(SalmometerIcon({ king: "巨颚" })?.props.src);
    assert.ok(SalmometerIcon({ king: "辰龙" })?.props.src);
    assert.ok(SalmometerIcon({ king: "头目联合" })?.props.src);
    assert.ok(SalmometerIcon({})?.props.src);
    assert.match(resolveCoopScaleImage("gold") ?? "", /UrocoIcon_00/);
    assert.match(resolveCoopScaleImage("silver") ?? "", /UrocoIcon_01/);
    assert.match(resolveCoopScaleImage("bronze") ?? "", /UrocoIcon_02/);
  });
  await t.test("打工原图与场地使用相同标识", () => {
    for (const [stage, key] of [
      ["麦年海洋发电所", "Shakedent"], ["生筋子系统交流道遗址", "Shakehighway"],
      ["时不知鲑烟熏工房", "Shakelift"], ["鲑鱼心脏斗技场", "Shakerail"],
      ["漂浮落难船", "Shakeship"], ["新卷堡", "Shakespiral"], ["鲑坝", "Shakeup"],
    ]) {
      const src = CoopStageIcon({ stage }).props.src;
      assert.match(src, new RegExp(key + "_Lv00"));
      assert.equal(CoopStageIcon({ stage: key.toLowerCase() }).props.src, src);
    }
    assert.equal(CoopStageIcon({ stage: "未知场地" }), null);
    assert.match(EggIcon({ kind: "golden" }).props.src, /gold-ikura/);
    assert.match(EggIcon({ kind: "power" }).props.src, /\/ikura/);
    assert.match(HazardMaxIcon({}).props.src, /CoopClearDangerRateMax/);
    for (const kind of ["rescue", "rescued"]) {
      assert.match(RescueIcon({ kind }).props.src, new RegExp(kind + "-squid"));
      assert.match(RescueIcon({ kind, species: "OCTOLING" }).props.src, new RegExp(kind + "-octo"));
    }
  });
  await t.test("all bosses and kings", () => {
    for (const shift of shifts) {
      const bosses = shift.bosses!.map((boss) => boss.name);
      if (shift.king) bosses.push(shift.king);
      for (const name of bosses) {
        assert.ok(CoopBossIcon({ name }), `${shift.id}: ${name}`);
      }
    }
  });
});

test("demo media replay codes, marks and preset views avoid stage keyword collision and link valid battles", () => {
  const demo = example();
  const battleIds = new Set(demo.battles.map((b) => b.id));

  assert.equal(demo.media.length, 2);
  let totalMarks = 0;
  const linkedBattleIds = new Set<string>();

  for (const m of demo.media) {
    assert.equal(m.kind, "code");
    assert.ok(m.code && m.code.length > 0);
    assert.doesNotMatch([m.name, m.notes, m.code].join(" "), /海女/);
    assert.ok(m.links.length > 0);
    for (const l of m.links) {
      assert.ok(battleIds.has(l.battleId));
      linkedBattleIds.add(l.battleId);
    }
    for (const k of m.marks) {
      totalMarks++;
      assert.doesNotMatch(
        [k.title, k.notes, ...(k.tags ?? [])].join(" "),
        /海女/,
      );
    }
  }

  assert.equal(totalMarks, 4);
  assert.ok(linkedBattleIds.has("sample-58"));
  assert.ok(linkedBattleIds.has("sample-55"));

  const views = demo.prefs.views as { name: string; q: Record<string, unknown> }[];
  assert.equal(views.length, 2);
  assert.equal(views[0].name, "复盘收藏");
  assert.equal(views[1].name, "KO 速胜");
});

test("upgradeVault losslessly upgrades legacy demo-splatoon3 even with media and user edits", () => {
  const fresh = example();
  const strippedBattles = fresh.battles.slice(0,60).map((b) => {
    const copy = { ...b };
    delete copy.rankBefore;
    delete copy.rankAfter;
    delete copy.rankExpChange;
    delete copy.rankUp;
    delete copy.powerBefore;
    delete copy.powerAfter;
    delete copy.powerKind;
    delete copy.medals;
    delete copy.replayCode;
    delete copy.teams;
    copy.players = copy.players?.map((team) =>
      team.map((pl) => {
        const pCopy = { ...pl };
        delete pCopy.tag;
        delete pCopy.title;
        delete pCopy.crown;
        delete pCopy.gear;
        return pCopy;
      }),
    );
    if (copy.id === "sample-12") {
      copy.notes = "用户自定义复盘笔记";
      copy.tags = ["手写标签"];
      copy.favorite = true;
      copy.title = "自定义标题";
      copy.session = "手动场次";
      copy.extra = { 备注: "保留我" };
    }
    return copy;
  });

  const legacyDemo = {
    ...fresh,
    id: "demo-splatoon3",
    demoRulesAdded: undefined,
    name: "我的演示改名",
    coops: undefined,
    battles: strippedBattles,
    media: [
      {
        id: "demo-film-1",
        kind: "video" as const,
        name: "nawabari.webm",
        links: [{ battleId: "sample-59", start: 0 }],
        marks: [],
      },
    ],
    prefs: {
      demoFilms: ["nawabari.webm"],
      scope: { kind: "archive" },
      columns: ["stage", "weapon"],
      dense: true,
    },
  };

  const personal = blank("我的档案");
  const vault: Vault = {
    profiles: [personal, legacyDemo],
    current: legacyDemo.id,
    rev: 3,
  };

  const upgraded = upgradeVault(vault);
  assert.notEqual(upgraded, vault);
  assert.equal(upgraded.profiles[0], personal);

  const demo = upgraded.profiles[1];
  assert.equal(demo.coops?.length, 12);
  assert.equal(demo.battles.length, 100);
  assert.equal(demo.name, "我的演示改名");
  assert.equal(demo.media.length, 1);
  assert.equal(demo.media[0].id, "demo-film-1");
  assert.deepEqual(demo.prefs.demoFilms, ["nawabari.webm"]);
  assert.deepEqual(demo.prefs.scope, { kind: "archive" });
  assert.deepEqual(demo.prefs.columns, ["stage", "weapon"]);
  assert.equal(demo.prefs.dense, true);
  assert.equal((demo.prefs.views as unknown[])?.length, 2);

  for (const b of demo.battles.slice(0,60)) {
    assert.ok(b.rankBefore && b.rankAfter);
    assert.equal(typeof b.rankExpChange, "number");
    assert.equal(b.powerKind, "蛮颓开放分");
    assert.equal(typeof b.powerBefore, "number");
    assert.equal(typeof b.powerAfter, "number");
    assert.ok(b.medals && b.medals.length >= 1);
    assert.equal(b.teams?.length, 2);
    for (const team of b.players ?? []) {
      for (const pl of team) {
        assert.match(pl.tag ?? "", /^\d{4}$/);
        assert.ok(pl.title);
        assert.equal(pl.gear?.length, 3);
      }
    }
  }

  const edited = demo.battles.find((b) => b.id === "sample-12")!;
  assert.equal(edited.notes, "用户自定义复盘笔记");
  assert.deepEqual(edited.tags, ["手写标签"]);
  assert.equal(edited.favorite, true);
  assert.equal(edited.title, "自定义标题");
  assert.equal(edited.session, "手动场次");
  assert.deepEqual(edited.extra, { 备注: "保留我" });
  assert.ok(edited.replayCode);

  // Calling upgradeVault a second time is idempotent
  assert.equal(upgradeVault(upgraded), upgraded);
});

test("upgradeDemoProfile repairs only legacy demo coop names and weapons", () => {
  const demo = example();
  demo.id = "demo-splatoon3";
  const legacy = ["我", "浪花", "阿鲑", "海盐", "潮汐", "浮标"];
  const shifts = demo.coops!;
  const imported = {
    ...structuredClone(shifts[0]),
    id: "import-1",
    players: [{ name: "我", weapons: ["洗洁精"] }],
  };
  shifts.push(imported);
  Object.assign(shifts[0], {
    notes: "保留笔记",
    tags: ["自定义"],
    favorite: false,
  });
  shifts[0].players![2].name = "自定义队友";
  shifts[0].players![2].weapons![0] = "新叶射击枪";
  const expected = structuredClone(shifts);
  const oldWeapons = new Map([
    ["回旋泼桶", "洗洁精"],
    [".96加仑", "九六加仑"],
    ["飞溅泼桶", "斯普拉泼桶"],
    ["远距爆破枪", "长热泡枪"],
    ["桶装旋转枪", "重桶旋转枪"],
    ["双重清洁枪", "双枪杜宾"],
  ]);
  for (const shift of shifts) {
    if (!shift.id.startsWith("demo-coop-")) continue;
    for (const player of shift.players!) {
      delete player.special;
      delete player.uniform;
      delete player.tag;
      delete player.title;
      delete player.nameplate;
      player.weapons = player.weapons!.map((w) => oldWeapons.get(w) ?? w);
    }
    delete shift.suppliedWeapons;
    delete shift.jobPoint;
    delete shift.jobScore;
    delete shift.jobRate;
    delete shift.jobBonus;
    for (const w of shift.waves ?? []) delete w.specialUses;
  }
  assert.deepEqual(upgradeDemoProfile(demo).coops, expected);
  for (const [i, name] of legacy.entries()) shifts[i].players![i % 4].name = name;

  const upgraded = upgradeDemoProfile(demo);
  assert.deepEqual(upgraded.coops, expected);
  assert.equal(upgraded.coops!.at(-1), imported);
  assert.equal(shifts[0].players![0].name, "我");
  assert.equal(upgradeDemoProfile(upgraded), upgraded);
});

test("upgradeDemoProfile respects explicitly cleared coops [] and views []", () => {
  const demo = example();
  demo.id = "demo-splatoon3";
  demo.coops = [];
  demo.prefs = { views: [] };

  const upgraded = upgradeDemoProfile(demo);
  assert.equal(upgraded, demo);
  assert.deepEqual(upgraded.coops, []);
  assert.deepEqual(upgraded.prefs.views, []);
});

test("演示轮换只更新原配发，保留笔记及自改的武器", () => {
  const demo = example();
  demo.id = "demo-splatoon3";
  const c = demo.coops!.find(c => c.id === "demo-coop-10")!;
  const old = ["新叶射击枪", "电动马达滚筒", "桶装旋转枪", "双重清洁枪"];
  c.suppliedWeapons = old;
  c.notes = "保留这条";
  c.players!.forEach((p, i) => {
    p.weapons = [0, 1, 2].map(j => old[(i + j) % 4]);
  });
  const fresh = upgradeDemoProfile(demo).coops!.find(s => s.id === c.id)!;
  assert.equal(fresh.notes, c.notes);
  assert.deepEqual(fresh.suppliedWeapons, Array(4).fill("随机武器"));
  c.players![0].weapons![0] = "斯普拉射击枪";
  assert.deepEqual(upgradeDemoProfile(demo).coops!.find(s => s.id === c.id), c);
});

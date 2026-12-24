import test from "node:test";
import assert from "node:assert/strict";
import weaponNames from "../src/weaponNames.json" with { type: "json" };
import { tallyAbilities, weaponKit } from "../src/weaponKits";

test("weaponKit 覆盖 weaponNames.json 全部 174 把武器且别名均可解析", () => {
  const stems = Object.keys(weaponNames);
  assert.equal(stems.length, 174);
  for (const stem of stems) {
    const kit = weaponKit(stem);
    assert.ok(kit?.sub && kit?.special, `missing kit for ${stem}`);
    for (const alias of weaponNames[stem as keyof typeof weaponNames]) {
      const aliasKit = weaponKit(alias);
      assert.deepEqual(aliasKit, kit, `alias mismatch for ${alias}`);
    }
  }
});

test("tallyAbilities 正确按主10AP副3AP统计并排序", () => {
  const tally = tallyAbilities([
    {
      slot: "head",
      main: "回归",
      subs: ["游泳速度提升", "超级跳跃时间缩短", "副武器影响减轻"],
    },
    {
      slot: "clothing",
      main: "忍者鱿鱼",
      subs: ["游泳速度提升", "游泳速度提升", "副武器影响减轻"],
    },
    {
      slot: "shoes",
      main: "隐身跳跃",
      subs: ["对手墨汁影响减轻", "游泳速度提升", "超级跳跃时间缩短"],
    },
  ]);
  const swim = tally.find((x) => x.name === "游泳速度提升");
  assert.deepEqual(swim, {
    name: "游泳速度提升",
    mains: 0,
    subs: 4,
    ap: 12,
    mainOnly: false,
    notation: "0.4",
  });
  const ninja = tally.find((x) => x.name === "忍者鱿鱼");
  assert.equal(ninja?.ap, 10);
  assert.equal(ninja?.mainOnly, true);
  assert.equal(tally[0].name, "游泳速度提升");
});

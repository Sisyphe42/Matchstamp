import test from "node:test";
import assert from "node:assert/strict";
import weaponNames from "../plugins/splatoon3/data/weaponNames.json" with { type: "json" };
import { tallyAbilities, weaponKit } from "../plugins/splatoon3/model/weaponKits";
import { parseSplatNet } from "../plugins/splatoon3/import/splatnetExport";

test("parseSplatNet 解析铭牌底图 ID、文字色、3 枚徽章与装备品牌", async () => {
  const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
  const sample = {
    type: "VS",
    s3siVersion: "0.6.2",
    data: {
      type: "VsInfo",
      detail: {
        id: b64("VsHistoryDetail-u-demo:RECENT:20260912T120000_00000000-0000-0000-0000-000000000001"),
        playedTime: "2026-09-12T12:00:00Z",
        duration: 180,
        judgement: "WIN",
        knockout: "WIN",
        vsRule: { rule: "AREA" },
        vsMode: { mode: "BANKARA", id: b64("VsMode-2") },
        bankaraMatch: { mode: "OPEN" },
        vsStage: { name: "金眼鲷美术馆" },
        myTeam: {
          result: { score: 100 },
          players: [
            {
              name: "Sisyphe",
              isMyself: true,
              nameId: "2158",
              byname: "真实存在的真实",
              weapon: {
                name: "斯普拉滚筒",
                subWeapon: { name: "冰壶炸弹" },
                specialWeapon: { name: "巨大防护罩" },
              },
              paint: 875,
              result: { kill: 11, assist: 1, death: 2, special: 2 },
              nameplate: {
                background: {
                  id: b64("NameplateBackground-11016"),
                  textColor: { r: 1, g: 0.5, b: 0, a: 1 },
                },
                badges: [
                  { id: b64("Badge-4100801") },
                  null,
                  { id: b64("Badge-3102001") },
                ],
              },
              headGear: {
                name: "飞行员护目镜",
                brand: { name: "锻造" },
                primaryGearPower: { name: "回归" },
                additionalGearPowers: [{ name: "游泳速度提升" }],
              },
            },
          ],
        },
        otherTeams: [
          {
            result: { score: 20 },
            players: [
              {
                name: "对手",
                isMyself: false,
                weapon: { name: "斯普拉射击枪" },
                paint: 500,
                result: { kill: 2, assist: 0, death: 5, special: 1 },
              },
            ],
          },
        ],
      },
    },
  };
  const parsed = await parseSplatNet(sample);
  assert.equal(parsed.rows.length, 1);
  const me = parsed.rows[0].players?.[0]?.[0];
  assert.equal(me?.sub, "冰壶炸弹");
  assert.equal(me?.special, "巨大防护罩");
  assert.deepEqual(me?.nameplate, {
    background: "11016",
    textColor: "#ff8000",
    badges: ["4100801", null, "3102001"],
  });
  assert.equal(me?.gear?.[0]?.name, "飞行员护目镜");
  assert.equal(me?.gear?.[0]?.brand, "锻造");
});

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

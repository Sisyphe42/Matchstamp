import { useEffect, useState } from "react";

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_'"’·\-()（）]/gu, "");

const bundledGearFiles = import.meta.glob<string>(
  "./splatAssets/gear/*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledNplFiles = import.meta.glob<string>(
  "./splatAssets/npl/*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledBadgeFiles = import.meta.glob<string>(
  "./splatAssets/badge/*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledMedalFiles = import.meta.glob<string>(
  "./splatAssets/medal/*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledBrandFiles = import.meta.glob<string>(
  "./splatAssets/brand/*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledSkillFiles = import.meta.glob<string>(
  "./splatAssets/skill/*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledSubSpeFiles = import.meta.glob<string>(
  "./splatAssets/subspe/*.png",
  { eager: true, import: "default", query: "?url" },
);
const coopSpecialFiles = import.meta.glob<string>(
  "./splatAssets/coopUI/Wsp_*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledWeaponFiles = import.meta.glob<string>(
  "./splatAssets/weapon/*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledCoopFiles = import.meta.glob<string>(
  "./splatAssets/coop/*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledCoopEnemyFiles = import.meta.glob<string>(
  "./splatAssets/coopEnemy/*.png",
  { eager: true, import: "default", query: "?url" },
);
const bundledCoopSkinFiles = import.meta.glob<string>(
  "./splatAssets/coopSkin/*.png",
  { eager: true, import: "default", query: "?url" },
);

function byStem(globMap: Record<string, string>) {
  const out = new Map<string, string>();
  for (const [p, url] of Object.entries(globMap)) {
    const file = p.split("/").pop()!;
    const stem = file.replace(/\.png$/i, "");
    out.set(stem, url);
    out.set(file, url);
  }
  return out;
}

const gearByStem = byStem(bundledGearFiles);
const nplByStem = byStem(bundledNplFiles);
const badgeByStem = byStem(bundledBadgeFiles);
const medalByStem = byStem(bundledMedalFiles);
const brandByStem = byStem(bundledBrandFiles);
const skillByStem = byStem(bundledSkillFiles);
const subSpeByStem = byStem(bundledSubSpeFiles);
const weaponByStem = byStem(bundledWeaponFiles);
const coopByStem = byStem(bundledCoopFiles);
const coopEnemyByStem = byStem(bundledCoopEnemyFiles);
const coopSkinByStem = byStem(bundledCoopSkinFiles);

const BUNDLED_GEAR_ALIASES: [string, string[]][] = [
  ["Hed_CAP000", ["海胆BB帽", "Urchins Cap", "1000"]],
  ["Hed_EYE002", ["飞行员护目镜", "Pilot Goggles", "3002"]],
  ["Hed_HDP000", ["工作室耳机", "Studio Headphones", "5000"]],
  ["Clt_PRK014", ["巴哈连帽上衣 天蓝色", "Sudadera Celeste", "10014"]],
  ["Clt_TES067", ["无法无天T恤配手链", "Annaki Bracelet Tee", "1067"]],
  ["Clt_VST012", ["长腿护甲 莱姆绿", "Lime Battlecrab Shell", "9012"]],
  ["Shs_BOT020", ["磨砂皮革靴xSJ", "Skipjack Work Boots", "6020"]],
  ["Shs_BOT025", ["摇滚靴 粉红色", "Punk Pinks", "6025"]],
  ["Shs_SHT026", ["虾蛄关节运动鞋", "Blue Shrimpsiders", "3026"]],
];

const BUNDLED_NPL_ALIASES: [string, string[], string][] = [
  ["Npl_Coop_Season07_Lv03", ["2303", "NameplateBackground-2303"], "#0f0600"],
  ["Npl_Coop_Season03_Lv01", ["2101", "NameplateBackground-2101"], "#ffffff"],
  ["Npl_Coop_Season01_Lv01", ["2001", "NameplateBackground-2001"], "#ffffff"],
  ["Npl_Coop_Season01_Lv03", ["2003", "NameplateBackground-2003"], "#ffffff"],
  ["Npl_Coop_Season01_Lv04", ["2004", "NameplateBackground-2004"], "#ffffff"],
  ["Npl_Coop_Season05_Lv02", ["2202", "NameplateBackground-2202"], "#ffffff"],
  ["Npl_Catalog_Season01_Lv01", ["11001", "NameplateBackground-11001"], "#011f66"],
  ["Npl_Catalog_Season01_Lv02", ["11002", "NameplateBackground-11002"], "#8f102c"],
  ["Npl_Catalog_Season01_Lv03", ["11003", "NameplateBackground-11003"], "#bc4d01"],
  ["Npl_Catalog_Season01_Lv04", ["11004", "NameplateBackground-11004"], "#4092c5"],
  ["Npl_Catalog_Season01_Lv15", ["11015", "NameplateBackground-11015"], "#070200"],
  ["Npl_Catalog_Season01_Lv16", ["11016", "NameplateBackground-11016"], "#f9e0ff"],
];

const BUNDLED_BADGE_ALIASES: [string, string[]][] = [
  ["Badge_CoopGrade_Normal_Shakeup_Lv00", ["5000010", "Badge-5000010"]],
  ["Badge_CoopGrade_Normal_Shakespiral_Lv00", ["5000020", "Badge-5000020"]],
  ["Badge_CoopGrade_Normal_Shakelift_Lv00", ["5000040", "Badge-5000040"]],
  ["Badge_CoopGrade_Normal_Shakeship_Lv00", ["5000060", "Badge-5000060"]],
  ["Badge_CoopGrade_Normal_Shakedent_Lv00", ["5000070", "Badge-5000070"]],
  ["Badge_CoopGrade_Normal_Shakehighway_Lv00", ["5000080", "Badge-5000080"]],
  ["Badge_CoopGrade_Normal_Shakerail_Lv00", ["5000090", "Badge-5000090"]],
  ["Badge_CoopClearDangerRateMax", ["5110000", "Badge-5110000"]],
  ["Badge_CoopBossKillNum_SakelienGiant_Lv00", ["5210000", "Badge-5210000"]],
  ["Badge_CoopBossKillNum_SakeRope_Lv00", ["5210100", "Badge-5210100"]],
  ["Badge_CoopBossKillNum_SakeJaw_Lv00", ["5210200", "Badge-5210200"]],
  ["Badge_CoopKillTripleBoss_Lv00", ["5211000", "Badge-5211000"]],
  ["Badge_CoopBigRunTrophy_Lv00", ["5220000", "Badge-5220000"]],
  ["Badge_CoopContestTrophy_Lv00", ["5230000", "Badge-5230000"]],
  ["Badge_CatalogueLevel_Lv00", ["3102000", "Badge-3102000", "CatalogueLevel_Lv00"]],
  ["Badge_CatalogueLevel_Lv01", ["3102001", "Badge-3102001", "CatalogueLevel_Lv01"]],
  ["Badge_PlayerRank_Lv00", ["4100800", "Badge-4100800", "PlayerRank_Lv00"]],
  ["Badge_PlayerRank_Lv01", ["4100801", "Badge-4100801", "PlayerRank_Lv01"]],
  ["Badge_XRank_Lv02", ["XRank_Lv02"]],
  ["Badge_XPower_Atlantic_Lv00", ["XPower_Atlantic_Lv00"]],
  ["Badge_Fest10xBattle_Win_Lv02", ["Fest10xBattle_Win_Lv02"]],
];

const BUNDLED_BRAND_ALIASES: [string, string[]][] = [
  ["B00", ["战斗鱿鱼", "SquidForce", "バトロイカ"]],
  ["B01", ["时雨", "Zink", "アイロニック"]],
  ["B02", ["海月", "Krak-On", "クラーゲス"]],
  ["B03", ["罗肯贝格", "Rockenberg", "ロッケンベルグ"]],
  ["B04", ["泽酷", "Zekko", "エゾッコ"]],
  ["B05", ["锻品", "Forge", "フォーリマ"]],
  ["B06", ["暖流", "Firefin", "ホッコリー"]],
  ["B07", ["帆立", "Skalop", "ホタックス"]],
  ["B08", ["寺门", "Splash Mob", "ジモン"]],
  ["B09", ["时髦", "Inkline", "シグレニ"]],
  ["B10", ["艾洛眼", "Tentatek", "アロメ"]],
  ["B11", ["暇古", "Takoroka", "ヤコ"]],
  ["B15", ["无法无天", "Annaki", "アナアキ"]],
  ["B16", ["鱿皇", "Enperry", "エンペリー"]],
  ["B17", ["剑尖鱿", "Toni Kensa", "タタキケンサキ"]],
  ["B18", ["泽酷×锻品", "Z+F", "エゾッコリー"]],
  ["B19", ["散寿司", "Barazushi", "バラズシ"]],
  ["B20", ["七轮", "Emberz", "シチリン"]],
  ["B97", ["熊先生商会", "Grizzco", "クマサン商会"]],
  ["B98", ["鱼干制造", "Cuttlegear", "アタリメイド"]],
  ["B99", ["amiibo"]],
];

const BUNDLED_WEAPON_ALIASES: [string, string[]][] = [
  ["Shooter_Normal_00", ["斯普拉射击枪", "Splattershot", "スプラシューター"]],
  ["Shooter_First_00", ["新叶射击枪", "Splattershot Jr.", "わかばシューター"]],
  ["Shooter_Precision_00", ["窄域标记枪", "Splash-o-matic", "シャープマーカー"]],
  ["Shooter_Long_00", ["喷射清洁枪", "Jet Squelcher", "ジェットスイーパー"]],
  ["Shooter_Heavy_01", [".96加仑", ".96 Gal", ".96ガロン", "九六加仑"]],
  ["Roller_Normal_00", ["斯普拉滚筒", "Splat Roller", "スプラローラー"]],
  ["Roller_Heavy_00", ["电动马达滚筒", "Dynamo Roller", "ダイナモローラー"]],
  ["Roller_Compact_00", ["碳纤维滚筒", "Carbon Roller", "カーボンローラー"]],
  ["Charger_Normal_00", ["斯普拉蓄力狙击枪", "Splat Charger", "スプラチャージャー"]],
  ["Slosher_Strong_00", ["飞溅泼桶", "Slosher", "バケットスロッシャー", "斯普拉泼桶"]],
  ["Slosher_Launcher_00", ["回旋泼桶", "Sloshing Machine", "スクリュースロッシャー", "洗洁精"]],
  ["Blaster_Long_00", ["远距爆破枪", "Range Blaster", "ロングブラスター", "长热泡枪"]],
  ["Spinner_Standard_00", ["桶装旋转枪", "Heavy Splatling", "バレルスピナー", "重桶旋转枪"]],
  ["Maneuver_Normal_00", ["斯普拉机动枪", "Splat Dualies", "スプラマニューバー"]],
  ["Maneuver_Dual_00", ["双重清洁枪", "Dualie Squelchers", "デュアルスイーパー", "双枪杜宾"]],
  ["Stringer_Normal_00", ["三发猎鱼弓", "Tri-Stringer", "トライストリンガー"]],
  ["Blaster_Bear", ["熊先生印章爆破枪", "Grizzco Blaster", "クマサン印のブラスター", "熊泡"]],
  ["Charger_Bear", ["熊先生印章狙击枪", "Grizzco Charger", "クマサン印のチャージャー", "熊狙"]],
  ["Maneuver_Bear", ["熊先生印章机动枪", "Grizzco Dualies", "クマサン印のマニューバー", "熊双"]],
  ["Roller_Bear", ["熊先生印章滚筒", "Grizzco Roller", "クマサン印のローラー", "熊滚"]],
  ["Saber_Bear", ["熊先生印章刮水刀", "Grizzco Splatana", "クマサン印のワイパー", "熊刀"]],
  ["Shelter_Bear", ["熊先生印章防空伞", "Grizzco Brella", "クマサン印のシェルター", "熊伞"]],
  ["Slosher_Bear", ["熊先生印章泼桶", "Grizzco Slosher", "クマサン印のスロッシャー", "熊桶"]],
  ["Stringer_Bear", ["熊先生印章猎鱼弓", "Grizzco Stringer", "クマサン印のストリンガー", "熊弓"]],
];

const BUNDLED_COOP_ENEMY_ALIASES: [string, string[]][] = [
  ["SakelienGiant", ["横纲", "cohozuna", "yokozuna", "オカシラシャケヨコヅナ"]],
  ["SakeRope", ["辰龙", "horrorboros", "tatsu"]],
  ["SakeJaw", ["巨颚", "megalodontia", "joe"]],
  ["SakelienBomber", ["炸弹鱼", "爆弹", "steelhead", "bakudan"]],
  ["SakelienCupTwins", ["垫肩飞鱼", "flyfish", "katapad"]],
  ["SakelienShield", ["铁板鱼", "scrapper", "teppan"]],
  ["SakelienSnake", ["蛇鱼", "steeleel", "hebi"]],
  ["SakelienTower", ["高塔鱼", "高塔", "stinger", "tower"]],
  ["Sakediver", ["鼹鼠鱼", "maws", "mogura"]],
  ["Sakerocket", ["蝙蝠鱼", "drizzler", "koumori"]],
  ["SakePillar", ["柱鱼", "fishstick", "hashira"]],
  ["SakeDolphin", ["潜水鱼", "潜鱼", "flipperflopper", "diver"]],
  ["SakeArtillery", ["铁球鱼", "bigshot", "tekkyu"]],
  ["SakeSaucer", ["锅盖鱼", "slamminlid", "nabebuta", "nabebuyta"]],
  ["SakelienGolden", ["金鲑鱼", "goldie"]],
  ["Sakedozer", ["烤架鱼", "烤架鱼进发", "griller"]],
  ["SakeBigMouth", ["泥鲑鱼", "泥鲑鱼喷发", "mudmouth"]],
  ["SakeCopter", ["走私鱼", "走私鱼来袭", "直升机鲑鱼", "chinook", "mothership"]],
];

const BUNDLED_COOP_SKIN_ALIASES: [string, string[]][] = [
  ["COP001", ["打工连身工作服橘色", "打工连身工作服 橘色", "Orange Slopsuit"]],
  ["COP002", ["打工连身工作服绿色", "打工连身工作服 绿色", "Green Slopsuit"]],
  ["COP003", ["打工连身工作服黄色", "打工连身工作服 黄色", "Yellow Slopsuit"]],
  ["COP004", ["打工连身工作服粉红色", "打工连身工作服 粉红色", "Pink Slopsuit"]],
  ["COP018", ["打工连身工作服银色", "打工连身工作服 银色", "Silver Slopsuit"]],
  ["COP019", ["打工连身工作服金色", "打工连身工作服 金色", "Gold Slopsuit"]],
  ["COP022", ["打工连身工作服新叶", "打工连身工作服 新叶", "Brand-New Slopsuit"]],
];

const BUNDLED_SKILL_ALIASES: [string, string[]][] = [
  ["ComeBack", ["回归", "反扑", "comeback"]],
  ["SquidMoveSpatter_Reduction", ["忍者鱿鱼", "鱿鱼忍者", "ninjasquid"]],
  ["SuperJumpSign_Hide", ["隐身跳跃", "stealthjump"]],
  ["SquidMove_Up", ["游泳速度提升", "游速", "swimspeedup"]],
  ["HumanMove_Up", ["人类移动速度提升", "走速", "runspeedup"]],
  ["JumpTime_Save", ["超级跳跃时间缩短", "快跳", "quicksuperjump"]],
  ["SubEffect_Reduction", ["副武器影响减轻", "防爆", "subresistanceup", "bombdefenseup", "bombresist"]],
  ["OpInkEffect_Reduction", ["对手墨汁影响减轻", "安全鞋", "inkresistanceup", "inkresist"]],
  ["MainInk_Save", ["主武器效率提升", "主省", "inksavermain", "mainsaver"]],
  ["SubInk_Save", ["副武器效率提升", "副省", "inksaversub", "subsaver"]],
  ["InkRecovery_Up", ["墨汁回复力提升", "墨回", "inkrecoveryup", "inkrecovery"]],
  ["SpecialIncrease_Up", ["特殊武器增加量提升", "大招增加", "specialchargeup"]],
  ["RespawnSpecialGauge_Save", ["特殊武器减少量降低", "大招减少", "specialsaver"]],
  ["SpecialSpec_Up", ["特殊武器性能提升", "大招性能", "specialpowerup"]],
  ["SubSpec_Up", ["副武器性能提升", "副性能", "subpowerup"]],
  ["RespawnTime_Save", ["复活时间缩短", "复短", "quickrespawn"]],
  ["Action_Up", ["行动强化", "intensifyaction"]],
  ["ObjectEffect_Up", ["对物体攻击力提升", "对物", "objectshredder"]],
  ["EndAllUp", ["最后冲刺", "lastditcheffort"]],
  ["StartAllUp", ["开局冲刺", "openinggambit"]],
  ["MinorityUp", ["逆境强化", "tenacity"]],
  ["ThermalInk", ["热力墨汁", "热感墨汁", "thermalink"]],
  ["DeathMarking", ["复仇", "haunt"]],
  ["Exorcist", ["复活惩罚", "复生惩罚", "respawnpunisher"]],
  ["SomersaultLanding", ["受身术", "droproller"]],
  ["ExSkillDouble", ["追加装备能力倍增", "abilitydoubler", "2xability"]],
];

const BUNDLED_SUB_ALIASES: [string, string[]][] = [
  ["Wsb_Bomb_Splash00", ["斯普拉炸弹", "三角雷", "splatbomb", "splashbomb"]],
  ["Wsb_Bomb_Suction00", ["吸盘炸弹", "吸盘雷", "suctionbomb", "kyubanbomb"]],
  ["Wsb_Bomb_Quick00", ["快速炸弹", "水球", "burstbomb", "quickbomb"]],
  ["Wsb_Bomb_Curling00", ["冰壶炸弹", "冰壶", "curlingbomb"]],
  ["Wsb_Bomb_Robot00", ["机器人炸弹", "小鸡雷", "autobomb", "robotbomb"]],
  ["Wsb_Bomb_Fizzy00", ["碳酸炸弹", "碳酸雷", "fizzybomb", "tansanbomb"]],
  ["Wsb_Bomb_Torpedo00", ["鱼雷", "torpedo"]],
  ["Wsb_Beacon00", ["跳跃信标", "信标", "squidbeakon", "beakon", "jumpbeacon"]],
  ["Wsb_PointSensor00", ["定点侦测器", "标点", "pointsensor"]],
  ["Wsb_Trap00", ["墨汁陷阱", "地雷", "陷阱", "inkmine", "trap"]],
  ["Wsb_PoisonMist00", ["剧毒雾", "毒雾", "toxicmist", "poisonmist"]],
  ["Wsb_LineMarker00", ["标线器", "飞镖", "anglemarker", "angleshooter", "linemarker"]],
  ["Wsb_Shield00", ["斯普拉防护墙", "雨帘", "水帘", "splashwall", "splashshield"]],
  ["Wsb_Sprinkler00", ["洒水器", "花洒", "sprinkler"]],
];

const BUNDLED_SPECIAL_ALIASES: [string, string[]][] = [
  ["Wsp_SpUltraShot00", ["终极发射", "大炮", "trizooka", "ultrashot"]],
  ["Wsp_SpGreatBarrier00", ["巨大防护罩", "防护罩", "大盾", "bigbubbler", "greatbarrier"]],
  ["Wsp_SpSuperHook00", ["触手喷射", "触手", "zipcaster", "shokuwander"]],
  ["Wsp_SpMultiMissile00", ["多重导弹", "导弹", "tentamissiles", "tentamissles", "missile"]],
  ["Wsp_SpInkStorm00", ["墨雨云", "下雨", "inkstorm", "amefurashi"]],
  ["Wsp_SpNiceBall00", ["赞气弹", "元气弹", "booyahbomb", "nicedama"]],
  ["Wsp_SpShockSonar00", ["弹跳声呐", "声呐", "wavebreaker", "hopsonar"]],
  ["Wsp_SpBlower00", ["吸墨机", "吸尘器", "inkvac", "kyuinki"]],
  ["Wsp_SpMicroLaser00", ["扩音器镭射5.1ch", "扩音器镭射51ch", "扩音器", "killerwail51", "killerway50", "megaphone51"]],
  ["Wsp_SpJetpack00", ["喷射背包", "背包", "inkjet", "jetpack"]],
  ["Wsp_SpUltraStamp00", ["终极印章", "锤子", "印章", "ultrastamp", "ultra_hanko", "ultrahanko"]],
  ["Wsp_SpChariot00", ["螃蟹坦克", "螃蟹", "crabtank", "kanitank"]],
  ["Wsp_SpSkewer00", ["鲨鱼坐骑", "鲨鱼", "reefslider", "sameride"]],
  ["Wsp_SpTripleTornado00", ["三重龙卷风", "龙卷风", "tripleinkstrike", "tripletornado"]],
  ["Wsp_SpEnergyStand00", ["能量站", "饮料机", "tacticooler", "energystand"]],
  ["Wsp_SpFirework00", ["诱饵烟花", "烟花", "superchump", "decoy"]],
  ["Wsp_SpCastle00", ["帝王鱿鱼", "大王乌贼", "krakenroyale", "kraken", "teioika"]],
  ["Wsp_SpSuperLanding00", ["终极着陆", "三拳", "triplesplashdown", "ultrachakuchi"]],
  ["Wsp_SpChimney00", ["浮墨幕墙", "墨幕", "墨墙", "splattercolorscreen", "suminagasheet"]],
];

function buildAliasMap(
  source: Map<string, string>,
  entries: [string, string[]][],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const [stem, aliases] of entries) {
    const url = source.get(stem);
    if (!url) continue;
    map.set(norm(stem), url);
    for (const a of aliases) map.set(norm(a), url);
  }
  return map;
}

const gearMap = buildAliasMap(gearByStem, BUNDLED_GEAR_ALIASES);
const badgeMap = buildAliasMap(badgeByStem, BUNDLED_BADGE_ALIASES);
const brandMap = buildAliasMap(brandByStem, BUNDLED_BRAND_ALIASES);
const weaponMap = buildAliasMap(weaponByStem, BUNDLED_WEAPON_ALIASES);
const skillMap = buildAliasMap(skillByStem, BUNDLED_SKILL_ALIASES);
const subMap = buildAliasMap(subSpeByStem, BUNDLED_SUB_ALIASES);
const coopSpecialMap = buildAliasMap(byStem(coopSpecialFiles), BUNDLED_SPECIAL_ALIASES);
const specialMap = buildAliasMap(subSpeByStem, BUNDLED_SPECIAL_ALIASES);
const coopEnemyMap = buildAliasMap(coopEnemyByStem, BUNDLED_COOP_ENEMY_ALIASES);
const coopSkinMap = buildAliasMap(coopSkinByStem, BUNDLED_COOP_SKIN_ALIASES);

const nplMap = new Map<string, { url: string; textColor?: string }>();
for (const [stem, aliases, textColor] of BUNDLED_NPL_ALIASES) {
  const url = nplByStem.get(stem);
  if (!url) continue;
  nplMap.set(norm(stem), { url, textColor });
  for (const a of aliases) nplMap.set(norm(a), { url, textColor });
}

type LocalAssetIndex = {
  gear: Record<string, string>;
  npl: Record<string, { file: string; textColor?: string }>;
  badge: Record<string, string>;
  brand?: Record<string, string>;
  weapon?: Record<string, string>;
  coopSkin?: Record<string, string>;
};

let localIndex: LocalAssetIndex | null = null;
let localIndexPromise: Promise<LocalAssetIndex | null> | null = null;

function canUseLocalServer(): boolean {
  if (typeof window === "undefined") return false;
  const { protocol, hostname } = window.location;
  return (
    (protocol === "http:" || protocol === "https:") &&
    (hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]")
  );
}

export function loadLocalSplatIndex(): Promise<LocalAssetIndex | null> {
  if (localIndex) return Promise.resolve(localIndex);
  if (!canUseLocalServer()) return Promise.resolve(null);
  if (!localIndexPromise) {
    localIndexPromise = fetch("/__matchstamp/splat-assets/index.json")
      .then((r) => (r.ok ? (r.json() as Promise<LocalAssetIndex>) : null))
      .then((data) => {
        if (data && typeof data === "object") localIndex = data;
        return localIndex;
      })
      .catch(() => null);
  }
  return localIndexPromise;
}

export function useSplatAssetsReady(): boolean {
  const [ready, setReady] = useState(Boolean(localIndex));
  useEffect(() => {
    if (localIndex) {
      setReady(true);
      return;
    }
    let alive = true;
    void loadLocalSplatIndex().then((idx) => {
      if (alive && idx) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

export function resolveGearImage(name?: string): string | undefined {
  if (!name?.trim()) return undefined;
  const k = norm(name);
  const bundled = gearMap.get(k);
  if (bundled) return bundled;
  const localFile = localIndex?.gear?.[k];
  if (localFile) return `/__matchstamp/splat-assets/gear/${localFile}`;
  return undefined;
}

export function resolveBrandImage(brand?: string): string | undefined {
  if (!brand?.trim()) return undefined;
  const k = norm(brand);
  const bundled = brandMap.get(k);
  if (bundled) return bundled;
  const localFile = localIndex?.brand?.[k];
  if (localFile) return `/__matchstamp/splat-assets/brand/${localFile}`;
  return undefined;
}

export function resolveOfficialWeaponImage(name?: string): string | undefined {
  if (!name?.trim()) return undefined;
  const k = norm(name);
  const bundled = weaponMap.get(k);
  if (bundled) return bundled;
  const localFile = localIndex?.weapon?.[k];
  if (localFile) return `/__matchstamp/splat-assets/weapon/${localFile}`;
  return undefined;
}

export function resolveOfficialSubImage(name?: string): string | undefined {
  if (!name?.trim()) return undefined;
  return subMap.get(norm(name));
}

export function resolveOfficialSpecialImage(
  name?: string,
  mode: "battle" | "coop" = "battle",
): string | undefined {
  if (!name?.trim()) return undefined;
  const key = norm(name);
  return (mode === "coop" ? coopSpecialMap.get(key) : undefined) ?? specialMap.get(key);
}

export function resolveOfficialSkillImage(name?: string): string | undefined {
  if (!name?.trim()) return skillByStem.get("Unknown");
  return skillMap.get(norm(name)) || skillByStem.get("Unknown");
}

export function resolveMedalImage(tier: "gold" | "silver"): string | undefined {
  return medalByStem.get(tier === "gold" ? "IconMedal_00" : "IconMedal_01");
}

export function resolveCrownImage(crown?: string): string | undefined {
  if (!crown?.trim()) return undefined;
  const isFest = /fest|100|333/i.test(crown);
  return badgeByStem.get(
    isFest ? "Badge_Fest10xBattle_Win_Lv02" : "Badge_XRank_Lv02",
  );
}

export function resolveNameplateBackground(
  id?: string,
): { url: string; textColor?: string } | undefined {
  if (!id?.trim()) return undefined;
  const k = norm(id);
  const bundled = nplMap.get(k);
  if (bundled) return bundled;
  const stripped = k.replace(/^nameplatebackground/, "");
  const bundled2 = nplMap.get(stripped);
  if (bundled2) return bundled2;
  const localHit = localIndex?.npl?.[k] || localIndex?.npl?.[stripped];
  if (localHit?.file) {
    return {
      url: `/__matchstamp/splat-assets/npl/${localHit.file}`,
      textColor: localHit.textColor,
    };
  }
  return undefined;
}

export function resolveCoopScaleImage(
  kind: "gold" | "silver" | "bronze",
): string | undefined {
  switch (kind) {
    case "gold":
      return coopByStem.get("UrocoIcon_00");
    case "silver":
      return coopByStem.get("UrocoIcon_01");
    case "bronze":
      return coopByStem.get("UrocoIcon_02");
  }
}

export function resolveCoopEnemyImage(name?: string): string | undefined {
  if (!name?.trim()) return undefined;
  return coopEnemyMap.get(norm(name));
}

export function resolveCoopSkinImage(name?: string): string | undefined {
  if (!name?.trim()) return undefined;
  const k = norm(name);
  const bundled = coopSkinMap.get(k);
  if (bundled) return bundled;
  const localFile = localIndex?.coopSkin?.[k];
  if (localFile) return `/__matchstamp/splat-assets/coopSkin/${localFile}`;
  return undefined;
}

export function resolveBadgeImage(id?: string | null): string | undefined {
  if (!id?.trim()) return undefined;
  const k = norm(id);
  const bundled = badgeMap.get(k);
  if (bundled) return bundled;
  const stripped = k.replace(/^badge/, "");
  const bundled2 = badgeMap.get(stripped);
  if (bundled2) return bundled2;
  const localFile = localIndex?.badge?.[k] || localIndex?.badge?.[stripped];
  if (localFile) return `/__matchstamp/splat-assets/badge/${localFile}`;
  return undefined;
}

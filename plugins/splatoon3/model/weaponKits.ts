import weaponNames from "../data/weaponNames.json" with { type: "json" };
import type { GearPiece } from "../../../sdk/compat";

export type WeaponKit = {
  sub: string;
  special: string;
};

const norm = (s: string) =>
  s.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();

// Canonical Splatoon 3 weapon kits (sub & special in Simplified Chinese).
// Keyed by exact stem in data/weaponNames.json so every alias resolves automatically.
const KITS_BY_STEM: Record<string, [string, string]> = {
  "52 Gal": ["斯普拉防护墙", "扩音器镭射5.1ch"],
  "52 Gal Deco": ["冰壶炸弹", "墨雨云"],
  "96 Gal": ["洒水器", "吸墨机"],
  "96 Gal Deco": ["斯普拉防护墙", "帝王鱿鱼"],
  "Aerospray MG": ["碳酸炸弹", "鲨鱼坐骑"],
  "Aerospray RG": ["洒水器", "赞气弹"],
  "Annaki Splattershot Nova": ["墨汁陷阱", "喷射背包"],
  "Ballpoint Splatling": ["碳酸炸弹", "喷射背包"],
  "Ballpoint Splatling Nouveau": ["墨汁陷阱", "吸墨机"],
  "Bamboozler": ["机器人炸弹", "扩音器镭射5.1ch"],
  "Bamboozler 14 Mk II": ["碳酸炸弹", "诱饵烟花"],
  "Big Swig Roller": ["斯普拉防护墙", "吸墨机"],
  "Big Swig Roller Express": ["标线器", "墨雨云"],
  "Blaster": ["机器人炸弹", "巨大防护罩"],
  "Bloblobber": ["洒水器", "墨雨云"],
  "Bloblobber Deco": ["标线器", "帝王鱿鱼"],
  "Bulbz Tri-Stringer": ["标线器", "螃蟹坦克"],
  "Carbon Roller": ["机器人炸弹", "终极发射"],
  "Carbon Roller ANG-L": ["碳酸炸弹", "墨雨云"],
  "Carbon Roller Deco": ["快速炸弹", "终极发射"],
  "Charcoal Decavitator": ["斯普拉防护墙", "喷射背包"],
  "Clash Blaster": ["斯普拉炸弹", "终极发射"],
  "Clash Blaster Neo": ["冰壶炸弹", "诱饵烟花"],
  "Classic Squiffer": ["定点侦测器", "巨大防护罩"],
  "Clawz 96 Gal": ["标线器", "能量站"],
  "Colorz Aerospray": ["快速炸弹", "浮墨幕墙"],
  "Cometz Octobrush": ["机器人炸弹", "帝王鱿鱼"],
  "Custom Blaster": ["定点侦测器", "终极着陆"],
  "Custom Douser Dualies FF": ["快速炸弹", "三重龙卷风"],
  "Custom E-Liter 4k": ["跳跃信标", "帝王鱿鱼"],
  "Custom E-Liter 4k Scope": ["跳跃信标", "帝王鱿鱼"],
  "Custom Explosher": ["斯普拉防护墙", "终极着陆"],
  "Custom Goo Tuber": ["碳酸炸弹", "终极印章"],
  "Custom Hydra Splatling": ["墨汁陷阱", "浮墨幕墙"],
  "Custom Jet Squelcher": ["剧毒雾", "墨雨云"],
  "Custom Range Blaster": ["斯普拉炸弹", "帝王鱿鱼"],
  "Custom Splattershot Jr": ["鱼雷", "弹跳声呐"],
  "Custom Squelcher Dualies": ["跳跃信标", "诱饵烟花"],
  "Custom Wellstring V": ["定点侦测器", "弹跳声呐"],
  "Dapple Dualies": ["跳跃信标", "能量站"],
  "Dapple Dualies NOC-T": ["斯普拉炸弹", "扩音器镭射5.1ch"],
  "Dapple Dualies Nouveau": ["鱼雷", "鲨鱼坐骑"],
  "Dark Tetra Dualies": ["机器人炸弹", "鲨鱼坐骑"],
  "Douser Dualies FF": ["墨汁陷阱", "扩音器镭射5.1ch"],
  "Dread Wringer": ["吸盘炸弹", "弹跳声呐"],
  "Dread Wringer D": ["跳跃信标", "鲨鱼坐骑"],
  "Dynamo Roller": ["洒水器", "能量站"],
  "E-Liter 4k": ["墨汁陷阱", "弹跳声呐"],
  "E-Liter 4k Scope": ["墨汁陷阱", "弹跳声呐"],
  "Enperry Splat Dualies": ["冰壶炸弹", "终极着陆"],
  "Explosher": ["定点侦测器", "墨雨云"],
  "Flingza Roller": ["墨汁陷阱", "多重导弹"],
  "Foil Flingza Roller": ["吸盘炸弹", "浮墨幕墙"],
  "Foil Squeezer": ["机器人炸弹", "浮墨幕墙"],
  "Forge Splattershot Pro": ["吸盘炸弹", "赞气弹"],
  "Glamorz Splattershot": ["快速炸弹", "帝王鱿鱼"],
  "Gleamz Blaster": ["墨汁陷阱", "螃蟹坦克"],
  "Glitterz L-3 Nozzlenose": ["斯普拉炸弹", "喷射背包"],
  "Glooga Dualies": ["斯普拉防护墙", "赞气弹"],
  "Glooga Dualies Deco": ["定点侦测器", "终极发射"],
  "Gold Dynamo Roller": ["斯普拉炸弹", "诱饵烟花"],
  "Goo Tuber": ["鱼雷", "多重导弹"],
  "H-3 Nozzlenose": ["定点侦测器", "能量站"],
  "H-3 Nozzlenose D": ["斯普拉防护墙", "巨大防护罩"],
  "H-3 Nozzlenose VIP-R": ["吸盘炸弹", "三重龙卷风"],
  "Heavy Edit Splatling": ["冰壶炸弹", "能量站"],
  "Heavy Edit Splatling Nouveau": ["斯普拉炸弹", "螃蟹坦克"],
  "Heavy Splatling": ["洒水器", "弹跳声呐"],
  "Heavy Splatling Deco": ["定点侦测器", "帝王鱿鱼"],
  "Hero Shot Replica": ["吸盘炸弹", "终极发射"],
  "Hoofz Dualie Squelchers": ["剧毒雾", "浮墨幕墙"],
  "Hornz Dread Wringer": ["冰壶炸弹", "螃蟹坦克"],
  "Hydra Splatling": ["机器人炸弹", "赞气弹"],
  "Inkbrush": ["斯普拉炸弹", "扩音器镭射5.1ch"],
  "Inkbrush Nouveau": ["墨汁陷阱", "终极印章"],
  "Inkline Tri-Stringer": ["洒水器", "诱饵烟花"],
  "Jet Squelcher": ["标线器", "吸墨机"],
  "Jet Squelcher COB-R": ["快速炸弹", "三重龙卷风"],
  "Krak-On Splat Roller": ["跳跃信标", "帝王鱿鱼"],
  "L-3 Nozzlenose": ["冰壶炸弹", "螃蟹坦克"],
  "L-3 Nozzlenose D": ["快速炸弹", "终极印章"],
  "Light Tetra Dualies": ["洒水器", "触手喷射"],
  "Luna Blaster": ["斯普拉炸弹", "触手喷射"],
  "Luna Blaster Neo": ["碳酸炸弹", "终极印章"],
  "Mini Splatling": ["快速炸弹", "终极印章"],
  "Mini Splatling RTL-R": ["跳跃信标", "终极发射"],
  "Mint Decavitator": ["吸盘炸弹", "巨大防护罩"],
  "N-ZAP 85": ["吸盘炸弹", "能量站"],
  "N-ZAP 89": ["机器人炸弹", "诱饵烟花"],
  "Nautilus 47": ["定点侦测器", "墨雨云"],
  "Nautilus 79": ["吸盘炸弹", "终极着陆"],
  "Neo Splash-o-matic": ["吸盘炸弹", "三重龙卷风"],
  "Neo Sploosh-o-matic": ["跳跃信标", "扩音器镭射5.1ch"],
  "New Squiffer": ["机器人炸弹", "触手喷射"],
  "Octo Shot Replica": ["斯普拉炸弹", "三重龙卷风"],
  "Octobrush": ["吸盘炸弹", "触手喷射"],
  "Octobrush Nouveau": ["跳跃信标", "墨雨云"],
  "Order Blaster Replica": ["斯普拉炸弹", "触手喷射"],
  "Order Brella Replica": ["洒水器", "三重龙卷风"],
  "Order Charger Replica": ["斯普拉炸弹", "吸墨机"],
  "Order Dualie Replicas": ["吸盘炸弹", "螃蟹坦克"],
  "Order Roller Replica": ["冰壶炸弹", "巨大防护罩"],
  "Order Shooter Replica": ["吸盘炸弹", "终极发射"],
  "Order Slosher Replica": ["斯普拉炸弹", "三重龙卷风"],
  "Order Splatana Replica": ["鱼雷", "终极印章"],
  "Order Splatling Replica": ["洒水器", "弹跳声呐"],
  "Order Stringer Replica": ["剧毒雾", "扩音器镭射5.1ch"],
  "Orderbrush Replica": ["吸盘炸弹", "触手喷射"],
  "Painbrush": ["冰壶炸弹", "弹跳声呐"],
  "Painbrush BRN-Z": ["斯普拉防护墙", "终极发射"],
  "Painbrush Nouveau": ["定点侦测器", "多重导弹"],
  "Patternz Undercover Brella": ["冰壶炸弹", "扩音器镭射5.1ch"],
  "Planetz Big Swig Roller": ["鱼雷", "终极着陆"],
  "Plastic-Bottle Shot Replica": ["斯普拉防护墙", "终极发射"],
  "REEF-LUX 450": ["冰壶炸弹", "多重导弹"],
  "REEF-LUX 450 Deco": ["斯普拉防护墙", "鲨鱼坐骑"],
  "REEF-LUX 450 MIL-K": ["鱼雷", "赞气弹"],
  "Range Blaster": ["吸盘炸弹", "弹跳声呐"],
  "Rapid Blaster": ["墨汁陷阱", "三重龙卷风"],
  "Rapid Blaster Deco": ["鱼雷", "喷射背包"],
  "Rapid Blaster Pro": ["剧毒雾", "吸墨机"],
  "Rapid Blaster Pro Deco": ["标线器", "扩音器镭射5.1ch"],
  "Rapid Blaster Pro WNT-R": ["吸盘炸弹", "能量站"],
  "Recycled Brella 24 Mk I": ["标线器", "巨大防护罩"],
  "Recycled Brella 24 Mk II": ["剧毒雾", "终极着陆"],
  "S-BLAST '91": ["快速炸弹", "赞气弹"],
  "S-BLAST '92": ["洒水器", "鲨鱼坐骑"],
  "Slosher": ["斯普拉炸弹", "三重龙卷风"],
  "Slosher Deco": ["标线器", "触手喷射"],
  "Sloshing Machine": ["碳酸炸弹", "赞气弹"],
  "Sloshing Machine Neo": ["定点侦测器", "终极发射"],
  "Snipewriter 5B": ["斯普拉防护墙", "墨雨云"],
  "Snipewriter 5H": ["洒水器", "能量站"],
  "Sorella Brella": ["机器人炸弹", "喷射背包"],
  "Splash-o-matic": ["快速炸弹", "螃蟹坦克"],
  "Splash-o-matic GCK-O": ["剧毒雾", "吸墨机"],
  "Splat Brella": ["洒水器", "三重龙卷风"],
  "Splat Charger": ["斯普拉炸弹", "吸墨机"],
  "Splat Charger CAM-O": ["洒水器", "螃蟹坦克"],
  "Splat Dualies": ["吸盘炸弹", "螃蟹坦克"],
  "Splat Roller": ["冰壶炸弹", "巨大防护罩"],
  "Splatana Stamper": ["快速炸弹", "触手喷射"],
  "Splatana Stamper Nouveau": ["剧毒雾", "螃蟹坦克"],
  "Splatana Wiper": ["鱼雷", "终极印章"],
  "Splatana Wiper Deco": ["跳跃信标", "多重导弹"],
  "Splatana Wiper RUS-T": ["冰壶炸弹", "赞气弹"],
  "Splatterscope": ["斯普拉炸弹", "吸墨机"],
  "Splatterscope CAM-O": ["洒水器", "螃蟹坦克"],
  "Splattershot": ["吸盘炸弹", "终极发射"],
  "Splattershot Jr": ["斯普拉炸弹", "巨大防护罩"],
  "Splattershot Nova": ["定点侦测器", "扩音器镭射5.1ch"],
  "Splattershot Pro": ["标线器", "螃蟹坦克"],
  "Splattershot Pro FRZ-N": ["斯普拉炸弹", "多重导弹"],
  "Sploosh-o-matic": ["冰壶炸弹", "终极印章"],
  "Squeezer": ["斯普拉防护墙", "终极发射"],
  "Squelcher Dualies": ["斯普拉炸弹", "弹跳声呐"],
  "Starz Dynamo Roller": ["定点侦测器", "扩音器镭射5.1ch"],
  "Stickerz Splatana Stamper": ["机器人炸弹", "赞气弹"],
  "Tenta Brella": ["跳跃信标", "吸墨机"],
  "Tenta Brella CRE-M": ["剧毒雾", "诱饵烟花"],
  "Tenta Sorella Brella": ["墨汁陷阱", "三重龙卷风"],
  "Tentatek Splattershot": ["斯普拉炸弹", "三重龙卷风"],
  "Torrentz Hydra Splatling": ["洒水器", "巨大防护罩"],
  "Tri-Slosher": ["剧毒雾", "喷射背包"],
  "Tri-Slosher ASH-N": ["斯普拉炸弹", "浮墨幕墙"],
  "Tri-Slosher Nouveau": ["碳酸炸弹", "能量站"],
  "Tri-Stringer": ["剧毒雾", "扩音器镭射5.1ch"],
  "Twinklez Splat Dualies": ["剧毒雾", "巨大防护罩"],
  "Undercover Brella": ["墨汁陷阱", "鲨鱼坐骑"],
  "Undercover Sorella Brella": ["鱼雷", "浮墨幕墙"],
  "Wellstring V": ["机器人炸弹", "终极印章"],
  "Z+F Splat Charger": ["斯普拉防护墙", "三重龙卷风"],
  "Z+F Splatterscope": ["斯普拉防护墙", "三重龙卷风"],
  "Zink Mini Splatling": ["剧毒雾", "巨大防护罩"],
};

const KIT_MAP = new Map<string, WeaponKit>();
for (const [stem, aliases] of Object.entries(weaponNames)) {
  const pair = KITS_BY_STEM[stem];
  if (!pair) continue;
  const kit: WeaponKit = { sub: pair[0], special: pair[1] };
  KIT_MAP.set(norm(stem), kit);
  for (const a of aliases) KIT_MAP.set(norm(a), kit);
}

export function weaponKit(
  weapon?: string,
  overrideSub?: string,
  overrideSpecial?: string,
): WeaponKit | undefined {
  const base = weapon ? KIT_MAP.get(norm(weapon)) : undefined;
  const sub = overrideSub?.trim() || base?.sub;
  const special = overrideSpecial?.trim() || base?.special;
  if (!sub && !special) return undefined;
  return { sub: sub || "", special: special || "" };
}

const MAIN_ONLY_ABILITIES = new Set(
  [
    "回归",
    "反扑",
    "comeback",
    "忍者鱿鱼",
    "鱿鱼忍者",
    "ninjasquid",
    "隐身跳跃",
    "stealthjump",
    "对物体攻击力提升",
    "对物",
    "objectshredder",
    "最后冲刺",
    "lastditcheffort",
    "开局冲刺",
    "openinggambit",
    "逆境强化",
    "tenacity",
    "热力墨汁",
    "热感墨汁",
    "thermalink",
    "复仇",
    "haunt",
    "复活惩罚",
    "复生惩罚",
    "respawnpunisher",
    "受身术",
    "droproller",
    "追加装备能力倍增",
    "abilitydoubler",
  ].map(norm),
);

export type AbilityTallyItem = {
  name: string;
  mains: number;
  subs: number;
  ap: number;
  mainOnly: boolean;
  /** Standard Splatoon notation: e.g. "1.2" (1 main + 2 subs) */
  notation: string;
};

export function tallyAbilities(gear?: GearPiece[]): AbilityTallyItem[] {
  if (!gear?.length) return [];
  const map = new Map<
    string,
    { name: string; mains: number; subs: number; mainOnly: boolean }
  >();
  const add = (raw: string | undefined, isMain: boolean) => {
    const label = raw?.trim();
    if (!label || label === "?" || label === "未知" || label === "none") return;
    const key = norm(label);
    const cur = map.get(key) || {
      name: label,
      mains: 0,
      subs: 0,
      mainOnly: MAIN_ONLY_ABILITIES.has(key),
    };
    if (isMain) cur.mains += 1;
    else cur.subs += 1;
    map.set(key, cur);
  };
  for (const piece of gear) {
    add(piece.main, true);
    if (piece.subs) {
      for (const s of piece.subs) add(s, false);
    }
  }
  return [...map.values()]
    .map((x) => ({
      ...x,
      ap: x.mains * 10 + x.subs * 3,
      notation: `${x.mains}.${x.subs}`,
    }))
    .sort((a, b) => {
      if (b.ap !== a.ap) return b.ap - a.ap;
      if (b.mains !== a.mains) return b.mains - a.mains;
      return a.name.localeCompare(b.name, "zh");
    });
}

// The image basename, locale labels, stat.ink key and its aliases are joined
// using the stage label tables. The original battle record stays untouched.
const stages = [
  [
    "AutoWalk",
    "龙宫转运站",
    "龍宮轉運站",
    "Lemuria Hub",
    "リュウグウターミナル",
    "ryugu",
    "lemuria_hub",
    "hub",
    "24",
  ],
  [
    "BigSlope",
    "臭鱼干温泉",
    "臭魚乾溫泉",
    "Brinewater Springs",
    "クサヤ温泉",
    "kusaya",
    "brinewater_springs",
    "springs",
    "7",
  ],
  [
    "Carousel",
    "醋饭海洋世界",
    "醋飯海洋世界",
    "Wahoo World",
    "スメーシーワールド",
    "sumeshi",
    "wahoo_world",
    "world",
    "16",
    "100",
  ],
  [
    "Crank",
    "十路通高架桥下",
    "十路通高架橋下",
    "Urchin Underpass",
    "デカライン高架下",
    "decaline",
    "dekaline",
    "urchin_underpass",
    "underpass",
    "26",
  ],
  [
    "Cross",
    "贝见亭",
    "貝見亭",
    "Robo ROM-en",
    "バイガイ亭",
    "baigai",
    "rom_en",
    "robo_rom_en",
    "21",
  ],
  [
    "District",
    "鳗鲶区",
    "鰻鯰區",
    "Eeltail Alley",
    "ゴンズイ地区",
    "gonzui",
    "alley",
    "eeltail_alley",
    "2",
    "106",
  ],
  [
    "Factory",
    "鱼露遗迹",
    "魚露遺跡",
    "Um'ami Ruins",
    "ナンプラー遺跡",
    "nampla",
    "umami_ruins",
    "5",
    "ruins",
    "104",
  ],
  [
    "Hiagari",
    "鬼头刀SPA度假区",
    "鬼頭刀SPA度假區",
    "Mahi-Mahi Resort",
    "マヒマヒリゾート＆スパ",
    "mahimahi",
    "mahi_mahi_resort",
    "resort",
    "12",
  ],
  [
    "Jyoheki",
    "比目鱼住宅区",
    "比目魚住宅區",
    "Flounder Heights",
    "ヒラメが丘団地",
    "hirame",
    "flounder_heights",
    "heights",
    "9",
  ],
  [
    "Kaisou",
    "真鲭跨海大桥",
    "真鯖跨海大橋",
    "Hammerhead Bridge",
    "マサバ海峡大橋",
    "masaba",
    "bridge",
    "hammerhead_bridge",
    "10",
  ],
  [
    "Line",
    "座头购物中心",
    "座頭購物中心",
    "MakoMart",
    "ザトウマーケット",
    "zatou",
    "makomart",
    "mart",
    "15",
  ],
  [
    "Manbou",
    "蛮颓大巨蛋",
    "蠻頹大巨蛋",
    "Grand Splatlands Bowl",
    "グランドバンカラアリーナ",
    "grand_arena",
    "grand_splatlands_bowl",
    "107",
    "25",
  ],
  [
    "Nagasaki",
    "鲟鱼造船厂",
    "鱘魚造船廠",
    "Sturgeon Shipyard",
    "チョウザメ造船",
    "chozame",
    "shipyard",
    "sturgeon_shipyard",
    "14",
  ],
  [
    "Pillar",
    "鬼蝠鲼玛利亚号",
    "鬼蝠魟瑪利亞號",
    "Manta Maria",
    "マンタマリア号",
    "manta",
    "manta_maria",
    "18",
  ],
  [
    "Pivot",
    "金眼鲷美术馆",
    "金眼鯛美術館",
    "Museum d'Alfonsino",
    "キンメダイ美術館",
    "kinmedai",
    "museum",
    "museum_dalfonsino",
    "11",
  ],
  [
    "Propeller",
    "旗鱼机场",
    "旗魚機場",
    "Marlin Airport",
    "カジキ空港",
    "kajiki",
    "airport",
    "marlin_airport",
    "23",
  ],
  [
    "Ruins",
    "葱鲔鱼煤矿场",
    "蔥鮪魚煤礦場",
    "Bluefin Depot",
    "ネギトロ炭鉱",
    "negitoro",
    "22",
    "depot",
    "bluefin_depot",
  ],
  [
    "Scrap",
    "鱼肉碎金属",
    "魚肉碎金屬",
    "Mincemeat Metalworks",
    "ナメロウ金属",
    "namero",
    "metalworks",
    "mincemeat_metalworks",
    "6",
  ],
  [
    "Section",
    "塔拉波特购物公园",
    "塔拉波特購物公園",
    "Barnacle & Dime",
    "タラポートショッピングパーク",
    "taraport",
    "barnacle_and_dime",
    "b_and_d",
    "8",
    "105",
  ],
  [
    "Spider",
    "高脚经济特区",
    "高腳經濟特區",
    "Crableg Capital",
    "タカアシ経済特区",
    "takaashi",
    "crableg_capital",
    "capital",
    "19",
  ],
  [
    "Temple",
    "竹蛏疏洪道",
    "竹蟶疏洪道",
    "Undertow Spillway",
    "マテガイ放水路",
    "mategai",
    "spillway",
    "undertow_spillway",
    "4",
    "103",
  ],
  [
    "Twist",
    "大比目鱼海运中心",
    "大比目魚海運中心",
    "Shipshape Cargo Co.",
    "オヒョウ海運",
    "ohyo",
    "shipshape_cargo_co",
    "cargo",
    "20",
  ],
  [
    "Upland",
    "海女美术大学",
    "海女美術大學",
    "Inkblot Art Academy",
    "海女美術大学",
    "amabi",
    "academy",
    "ama",
    "inkblot_art_academy",
    "13",
    "102",
  ],
  [
    "Wave",
    "昆布赛道",
    "昆布賽道",
    "Humpback Pump Track",
    "コンブトラック",
    "kombu",
    "combu",
    "humpback_pump_track",
    "track",
    "17",
  ],
  [
    "Yagara",
    "烟管鱼市场",
    "煙管魚市場",
    "Hagglefish Market",
    "ヤガラ市場",
    "yagara",
    "hagglefish_market",
    "market",
    "3",
  ],
  [
    "Yunohana",
    "温泉花大峡谷",
    "溫泉花大峽谷",
    "Scorch Gorge",
    "ユノハナ大渓谷",
    "yunohana",
    "gorge",
    "scorch_gorge",
    "1",
  ],
  [
    "Cop_Shakedent",
    "麦年海洋发电所",
    "麥年海洋發電所",
    "Gone Fission Hydroplant",
    "ムニ・エール海洋発電所",
    "shakedent",
    "gone_fission_hydroplant",
    "gone_fission",
    "hydroplant",
  ],
  [
    "Cop_Shakehighway",
    "生筋子系统交流道遗址",
    "生筋子系統交流道遺址",
    "Jammin' Salmon Junction",
    "すじこジャンクション跡",
    "shakehighway",
    "jammin_salmon_junction",
    "sujiko",
    "生筋子学院",
  ],
  [
    "Cop_Shakelift",
    "时不知鲑烟熏工房",
    "時不知鮭煙燻工房",
    "Salmonid Smokeyard",
    "トキシラズいぶし工房",
    "shakelift",
    "salmonid_smokeyard",
    "tokishirazu",
  ],
  [
    "Cop_Shakerail",
    "鲑鱼心脏斗技场",
    "鮭魚心臟鬥技場",
    "Bonerattle Arena",
    "どんぴこ闘技場",
    "shakerail",
    "bonerattle_arena",
    "donpiko",
  ],
  [
    "Cop_Shakeship",
    "漂浮落难船",
    "漂浮落難船",
    "Marooner's Bay",
    "難破船ドン・ブラコ",
    "shakeship",
    "marooners_bay",
    "donburako",
    "漂浮巨轮",
  ],
  [
    "Cop_Shakespiral",
    "新卷堡",
    "新捲堡",
    "Sockeye Station",
    "アラマキ砦",
    "shakespiral",
    "sockeye_station",
    "aramaki",
  ],
  [
    "Cop_Shakeup",
    "鲑坝",
    "鮭壩",
    "Spawning Grounds",
    "シェケナダム",
    "shakeup",
    "spawning_grounds",
    "dam",
  ],
] as const;

const images = import.meta.glob<string>("./stages/{Vss,Cop}_*.png", {
  eager: true,
  import: "default",
  query: "?url",
});

const coopBadges = import.meta.glob<string>(
  "./splatAssets/badge/Badge_CoopGrade_Normal_*_Lv00.png",
  { eager: true, import: "default", query: "?url" },
);

type Entry = { name: string; image: string; badge?: string };
const names = new Map<string, Entry>();
const keys = new Map<string, Entry>();

function normalize(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’']/gu, "")
    .replace(/[\s._-]+/gu, "");
}

for (const [
  stem,
  name,
  traditional,
  english,
  japanese,
  key,
  ...aliases
] of stages) {
  const image = stem.startsWith("Cop_")
    ? images[`./stages/${stem}.png`]
    : images[`./stages/Vss_${stem}.png`];
  const badge = stem.startsWith("Cop_")
    ? coopBadges[`./splatAssets/badge/Badge_CoopGrade_Normal_${stem.slice(4)}_Lv00.png`]
    : undefined;
  const entry = { name, image, badge };
  for (const label of [name, traditional, english, japanese, key])
    names.set(normalize(label), entry);
  for (const id of [key, ...aliases]) keys.set(normalize(id), entry);
}

function resolve(stage: string, key?: string) {
  // A corrected label outranks a stale ID. Only use shorthand aliases like
  // "market" or "1" when the source explicitly supplies them as IDs.
  return (
    names.get(normalize(stage)) ?? (key ? keys.get(normalize(key)) : undefined)
  );
}

export function stageImage(stage: string, key?: string): string | undefined {
  return resolve(stage, key)?.image;
}

export function coopStageBadge(stage: string): string | undefined {
  return resolve(stage, stage)?.badge;
}

export function stageName(stage: string, key?: string): string {
  return resolve(stage, key)?.name ?? stage;
}

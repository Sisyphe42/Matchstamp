import {
  BUNDLED_BRAND_ALIASES,
  BUNDLED_WEAPON_ALIASES,
  BUNDLED_COOP_ENEMY_ALIASES,
  BUNDLED_COOP_SKIN_ALIASES,
  BUNDLED_SKILL_ALIASES,
  BUNDLED_SUB_ALIASES,
  BUNDLED_SPECIAL_ALIASES,
} from "./splatAliases";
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

import { useEffect, useState } from "react";

const norm = (s: string) =>
  s.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();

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
  ["Npl_Catalog_Season01_Lv01", ["11001", "NameplateBackground-11001"], "#011f66"],
  ["Npl_Catalog_Season01_Lv02", ["11002", "NameplateBackground-11002"], "#8f102c"],
  ["Npl_Catalog_Season01_Lv03", ["11003", "NameplateBackground-11003"], "#bc4d01"],
  ["Npl_Catalog_Season01_Lv04", ["11004", "NameplateBackground-11004"], "#4092c5"],
  ["Npl_Catalog_Season01_Lv15", ["11015", "NameplateBackground-11015"], "#070200"],
  ["Npl_Catalog_Season01_Lv16", ["11016", "NameplateBackground-11016"], "#f9e0ff"],
];

const BUNDLED_BADGE_ALIASES: [string, string[]][] = [
  ["Badge_CatalogueLevel_Lv00", ["3102000", "Badge-3102000", "CatalogueLevel_Lv00"]],
  ["Badge_CatalogueLevel_Lv01", ["3102001", "Badge-3102001", "CatalogueLevel_Lv01"]],
  ["Badge_PlayerRank_Lv00", ["4100800", "Badge-4100800", "PlayerRank_Lv00"]],
  ["Badge_PlayerRank_Lv01", ["4100801", "Badge-4100801", "PlayerRank_Lv01"]],
];

const gearMap = new Map<string, string>();
for (const [stem, aliases] of BUNDLED_GEAR_ALIASES) {
  const url = gearByStem.get(stem);
  if (!url) continue;
  gearMap.set(norm(stem), url);
  for (const a of aliases) gearMap.set(norm(a), url);
}

const nplMap = new Map<string, { url: string; textColor?: string }>();
for (const [stem, aliases, textColor] of BUNDLED_NPL_ALIASES) {
  const url = nplByStem.get(stem);
  if (!url) continue;
  nplMap.set(norm(stem), { url, textColor });
  for (const a of aliases) nplMap.set(norm(a), { url, textColor });
}

const badgeMap = new Map<string, string>();
for (const [stem, aliases] of BUNDLED_BADGE_ALIASES) {
  const url = badgeByStem.get(stem);
  if (!url) continue;
  badgeMap.set(norm(stem), url);
  for (const a of aliases) badgeMap.set(norm(a), url);
}

type LocalAssetIndex = {
  gear: Record<string, string>;
  npl: Record<string, { file: string; textColor?: string }>;
  badge: Record<string, string>;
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
    localIndexPromise = fetch("/__matchreel/splat-assets/index.json")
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
  if (localFile) return `/__matchreel/splat-assets/gear/${localFile}`;
  return undefined;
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
      url: `/__matchreel/splat-assets/npl/${localHit.file}`,
      textColor: localHit.textColor,
    };
  }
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
  if (localFile) return `/__matchreel/splat-assets/badge/${localFile}`;
  return undefined;
}

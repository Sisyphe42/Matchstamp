import { resolveStage } from "./stageNames";
export { stageName } from "./stageNames";

const images = import.meta.glob<string>("./stages/{Vss,Cop}_*.png", {
  eager: true,
  import: "default",
  query: "?url",
});

const coopBadges = import.meta.glob<string>(
  "./splatAssets/badge/Badge_CoopGrade_Normal_*_Lv00.png",
  { eager: true, import: "default", query: "?url" },
);

export function stageImage(stage: string, key?: string): string | undefined {
  const stem = resolveStage(stage, key)?.stem;
  if (!stem) return;
  return stem.startsWith("Cop_")
    ? images[`./stages/${stem}.png`]
    : images[`./stages/Vss_${stem}.png`];
}

export function coopStageBadge(stage: string): string | undefined {
  const stem = resolveStage(stage, stage)?.stem;
  if (stem?.startsWith("Cop_"))
    return coopBadges[`./splatAssets/badge/Badge_CoopGrade_Normal_${stem.slice(4)}_Lv00.png`];
}

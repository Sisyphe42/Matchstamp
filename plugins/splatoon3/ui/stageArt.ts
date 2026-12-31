import { pictures } from "../assets/previewImages";
import { resolveStage } from "../model/stageNames";
export { battleStageName, stageName } from "../model/stageNames";

export function stageImage(stage: string, key?: string): string | undefined {
  const stem = resolveStage(stage, key)?.stem;
  if (!stem) return;
  return stem.startsWith("Cop_")
    ? pictures[`./stages/${stem}.webp`]
    : pictures[`./stages/Vss_${stem}.webp`];
}

export function coopStageBadge(stage: string): string | undefined {
  const stem = resolveStage(stage, stage)?.stem;
  if (stem?.startsWith("Cop_"))
    return pictures[
      `./splatAssets/badge/Badge_CoopGrade_Normal_${stem.slice(4)}_Lv00.png`
    ];
}

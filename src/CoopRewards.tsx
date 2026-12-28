import type { CoopScales } from "./model";
import { ScaleIcon } from "./GameIcons";

const kinds = [
  ["bronze", "铜鳞片"],
  ["silver", "银鳞片"],
  ["gold", "金鳞片"],
] as const;

export function hasScales(scales?: CoopScales) {
  return kinds.some(([kind]) => (scales?.[kind] ?? 0) > 0);
}

export function ScalesInline({ scales }: { scales?: CoopScales }) {
  if (!scales || !hasScales(scales)) return null;
  return (
    <span className="coopScales">
      {kinds.map(([kind, label]) => {
        const count = scales[kind];
        if (!count || count < 0) return null;
        return (
          <span key={kind} className="coopScaleItem" title={label}>
            <ScaleIcon kind={kind} size={17} />
            <span className="sr-only">{label} </span>
            <b>×{count}</b>
          </span>
        );
      })}
    </span>
  );
}

export function ScaleSummary({
  scales,
  home = false,
}: {
  scales: Required<CoopScales>;
  home?: boolean;
}) {
  if (!hasScales(scales)) return null;
  return (
    <div className={home ? "coopCardItem" : "coopStatCard"}>
      <span className={home ? "coopCardLabel" : "coopStatLabel"}>
        <ScaleIcon
          kind={scales.gold ? "gold" : scales.silver ? "silver" : "bronze"}
          size={16}
        />
        鳞片
      </span>
      <strong>
        <ScalesInline scales={scales} />
      </strong>
      <small>共 {scales.gold + scales.silver + scales.bronze} 枚</small>
    </div>
  );
}

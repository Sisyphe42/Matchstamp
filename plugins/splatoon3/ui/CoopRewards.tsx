import { msg, uiLabel } from "../i18n";
import type { CoopScales } from "../../../sdk/compat";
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
          <span key={kind} className="coopScaleItem" title={uiLabel(label)}>
            <ScaleIcon kind={kind} size={17} />
            <span className="sr-only">{uiLabel(label)} </span>
            <b>×{count}</b>
          </span>
        );
      })}
    </span>
  );
}

export function ScaleSummary({
  scales,
  recorded,
  home = false,
}: {
  scales: Required<CoopScales>;
  recorded: boolean;
  home?: boolean;
}) {
  const total = scales.gold + scales.silver + scales.bronze;
  return (
    <div
      className={home ? "coopCardItem" : "coopStatCard"}
      data-battle-help="scales"
    >
      <span className={home ? "coopCardLabel" : "coopStatLabel"}>
        <ScaleIcon
          kind={scales.gold ? "gold" : scales.silver ? "silver" : "bronze"}
          size={16}
        />
        {msg("鳞片")}
      </span>
      <strong>
        {total > 0 ? <ScalesInline scales={scales} /> : recorded ? 0 : "—"}
      </strong>
      <small>{recorded ? msg("共 {0} 枚", total) : msg("暂无记录")}</small>
    </div>
  );
}

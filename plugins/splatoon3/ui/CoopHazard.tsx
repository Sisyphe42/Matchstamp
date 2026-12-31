import { msg } from "../i18n";
import { Gauge } from "lucide-react";
import { HazardMaxIcon } from "./GameIcons";

export function CoopHazard({
  level,
  className = "",
}: {
  level?: number;
  className?: string;
}) {
  const max = level === 333;
  return (
    <span className={`coopHazard ${className}${max ? " isMax" : ""}`}>
      <span className="coopHazardLabel">
        {max ? (
          <HazardMaxIcon size={18} />
        ) : (
          <Gauge size={15} aria-hidden="true" />
        )}
        {msg("危险度")}
        {max && <strong>MAX</strong>}
      </span>
      <b>{level == null ? "—" : `${level}%`}</b>
    </span>
  );
}

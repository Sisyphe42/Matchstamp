import { term } from "../i18n/game";
import { msg } from "../i18n";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Result } from "../ui/Home";
import { RuleIcon } from "../ui/RuleIcon";
import { isEventBattle } from "../model/battleRules";
import { lobbyName, modeName } from "../model/labels";
import { coopRuleName } from "../model/coopRotation";
import type { Battle, CoopShift } from "../../../sdk/compat";
import { groups, rules } from "./schedule";
import { recordStage } from "./history";
import { localTime } from "./time";

export type RecordActions = {
  detail: (id: string) => void;
  openCoop: (id: string) => void;
};

export function Records({
  rows,
  close,
  detail,
  openCoop,
}: RecordActions & {
  rows: (Battle | CoopShift)[];
  close: () => void;
}) {
  const [limit, more] = useState(20);
  return (
    <>
      {rows.slice(0, limit).map((row) => (
        <button
          key={row.id}
          className="rotationRecord"
          onClick={() => {
            close();
            ("mode" in row ? detail : openCoop)(row.id);
          }}
        >
          {"mode" in row ? (
            <Result b={row} />
          ) : (
            <b>
              {row.cleared == null
                ? msg("未知")
                : row.cleared
                  ? msg("通关")
                  : msg("未通关")}
            </b>
          )}
          <span>
            <strong>
              {term(recordStage(row)) || msg("场地未知")} ·{" "}
              {"mode" in row ? (
                <>
                  <RuleIcon mode={row.mode} decorative />
                  {Object.hasOwn(rules, row.mode)
                    ? term(rules[row.mode as keyof typeof rules])
                    : term(modeName(row.mode))}
                </>
              ) : (
                term(coopRuleName(row))
              )}
            </strong>
            <small>
              {row.time ? localTime(row.time, true) : msg("时间未知")}
              {"mode" in row
                ? " · " +
                  (isEventBattle(row)
                    ? [term(groups.event.label), term(row.eventName)]
                        .filter(Boolean)
                        .join(" · ")
                    : term(lobbyName(row.lobby))) +
                  " · " +
                  term(row.weapon)
                : ""}
            </small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      {rows.length > limit && (
        <button className="btn" onClick={() => more(limit + 20)}>
          {msg("显示更多记录")}
        </button>
      )}
    </>
  );
}

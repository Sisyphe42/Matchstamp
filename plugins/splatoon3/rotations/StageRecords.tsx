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
              {row.cleared == null ? "未知" : row.cleared ? "通关" : "未通关"}
            </b>
          )}
          <span>
            <strong>
              {recordStage(row) || "场地未知"} ·{" "}
              {"mode" in row ? (
                <>
                  <RuleIcon mode={row.mode} decorative />
                  {Object.hasOwn(rules, row.mode)
                    ? rules[row.mode as keyof typeof rules]
                    : modeName(row.mode)}
                </>
              ) : (
                coopRuleName(row)
              )}
            </strong>
            <small>
              {row.time ? localTime(row.time, true) : "时间未知"}
              {"mode" in row
                ? " · " +
                  (isEventBattle(row)
                    ? [groups.event.label, row.eventName]
                        .filter(Boolean)
                        .join(" · ")
                    : lobbyName(row.lobby)) +
                  " · " +
                  row.weapon
                : ""}
            </small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      {rows.length > limit && (
        <button className="btn" onClick={() => more(limit + 20)}>
          显示更多记录
        </button>
      )}
    </>
  );
}

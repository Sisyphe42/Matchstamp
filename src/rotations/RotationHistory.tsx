import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Modal, Result } from "../Home";
import { RuleIcon } from "../RuleIcon";
import { isEventBattle } from "../battleRules";
import { lobbyName, modeName } from "../labels";
import { coopRuleName } from "../coopRotation";
import type { Battle, CoopShift, Profile } from "../model";
import { groups, rules, type Slot } from "./schedule";
import { history, recordStage, type HistoryFilter } from "./history";
import { localTime, range } from "./time";

export type HistoryProps = {
  profile: Profile;
  detail: (id: string) => void;
  openCoop: (id: string) => void;
};

export function RotationHistory({
  profile,
  detail,
  openCoop,
  slot,
  close,
  stage,
}: HistoryProps & { slot: Slot; close: () => void; stage?: number }) {
  const event = slot.group === "event" && slot.event;
  const [filter, setFilter] = useState<HistoryFilter>(
    stage ?? (slot.kind === "coop" ? "shift" : event ? "event" : "rule"),
  );
  const rows = useMemo(
    () => history(profile, slot, filter),
    [profile, slot, filter],
  );
  const options: [HistoryFilter, string][] = [];
  if (slot.kind === "coop") options.push(["shift", "同班次"]);
  if (event) options.push(["event", "同一活动"]);
  options.push([
    "rule",
    (slot.group === "event" ? "活动比赛 · " : "同规则 · ") +
      (slot.kind === "battle" ? rules[slot.rule] : groups[slot.group].label),
  ]);
  slot.stages.forEach((stage, i) => {
    if (stage !== "各地同时发生") options.push([i, "同场地 · " + stage]);
  });
  return (
    <Modal title={profile.demo ? "演示档案历史" : "个人历史"} close={close}>
      <div className="rotationHistory">
        <h3>
          {slot.kind === "battle" && slot.group === "event"
            ? (slot.event ?? groups.event.label)
            : groups[slot.group].label + " · " + range(slot, Date.now())}
        </h3>
        <p className="muted">
          仅查看「{profile.name}」已有记录。公开排班不会写入战绩。
        </p>
        <div className="rotationFilters" role="group" aria-label="历史范围">
          {options.map(([key, label]) => (
            <button
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <p role="status">
          {rows.length
            ? (filter === "shift" ? "本班次" : "全部时间") +
              " · " +
              rows.length +
              " 条记录"
            : filter === "shift"
              ? "此档案没有参加该班次的记录。"
              : filter === "event"
                ? "此档案没有能确认属于该活动的记录。"
                : "此档案没有符合条件的记录。"}
        </p>
        <Records
          key={filter}
          rows={rows}
          close={close}
          detail={detail}
          openCoop={openCoop}
        />
      </div>
    </Modal>
  );
}

export function Records({
  rows,
  close,
  detail,
  openCoop,
}: Pick<HistoryProps, "detail" | "openCoop"> & {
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

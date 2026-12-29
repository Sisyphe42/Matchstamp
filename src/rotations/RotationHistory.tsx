import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Modal, Result } from "../Home";
import { lobbyName, modeName } from "../labels";
import { coopRuleName } from "../coopRotation";
import type { Profile } from "../model";
import { groups, rules, type Slot } from "./schedule";
import { history, type HistoryFilter } from "./history";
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
}: HistoryProps & { slot: Slot; close: () => void }) {
  const [filter, setFilter] = useState<HistoryFilter>(
    slot.kind === "coop" ? "shift" : "rule",
  );
  const [limit, more] = useState(20);
  const rows = useMemo(
    () => history(profile, slot, filter),
    [profile, slot, filter],
  );
  const options: [HistoryFilter, string][] = [];
  if (slot.kind === "coop") options.push(["shift", "同班次"]);
  options.push([
    "rule",
    "同规则 · " +
      (slot.kind === "battle" ? rules[slot.rule] : groups[slot.group]),
  ]);
  slot.stages.forEach((stage, i) => {
    if (stage !== "各地同时发生") options.push([i, "同场地 · " + stage]);
  });
  return (
    <Modal title={profile.demo ? "演示档案历史" : "个人历史"} close={close}>
      <div className="rotationHistory">
        <h3>
          {groups[slot.group]} · {range(slot, Date.now())}
        </h3>
        <p className="muted">
          仅查看「{profile.name}」已有记录。公开排班不会写入战绩。
        </p>
        <div className="rotationFilters" role="group" aria-label="历史范围">
          {options.map(([key, label]) => (
            <button
              key={key}
              aria-pressed={filter === key}
              onClick={() => {
                setFilter(key);
                more(20);
              }}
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
              : "此档案没有符合条件的记录。"}
        </p>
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
                {row.stage} ·{" "}
                {"mode" in row ? modeName(row.mode) : coopRuleName(row)}
              </strong>
              <small>
                {row.time ? localTime(row.time, true) : "时间未知"}
                {"mode" in row
                  ? " · " + lobbyName(row.lobby) + " · " + row.weapon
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
      </div>
    </Modal>
  );
}

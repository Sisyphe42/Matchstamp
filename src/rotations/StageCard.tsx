import { useMemo, useState } from "react";
import { ChevronDown, History } from "lucide-react";
import { CoopRuleIcon } from "../GameIcons";
import { Modal } from "../Home";
import { RuleIcon } from "../RuleIcon";
import { stageImage } from "../stageArt";
import { Records, type HistoryProps } from "./RotationHistory";
import { stageStats } from "./history";
import type { Slot } from "./schedule";

export function StageCard({
  profile,
  slot,
  index,
  close,
  showHistory,
  detail,
  openCoop,
}: HistoryProps & {
  slot: Slot;
  index: number;
  close: () => void;
  showHistory: () => void;
}) {
  const [expanded, expand] = useState<string>();
  const stage = slot.stages[index];
  const image = stageImage(stage);
  const stats = useMemo(
    () => stageStats(profile, slot, index),
    [profile, slot, index],
  );
  const total = stats.reduce((n, stat) => n + stat.rows.length, 0);
  const battle = slot.kind === "battle";
  return (
    <Modal title="场地数据" close={close}>
      <div className="stageCard">
        <div className="stageCover">
          {image && <img alt="" src={image} />}
          <h3>{stage}</h3>
        </div>
        <div className="stageSummary">
          <strong>{profile.demo ? "演示档案" : profile.name}</strong>
          <span>
            全部时间 · {total} {battle ? "局" : "场"}
          </span>
        </div>
        {!total && (
          <p className="stageEmpty" role="status">
            此档案还没有该场地的有效{battle ? "对战" : "打工"}记录。
          </p>
        )}
        <div className="stageColumns">
          <span>规则</span>
          <span>{battle ? "胜负" : "通关 / 场次"}</span>
          <span>{battle ? "胜率" : "通关率"}</span>
        </div>
        {stats.map((stat) => {
          const { rule, label, count, rows } = stat;
          const n = rows.length;
          const open = expanded === rule;
          const rate = n ? ((count * 100) / n).toFixed(1) + "%" : "—";
          return (
            <div key={rule} className="stageLine">
              <button
                className="stageColumns"
                disabled={!n}
                aria-expanded={n ? open : undefined}
                aria-description={
                  rule === slot.rule ? "所选日程的规则" : undefined
                }
                data-selected={rule === slot.rule}
                onClick={() => expand(open ? undefined : rule)}
              >
                <span>
                  {stat.kind === "battle" ? (
                    <RuleIcon mode={stat.rule} decorative />
                  ) : (
                    <CoopRuleIcon rule={stat.rule} size={24} />
                  )}
                  {label}
                </span>
                <span>
                  {n
                    ? battle
                      ? count + " 胜 " + (n - count) + " 负"
                      : count + " / " + n
                    : "暂无记录"}
                </span>
                <strong>{rate}</strong>
                {!!n && <ChevronDown size={16} />}
              </button>
              {open && (
                <div className="stageRecords">
                  <Records
                    rows={rows}
                    close={close}
                    detail={detail}
                    openCoop={openCoop}
                  />
                </div>
              )}
            </div>
          );
        })}
        <div className="stageFoot">
          <p>
            {battle
              ? "只统计胜负明确的有效对局，排除私人比赛和三色夺宝。"
              : "只统计通关结果明确的非私人打工。"}
          </p>
          <button onClick={showHistory}>
            <History size={15} />
            同场地历史
          </button>
        </div>
      </div>
    </Modal>
  );
}

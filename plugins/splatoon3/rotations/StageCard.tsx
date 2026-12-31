import { term } from "../i18n/game";
import { msg } from "../i18n";
import { winStyle } from "../model/ruleStats";
import { useMemo, useState } from "react";
import { ChevronDown, ArrowRight } from "lucide-react";
import { CoopRuleIcon } from "../ui/GameIcons";
import { Modal } from "../ui/Home";
import { RuleIcon } from "../ui/RuleIcon";
import { stageImage } from "../ui/stageArt";
import { Records, type RecordActions } from "./StageRecords";
import { stageStats } from "./history";
import type { Profile } from "../../../sdk/compat";
import type { Slot } from "./schedule";

export type StageActions = RecordActions & {
  profile: Profile;
  openStageRecords: (kind: Slot["kind"], stage: string) => void;
};

export function StageCard({
  profile,
  slot,
  index,
  close,
  openStageRecords,
  detail,
  openCoop,
}: StageActions & {
  slot: Slot;
  index: number;
  close: () => void;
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
    <Modal title={msg("场地数据")} close={close}>
      <div className="stageCard">
        <div className="stageCover">
          {image && <img alt="" src={image} />}
          <h3>{term(stage)}</h3>
        </div>
        <div className="stageSummary">
          <strong>{profile.demo ? msg("演示档案") : profile.name}</strong>
          <span>
            {msg("全部时间 · {0}", total)} {battle ? msg("局") : msg("场")}
          </span>
        </div>
        {!total && (
          <p className="stageEmpty" role="status">
            {battle
              ? msg("此档案还没有可计入该场地胜率的对战记录。")
              : msg("此档案还没有该场地的有效打工记录。")}
          </p>
        )}
        <div className="stageColumns">
          <span>{msg("规则")}</span>
          <span>{battle ? msg("胜负") : msg("通关 / 场次")}</span>
          <span>{battle ? msg("胜率") : msg("通关率")}</span>
        </div>
        {stats.map((stat) => {
          const { rule, label, count, rows } = stat;
          const n = rows.length;
          const selected = slot.group !== "event" && rule === slot.rule;
          const open = expanded === rule;
          const rate =
            stat.kind === "battle"
              ? stat.win.text
              : n
                ? ((count * 100) / n).toFixed(1) + "%"
                : "—";
          return (
            <div key={rule} className="stageLine">
              <button
                className="stageColumns"
                disabled={!n}
                aria-expanded={n ? open : undefined}
                aria-description={selected ? msg("所选日程的规则") : undefined}
                data-selected={selected}
                onClick={() => expand(open ? undefined : rule)}
              >
                <span>
                  {stat.kind === "battle" ? (
                    <RuleIcon mode={stat.rule} decorative />
                  ) : (
                    <CoopRuleIcon rule={stat.rule} size={24} />
                  )}
                  {term(label)}
                </span>
                <span>
                  {n
                    ? battle
                      ? msg("{0} 胜 {1} 负", count, n - count)
                      : count + " / " + n
                    : msg("暂无记录")}
                </span>
                <strong
                  style={
                    stat.kind === "battle" ? winStyle(stat.win) : undefined
                  }
                >
                  {rate}
                </strong>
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
              ? msg(
                  "统计一般、蛮颓、X 和祭典的有效对局。活动比赛、私人比赛和三色夺宝不计入。",
                )
              : msg("只统计通关结果明确的非私人打工。")}
          </p>
          <button
            className="btn"
            onClick={() => openStageRecords(slot.kind, stage)}
            title={msg(
              battle ? "查看{0}的全部对战" : "查看{0}的公开打工",
              term(stage),
            )}
          >
            {msg("去对局")}
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </Modal>
  );
}

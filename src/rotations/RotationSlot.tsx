import { ChartNoAxesColumn, History } from "lucide-react";
import { CoopBossIcon, CoopRuleIcon, LobbyIcon } from "../GameIcons";
import { RuleIcon } from "../RuleIcon";
import { WeaponSticker } from "../Stickers";
import { stageImage } from "../stageArt";
import { coopModes, supplyMode, randomSlot } from "../coopRotation";
import { groups, rules, type Slot } from "./schedule";

export type Selection =
  | { view: "stage"; slot: Slot; stage: number }
  | { view: "history"; slot: Slot; stage?: number };

function Loadout({ slot }: { slot: Extract<Slot, { kind: "coop" }> }) {
  const mode = supplyMode(slot.weapons);
  return (
    <span className="rotationSupply">
      <span className="rotationWeapons">
        {slot.weapons.map((name, i) => (
          <span key={i}>
            <WeaponSticker name={name} inline />
            <span>
              {mode !== "grizzco" && randomSlot(name) === "rare"
                ? "熊先生印章武器"
                : randomSlot(name)
                  ? "随机"
                  : name}
            </span>
          </span>
        ))}
      </span>
      <span className="rotationKing">
        {mode !== "regular" && <strong>{coopModes[mode]}</strong>}
        {slot.boss ? (
          <>
            <CoopBossIcon name={slot.boss} size={24} />
            头目鲑鱼 · {slot.boss}
          </>
        ) : (
          slot.rule !== "eggstra_work" && "头目鲑鱼尚未公布"
        )}
      </span>
    </span>
  );
}

export function RotationSlot({
  slot,
  open,
}: {
  slot: Slot;
  open: (selection: Selection) => void;
}) {
  return (
    <section
      className="rotationSlot"
      aria-label={groups[slot.group]}
      data-group={slot.group}
    >
      <header>
        <h3 aria-label={groups[slot.group]}>
          {slot.kind === "battle" ? (
            slot.group !== "regular" && (
              <LobbyIcon
                lobby={
                  slot.group === "tricolor" ? "splatfest_open" : slot.group
                }
                size={20}
              />
            )
          ) : (
            <CoopRuleIcon rule={slot.rule} size={24} />
          )}
          {groups[slot.group]}
        </h3>
        {slot.kind === "battle" && (
          <strong className="rotationRule">
            <RuleIcon mode={slot.rule} decorative />
            {rules[slot.rule]}
          </strong>
        )}
        <button
          className="rotationOpen"
          onClick={() => open({ view: "history", slot })}
          aria-haspopup="dialog"
          aria-label={groups[slot.group] + "历史"}
          title="查看个人历史"
        >
          <History size={15} />
          <span>历史</span>
        </button>
        {slot.kind === "battle" && slot.event && (
          <b className="rotationEvent">{slot.event}</b>
        )}
      </header>
      <div className="rotationStages">
        {slot.stages.map((stage, i) => {
          const image = stageImage(stage);
          return stage === "各地同时发生" ? (
            <span className="rotationUnknown" key={i}>
              {stage}
            </span>
          ) : (
            <button
              key={i}
              className="rotationMap"
              aria-label={"场地数据 · " + stage}
              aria-haspopup="dialog"
              title={"查看" + stage + "的场地数据"}
              onClick={() => open({ view: "stage", slot, stage: i })}
            >
              {image && <img alt="" src={image} loading="lazy" />}
              <b>{stage}</b>
              <ChartNoAxesColumn size={17} strokeWidth={3} aria-hidden />
            </button>
          );
        })}
        {!slot.stages.length && (
          <span className="rotationUnknown">场地尚未公布</span>
        )}
      </div>
      {slot.kind === "coop" && <Loadout slot={slot} />}
    </section>
  );
}

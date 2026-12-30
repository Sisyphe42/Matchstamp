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

type SlotAction = {
  slot: Slot;
  open: (selection: Selection) => void;
};

export function HistoryButton({ slot, open }: SlotAction) {
  const label =
    slot.kind === "battle" && slot.event
      ? slot.event
      : groups[slot.group].label;
  return (
    <button
      className="rotationOpen"
      onClick={() => open({ view: "history", slot })}
      aria-haspopup="dialog"
      aria-label={label + "历史"}
      title="查看个人历史"
    >
      <History size={15} />
      <span>历史</span>
    </button>
  );
}

export function Stages({ slot, open }: SlotAction) {
  return (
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
  );
}

export function RotationSlot({ slot, open }: SlotAction) {
  const { title, queue, label } = groups[slot.group];
  const showRule =
    slot.kind === "battle" &&
    !(slot.group === "regular" && slot.rule === "nawabari");
  return (
    <section
      className="rotationSlot"
      aria-label={label}
      data-group={slot.group}
    >
      <header>
        <h3 aria-label={label}>
          {slot.kind === "battle" ? (
            <LobbyIcon
              lobby={slot.group === "tricolor" ? "splatfest_open" : slot.group}
              size={26}
            />
          ) : (
            <CoopRuleIcon rule={slot.rule} size={24} />
          )}
          {title}
        </h3>
        {showRule && (
          <strong className="rotationRule">
            <RuleIcon mode={slot.rule} decorative />
            {rules[slot.rule]}
            {queue && (
              <span className="rotationQueue" aria-hidden="true">
                {queue}
              </span>
            )}
          </strong>
        )}
        <HistoryButton slot={slot} open={open} />
      </header>
      <Stages slot={slot} open={open} />
      {slot.kind === "coop" && <Loadout slot={slot} />}
    </section>
  );
}

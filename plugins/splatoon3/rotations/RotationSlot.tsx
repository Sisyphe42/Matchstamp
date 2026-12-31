import { term } from "../i18n/game";
import { getLanguage, msg, uiLabel } from "../i18n";
import { ChartNoAxesColumn, CircleHelp } from "lucide-react";
import {
  CoopRuleIcon,
  CoopStageIcon,
  LobbyIcon,
  SalmometerIcon,
} from "../ui/GameIcons";
import { RuleIcon } from "../ui/RuleIcon";
import { WeaponSticker } from "../ui/Stickers";
import { stageImage } from "../ui/stageArt";
import { coopModes, supplyMode, randomSlot } from "../model/coopRotation";
import { groups, rules, type Slot } from "./schedule";

export type Selection = { slot: Slot; stage: number };

function Loadout({ slot }: { slot: Extract<Slot, { kind: "coop" }> }) {
  const { weapons, boss, rule } = slot;
  const mode = supplyMode(weapons);
  const allRandom = mode === "grizzco" || mode === "random4";
  return (
    <div className="rotationSupply" data-supply={mode}>
      <div className="shiftKit">
        <h4>
          {msg("配发武器")}
          {mode !== "regular" && <strong>{term(coopModes[mode])}</strong>}
        </h4>
        <ol className="rotationWeapons" aria-label={msg("配发武器")}>
          {weapons.map((name, i) => {
            const random = randomSlot(name);
            const label =
              random === "rare"
                ? coopModes.grizzco
                : random
                  ? msg("随机")
                  : name;
            return (
              <li key={i} title={term(label)}>
                <span className="shiftWeaponArt" aria-hidden="true">
                  <WeaponSticker name={name} inline />
                </span>
                <span className={allRandom ? "sr-only" : undefined}>
                  {term(label)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      {(boss || rule !== "eggstra_work") && (
        <div className="rotationKing">
          <h4>{msg("头目鲑鱼")}</h4>
          {boss && ["横纲", "辰龙", "巨颚", "头目联合"].includes(boss) ? (
            <SalmometerIcon king={boss} size={78} />
          ) : (
            <CircleHelp aria-hidden size={42} />
          )}
          <strong>{term(boss) || msg("尚未公布")}</strong>
        </div>
      )}
    </div>
  );
}

type SlotAction = {
  slot: Slot;
  open: (selection: Selection) => void;
};

export function Stages({ slot, open }: SlotAction) {
  return (
    <div className="rotationStages">
      {slot.stages.map((stage, i) => {
        const image = stageImage(stage);
        return stage === "各地同时发生" ? (
          <span className="rotationUnknown" key={i}>
            {term(stage)}
          </span>
        ) : (
          <button
            key={i}
            className="rotationMap"
            aria-label={msg("场地数据 · {0}", term(stage))}
            aria-haspopup="dialog"
            title={msg("查看{0}的场地数据", term(stage))}
            onClick={() => open({ slot, stage: i })}
          >
            {image && <img alt="" src={image} loading="lazy" />}
            <b>
              {slot.kind === "coop" && (
                <CoopStageIcon stage={stage} size={34} />
              )}
              {term(stage)}
            </b>
            <ChartNoAxesColumn size={17} strokeWidth={3} aria-hidden />
          </button>
        );
      })}
      {!slot.stages.length && (
        <span className="rotationUnknown">{msg("场地尚未公布")}</span>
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
      aria-label={term(label)}
      data-group={slot.group}
    >
      <header>
        <h3 aria-label={term(label)}>
          {slot.kind === "battle" ? (
            <LobbyIcon
              lobby={slot.group === "tricolor" ? "splatfest_open" : slot.group}
              size={26}
            />
          ) : (
            <CoopRuleIcon rule={slot.rule} size={24} />
          )}
          {term(title)}
        </h3>
        {showRule && (
          <strong className="rotationRule">
            <RuleIcon mode={slot.rule} decorative />
            {term(rules[slot.rule])}
            {queue && (
              <span className="rotationQueue" aria-hidden="true">
                {queue === "挑战" &&
                slot.group === "splatfest_challenge" &&
                getLanguage() === "en"
                  ? "Pro"
                  : uiLabel(queue)}
              </span>
            )}
          </strong>
        )}
      </header>
      <Stages slot={slot} open={open} />
      {slot.kind === "coop" && <Loadout slot={slot} />}
    </section>
  );
}

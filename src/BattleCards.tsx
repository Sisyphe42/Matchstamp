import { Video } from "lucide-react";
import { Fav } from "./Home";
import { RuleIcon } from "./RuleIcon";
import { WeaponSticker } from "./Stickers";
import { stageImage, stageName } from "./stageArt";
import { day, clock, duration, modeName } from "./labels";
import { eligible } from "./core";
import type { Actions, Battle } from "./model";
import "./battleCards.css";

type Props = {
  a: Actions;
  page: Battle[];
  linked: Set<string>;
  selected: Set<string>;
  toggle: (id: string, checked: boolean) => void;
};

export function BattleCards({ a, page, linked, selected, toggle }: Props) {
  return (
    <div className="battleCards">
      {page.map((b) => {
        const stage =
          stageName(b.stage, b.extra?.["地图键"]) || b.title || "场地待补";
        const scene = stageImage(b.stage, b.extra?.["地图键"]);
        const stamp = b.time ? day(b.time) + " " + clock(b.time) : "时间待补";
        const result =
          b.result === "win" ? "胜" : b.result === "lose" ? "负" : "未定";
        const stats = [
          ["纯击倒", b.kills],
          ["助攻", b.assists],
          ["阵亡", b.deaths],
          ["特殊", b.specials],
          ["涂地", b.ink],
        ] as const;
        return (
          <article
            key={b.id}
            className={"battleCard" + (selected.has(b.id) ? " bcSelected" : "")}
          >
            <button className="bcOpen" onClick={() => a.detail(b.id)}>
              <span className="bcScene">
                {scene && (
                  <img className="bcStage" loading="lazy" alt="" src={scene} />
                )}
                <span className={"bcOutcome " + b.result}>
                  {result}
                  {b.ko && " · KO"}
                </span>
                <span className="bcSceneTitle">
                  <RuleIcon mode={b.mode} />
                  <span>
                    <span>
                      {modeName(b.mode)} · {duration(b.duration)}
                    </span>
                    <b>{stage}</b>
                  </span>
                </span>
                {linked.has(b.id) && (
                  <span
                    className="bcLinked"
                    role="img"
                    aria-label="已关联素材"
                    title="已关联素材"
                  >
                    <Video size={16} />
                  </span>
                )}
              </span>
              <span className="bcMeta">
                <b title={b.weapon}>
                  <WeaponSticker name={b.weapon} inline />
                  {b.weapon || "武器待补"}
                </b>
                <span>{stamp}</span>
              </span>
              <span className="bcStats">
                {stats.map(([label, value]) => (
                  <span key={label}>
                    {label}
                    <strong>{value ?? "—"}</strong>
                  </span>
                ))}
              </span>
              {!eligible(b) && (
                <span className="bcIssue">{b.issue || "未纳入常规统计"}</span>
              )}
            </button>
            <label className="bcCheck" title="选择对局">
              <input
                type="checkbox"
                aria-label={"选择 " + b.id}
                checked={selected.has(b.id)}
                onChange={(e) => toggle(b.id, e.target.checked)}
              />
            </label>
            <div className="bcFav">
              <Fav a={a} b={b} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

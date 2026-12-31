import { useMemo, type CSSProperties } from "react";
import { ArrowUpRight, ChevronDown, ChevronUp } from "lucide-react";
import type { Actions, Battle } from "../../../src/model";
import { day, clock, duration } from "../../../src/labels";
import { modeName } from "../model/labels";
import { grouped, winLoss, wins } from "../model/metrics";
import { battleStageName, stageImage } from "../assets/stageArt";
import { teamInk, TricolorBar } from "./BattleScore";
import { RuleIcon } from "./RuleIcon";
import { statisticalRule } from "../model/battleRules";
import { WeaponSticker } from "./Stickers";
import "./stageGallery.css";

export type StageView = { rule: string; limit: number };
export const initialStages: StageView = { rule: "", limit: 3 };
export const stageLabel = (b: Battle) => battleStageName(b) || "场地待补";
export function StagePhoto({
  b,
  className,
}: {
  b: Pick<Battle, "stage" | "stageKey" | "extra">;
  className: string;
}) {
  const src = stageImage(battleStageName(b));
  return src ? (
    <img className={className} src={src} alt="" loading="lazy" />
  ) : null;
}

export function StageGallery({
  a,
  view,
  change,
  masked,
  peek,
}: {
  a: Actions;
  view: StageView;
  change: (v: StageView) => void;
  masked?: boolean;
  peek?: Battle;
}) {
  const { rows } = a;
  const rules = useMemo(
    () => grouped(rows, statisticalRule).filter(([mode]) => !!mode),
    [rows],
  );
  const ruleGroup = rules.find(([mode]) => mode === view.rule);
  const list = ruleGroup?.[1] || rows;
  const groups = useMemo(() => grouped(list, stageLabel), [list]);
  const canExpand = groups.length > view.limit;
  return (
    <section className="stageGallery panel full">
      <div className="row galleryTools">
        <h2>对战地图</h2>
        <small aria-live="polite" aria-atomic="true">
          {groups.length} 张地图 · {list.length} 局
        </small>
        <div className="spacer" />
        {rules.length > 0 && (
          <select
            aria-label="仅筛选对战地图的规则"
            aria-controls="home-map-list"
            value={ruleGroup?.[0] || ""}
            onChange={(e) => change({ rule: e.target.value, limit: 3 })}
          >
            <option value="">全部规则</option>
            {rules.map(([mode, items]) => (
              <option key={mode} value={mode}>
                {modeName(mode)} · {items.length} 局
              </option>
            ))}
          </select>
        )}
        {groups.length > 3 && (
          <button
            className="textBtn"
            aria-expanded={view.limit > 3}
            aria-controls="home-map-list"
            onClick={() =>
              change({ ...view, limit: canExpand ? view.limit + 27 : 3 })
            }
          >
            {canExpand ? (view.limit === 3 ? "展开" : "更多") : "收起"}
            {canExpand ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
        )}
      </div>
      <div className="mapGrid" id="home-map-list">
        {groups.slice(0, view.limit).map(([name, battles]) => {
          const first = battles[0];
          const modes = grouped(battles, statisticalRule);
          const pct = Number(
            ((wins(battles) * 100) / battles.length).toFixed(1),
          );
          const label =
            name + (ruleGroup ? " · " + modeName(ruleGroup[0]) : "");
          const recent = battles.slice(0, 10).reverse();
          const sequence = masked
            ? ""
            : "，最近 " +
              recent.length +
              " 局从早到晚为" +
              recent.map((b) => (b.result === "win" ? "胜" : "负")).join("、");
          return (
            <button
              type="button"
              key={name}
              className={
                "mapTile" + (peek && battles.includes(peek) ? " isPreview" : "")
              }
              title={
                (battles.length < 5
                  ? "不足 5 局，不显示胜率"
                  : label + " · " + battles.length + " 局") + sequence
              }
              onClick={() => a.drill(battles, label)}
              aria-label={
                label +
                " · " +
                battles.length +
                " 局 · " +
                winLoss(battles) +
                (!masked && battles.length >= 5 ? " · 胜率 " + pct + "%" : "") +
                sequence +
                "，查看对局"
              }
            >
              <StagePhoto b={first} className="stageScenery" />
              <span className="mapTop">
                <span className="modeTag">
                  {modes.length === 1 && <RuleIcon mode={modes[0][0]} />}
                  {modes.length === 1
                    ? modeName(modes[0][0])
                    : modes.length + " 种规则"}
                </span>
                <ArrowUpRight size={18} />
              </span>
              <span className="mapBottom">
                <span className="mapInfo">
                  <b title={name}>{name}</b>
                  <span className="stageRecord">{winLoss(battles)}</span>
                </span>
                <strong>
                  {masked || battles.length < 5 ? battles.length : pct}
                  <small>{masked || battles.length < 5 ? " 局" : "%"}</small>
                </strong>
              </span>
              {!masked && (
                <span className="mapRun" aria-hidden="true">
                  {recent.map((b) => (
                    <i key={b.id} className={b.result}>
                      {b.result === "win" ? "胜" : "负"}
                    </i>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function Moment({ b }: { b: Battle }) {
  return (
    <div className="stageMoment" aria-hidden="true">
      <StagePhoto b={b} className="momentPhoto" />
      <div className="momentHeading">
        <RuleIcon mode={b.mode} />
        <b>{modeName(b.mode)}</b>
        <span>
          {day(b.time).slice(5)} {clock(b.time)}
        </span>
      </div>
      <strong>{stageLabel(b)}</strong>
      <div className="momentGear">
        <WeaponSticker name={b.weapon} inline />
        {b.weapon || "武器待补"} · {duration(b.duration)}
      </div>
    </div>
  );
}

export function MatchScore({
  b,
  select,
}: {
  b: Battle;
  select: (k: "mode" | "stage" | "weapon") => void;
}) {
  const unit = b.scoreUnit || "";
  const hasScore = b.ours != null && b.theirs != null;
  const ourInk = teamInk(b, 0);
  const theirInk = teamInk(b, 1);
  const ourTeamInk = b.players?.[0]?.some((p) => p.ink != null)
    ? b.players[0].reduce((s, p) => s + (p.ink ?? 0), 0)
    : undefined;
  const theirTeamInk = b.players?.[1]?.some((p) => p.ink != null)
    ? b.players[1].reduce((s, p) => s + (p.ink ?? 0), 0)
    : undefined;
  const total = hasScore ? (b.ours ?? 0) + (b.theirs ?? 0) : 0;
  const inkTotal =
    ourTeamInk != null && theirTeamInk != null
      ? ourTeamInk + theirTeamInk
      : 0;
  const threeTeams = b.third != null;
  const showGauge = hasScore || (!threeTeams && inkTotal > 0);
  const ourPct =
    hasScore && total > 0
      ? Math.max(4, Math.min(96, ((b.ours ?? 0) / total) * 100))
      : inkTotal > 0
        ? Math.max(4, Math.min(96, ((ourTeamInk ?? 0) / inkTotal) * 100))
        : 50;
  const ourGaugeLabel =
    unit === "%" && b.ours != null
      ? `${b.ours}%`
      : ourTeamInk != null
        ? `${ourTeamInk}p`
        : hasScore
          ? `${b.ours}${unit}`
          : "";
  const theirGaugeLabel =
    unit === "%" && b.theirs != null
      ? `${b.theirs}%`
      : theirTeamInk != null
        ? `${theirTeamInk}p`
        : hasScore
          ? `${b.theirs}${unit}`
          : "";
  return (
    <div
      className={"matchScore" + (showGauge ? " hasScoreGauge" : "")}
      style={
        {
          "--our-ink": ourInk,
          "--their-ink": theirInk,
          "--our-pct": `${ourPct.toFixed(1)}%`,
        } as CSSProperties
      }
    >
      <StagePhoto b={b} className="scoreScene" />
      <div className="scoreCaption">
        <RuleIcon mode={b.mode} />
        <div className="scoreLinks">
          {(["mode", "stage", "weapon"] as const).map((k) => {
            const label =
              k === "mode"
                ? modeName(b.mode)
                : k === "stage"
                  ? stageLabel(b)
                  : b.weapon || "武器待补";
            return (
              <button
                key={k}
                disabled={!b[k]}
                title={
                  b[k]
                    ? "查看同一" +
                      { mode: "规则", stage: "地图", weapon: "武器" }[k] +
                      "的对局"
                    : undefined
                }
                onClick={() => select(k)}
              >
                {k === "weapon" && <WeaponSticker name={b.weapon} inline />}
                {k === "stage" ? <b>{label}</b> : label}
                {b[k] && <ArrowUpRight size={13} />}
              </button>
            );
          })}
        </div>
      </div>
      <h3 className={threeTeams ? "scoreTricolor" : undefined}>
        <span>{threeTeams ? "我方 / 第二队 / 第三队" : "我方 / 对方"}</span>
        <b>
          {b.ours ?? "—"}
          {b.ours != null ? unit : ""}
        </b>
        <i>/</i>
        <b>
          {b.theirs ?? "—"}
          {b.theirs != null ? unit : ""}
        </b>
        {threeTeams && (
          <>
            <i>/</i>
            <b>
              {b.third}
              {unit}
            </b>
          </>
        )}
      </h3>
      {showGauge && threeTeams && (
        <div className="scoreGauge scoreThree" aria-hidden="true">
          <TricolorBar b={b} />
        </div>
      )}
      {showGauge && !threeTeams && (
        <div className="scoreGaugeRow">
          {ourGaugeLabel && (
            <span className="scoreGaugeVal ours">{ourGaugeLabel}</span>
          )}
          <div className="scoreGauge" aria-hidden="true">
            <span className="scoreGaugeOurs" />
            <span className="scoreGaugeSlash" />
            <span className="scoreGaugeTheirs" />
          </div>
          {theirGaugeLabel && (
            <span className="scoreGaugeVal theirs">{theirGaugeLabel}</span>
          )}
        </div>
      )}
    </div>
  );
}

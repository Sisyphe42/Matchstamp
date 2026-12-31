import { term } from "../i18n/game";
import { msg, uiLabel } from "../i18n";
import {
  BattleFlags,
  FilterHit,
  MedalCounts,
  SpecialFilters,
  TimeFilters,
  type Append,
} from "./BattleFilter";
import { teamInk, TricolorBar } from "./BattleScore";
import type { CSSProperties } from "react";
import { Check, ArrowUpRight, Timer } from "lucide-react";
import { Fav } from "./Home";
import { RuleIcon } from "./RuleIcon";
import { LobbyIcon, RankTierIcon } from "./GameIcons";
import { WeaponSticker } from "./Stickers";
import { battleStageName, stageImage } from "./stageArt";
import {
  day,
  clock,
  duration,
  type Actions,
  type Battle,
} from "../../../sdk/compat";
import { lobbyName, modeName } from "../model/labels";
import { eligible } from "../model/workspaceCore";
import "./battleCards.css";

type Props = {
  a: Actions;
  page: Battle[];
  append: Append;
  linked: Set<string>;
  sessions: Map<string, string>;
  selected: Set<string>;
  toggle: (id: string, checked: boolean) => void;
};

function Result({ b, append }: { b: Battle; append: Append }) {
  const result =
    b.result === "win" ? "WIN!" : b.result === "lose" ? "LOSE..." : msg("未定");
  const unit = uiLabel(b.scoreUnit || "");
  const suffix = b.scoreUnit === "分" ? "" : unit;
  const label =
    b.third == null
      ? msg("我方 {0}{1}，对方 {2}{3}", b.ours, unit, b.theirs, unit)
      : msg(
          "我方 {0}{1}，第二队 {2}{3}，第三队 {4}{5}",
          b.ours,
          unit,
          b.theirs,
          unit,
          b.third,
          unit,
        );
  return (
    <span className="bcResult">
      <span className={"bcOutcome " + b.result}>
        <FilterHit field="result" b={b} append={append}>
          {result}
        </FilterHit>
        {b.ko && (
          <FilterHit field="ko" b={b} append={append}>
            <b>KO</b>
          </FilterHit>
        )}
      </span>
      {b.ours != null && b.theirs != null && (
        <span className="bcScore">
          <FilterHit
            b={b}
            append={append}
            field="score"
            label={label}
            title={msg("追加筛选 · {0}", label)}
          >
            {b.ours}
            {suffix}
            <i>:</i>
            {b.theirs}
            {suffix}
            {b.third != null && (
              <>
                <i>:</i>
                {b.third}
                {suffix}
              </>
            )}
          </FilterHit>
        </span>
      )}
    </span>
  );
}

function cardPowerIconKind(kind?: string): "anarchy" | "x" | "fest" | "event" {
  if (!kind) return "anarchy";
  if (/x/i.test(kind)) return "x";
  if (/祭典|fest/i.test(kind)) return "fest";
  if (/活动|event|challenge/i.test(kind)) return "event";
  return "anarchy";
}

function cardRankTierClass(rank?: string): string {
  if (!rank) return "";
  const t = rank.trim().toUpperCase();
  if (t.startsWith("S+")) return " bcRankSPlus";
  if (t.startsWith("S")) return " bcRankS";
  if (t.startsWith("A")) return " bcRankA";
  if (t.startsWith("B")) return " bcRankB";
  if (t.startsWith("C")) return " bcRankC";
  return "";
}

export function BattleCards({
  a,
  page,
  linked,
  sessions,
  selected,
  toggle,
  append,
}: Props) {
  return (
    <div className="battleCards">
      {page.map((b) => {
        const hit = { b, append };
        const stageNameText = battleStageName(b);
        const stage = term(stageNameText) || b.title || msg("场地待补");
        const scene = stageImage(stageNameText);
        const stamp = b.time
          ? day(b.time) + " " + clock(b.time)
          : msg("时间待补");
        const name = term(modeName(b.mode));
        const hasMedia = linked.has(b.id);
        const stats = [
          [msg("纯击倒"), b.kills],
          [msg("助攻"), b.assists],
          [msg("阵亡"), b.deaths],
          [msg("特殊"), b.specials],
          [msg("涂地"), b.ink != null ? `${b.ink}p` : undefined],
        ] as const;
        const rank = b.rankAfter ?? b.rankBefore;
        const powerVal = b.powerAfter ?? b.powerBefore;
        const powerPrefix =
          b.powerKind === "X 战力"
            ? "X"
            : b.powerKind === "蛮颓开放分"
              ? msg("开放")
              : b.powerKind === "活动战力"
                ? msg("活动")
                : b.powerKind === "祭典战力"
                  ? msg("祭典")
                  : b.powerKind === "武器战力"
                    ? msg("武器")
                    : uiLabel(b.powerKind || "") || msg("战力");
        const powerTag =
          powerVal != null ? `${powerPrefix} ${Math.round(powerVal)}` : "";
        const medalCount = b.medals?.length ?? 0;
        const lobbyLabel = b.lobby ? term(lobbyName(b.lobby)) : "";
        const hasRich = Boolean(
          lobbyLabel || rank || powerTag || medalCount > 0,
        );
        const ourInk = teamInk(b, 0);
        const theirInk = teamInk(b, 1);
        const scoreTotal =
          b.ours != null && b.theirs != null ? b.ours + b.theirs : 0;
        const ourPct =
          b.ours != null && b.theirs != null && scoreTotal > 0
            ? Math.max(8, Math.min(92, (b.ours / scoreTotal) * 100))
            : b.result === "win"
              ? 62
              : b.result === "lose"
                ? 38
                : 50;
        return (
          <article
            key={b.id}
            aria-label={stage + " " + stamp}
            className={"battleCard" + (selected.has(b.id) ? " bcSelected" : "")}
            style={
              {
                "--bc-our-ink": ourInk,
                "--bc-their-ink": theirInk,
              } as CSSProperties
            }
          >
            <div className="bcBody" onClick={() => a.detail(b.id)}>
              <span className="bcScene">
                {scene && (
                  <FilterHit
                    {...hit}
                    field="stage"
                    label={msg("筛选场地 {0}", stage)}
                    title={msg("追加筛选 · {0}", stage)}
                  >
                    <img
                      className="bcStage"
                      loading="lazy"
                      alt=""
                      src={scene}
                    />
                  </FilterHit>
                )}
                <Result {...hit} />
                <span className="bcSceneTitle">
                  <FilterHit {...hit} field="mode">
                    <RuleIcon mode={b.mode} />
                  </FilterHit>
                  <span className="bcLocation">
                    <span>
                      <FilterHit {...hit} field="mode">
                        {name}
                      </FilterHit>
                    </span>
                    <b>
                      <FilterHit
                        {...hit}
                        field={!stageNameText && b.title ? "title" : "stage"}
                        title={msg("追加筛选 · {0}", stage)}
                      >
                        {stage}
                      </FilterHit>
                    </b>
                  </span>
                  <span className="bcInfo">
                    <BattleFlags {...hit} media={hasMedia} card />
                    {b.duration != null && (
                      <FilterHit {...hit} field="duration">
                        <span className="bcDuration">
                          <Timer size={14} aria-hidden="true" />
                          {duration(b.duration)}
                        </span>
                      </FilterHit>
                    )}
                  </span>
                </span>
                <span className="bcInkBar" aria-hidden="true">
                  {b.third != null ? (
                    <TricolorBar b={b} />
                  ) : (
                    <i style={{ width: `${ourPct.toFixed(1)}%` }} />
                  )}
                </span>
              </span>
              <span className="bcMeta">
                <b>
                  <FilterHit {...hit} field="weapon">
                    <WeaponSticker name={b.weapon} inline />
                    {term(b.weapon) || msg("武器待补")}
                  </FilterHit>
                </b>
                <TimeFilters {...hit} session={sessions.get(b.id)} card />
              </span>
              {hasRich && (
                <span className="bcRich">
                  {lobbyLabel && (
                    <FilterHit {...hit} field="lobby">
                      <span className="bcChip bcLobby">
                        <LobbyIcon lobby={b.lobby} size={14} />
                        {lobbyLabel}
                      </span>
                    </FilterHit>
                  )}
                  {rank && (
                    <FilterHit {...hit} field="rank">
                      <span
                        className={
                          "bcChip bcRank" +
                          cardRankTierClass(rank) +
                          (b.rankUp ? " bcRankUp" : "")
                        }
                        title={b.rankUp ? msg("{0} · 升段战", rank) : rank}
                      >
                        <RankTierIcon kind="anarchy" size={14} />
                        {rank}
                      </span>
                    </FilterHit>
                  )}
                  {powerTag && (
                    <FilterHit {...hit} field="power">
                      <span
                        className="bcChip bcPower"
                        title={`${uiLabel(b.powerKind || "") || msg("战力")} ${powerVal}`}
                      >
                        <RankTierIcon
                          kind={cardPowerIconKind(b.powerKind)}
                          size={14}
                        />
                        {powerTag}
                      </span>
                    </FilterHit>
                  )}
                  {medalCount > 0 && (
                    <span className="bcChip bcMedals">
                      <MedalCounts {...hit} />
                    </span>
                  )}
                </span>
              )}
              <span className="bcStats">
                {stats.map(([label, value], si) =>
                  si === 3 ? (
                    <SpecialFilters {...hit} card key={label} />
                  ) : (
                    <span key={label}>
                      <FilterHit
                        {...hit}
                        field={
                          ["kills", "assists", "deaths", "specials", "ink"][si]
                        }
                      >
                        {label}
                        <strong>{value ?? "—"}</strong>
                      </FilterHit>
                    </span>
                  ),
                )}
              </span>
              {!eligible(b) && (
                <span className="bcIssue">
                  <FilterHit {...hit} field="status">
                    {uiLabel(b.issue || "") || msg("未纳入常规统计")}
                  </FilterHit>
                </span>
              )}
            </div>
            <button
              className="bcOpen"
              aria-label={msg("查看对局 {0} {1}", stage, stamp)}
              title={msg("查看详情")}
              onClick={() => a.detail(b.id)}
            >
              <ArrowUpRight size={18} />
            </button>
            <label
              className="bcCheck"
              title={selected.has(b.id) ? msg("取消选择") : msg("选择对局")}
            >
              <input
                type="checkbox"
                aria-label={msg("选择 {0} {1}", stage, stamp)}
                checked={selected.has(b.id)}
                onChange={(e) => toggle(b.id, e.target.checked)}
              />
              <Check size={16} strokeWidth={3} aria-hidden="true" />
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

import {
  BattleFlags,
  FilterHit,
  MedalCounts,
  type Append,
} from "./BattleFilter";
import type { CSSProperties } from "react";
import { Check, ArrowUpRight, Timer } from "lucide-react";
import { Fav } from "./Home";
import { RuleIcon } from "./RuleIcon";
import { LobbyIcon, RankTierIcon, SpecialIcon } from "./GameIcons";
import { WeaponSticker } from "./Stickers";
import { weaponKit } from "./weaponKits";
import { stageImage, stageName } from "./stageArt";
import { day, clock, duration, lobbyName, modeName } from "./labels";
import { eligible } from "./core";
import type { Actions, Battle } from "./model";
import "./battleCards.css";

type Props = {
  a: Actions;
  page: Battle[];
  append: Append;
  linked: Set<string>;
  selected: Set<string>;
  toggle: (id: string, checked: boolean) => void;
};

function Result({ b, append }: { b: Battle; append: Append }) {
  const result =
    b.result === "win" ? "WIN!" : b.result === "lose" ? "LOSE..." : "未定";
  const unit = b.scoreUnit || "";
  const suffix = unit === "分" ? "" : unit;
  const label = `我方 ${b.ours}${unit}，对方 ${b.theirs}${unit}`;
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
            title={"追加筛选 · " + label}
          >
            {b.ours}
            {suffix}
            <i>:</i>
            {b.theirs}
            {suffix}
          </FilterHit>
        </span>
      )}
    </span>
  );
}

function safeCardInk(color: string | undefined, fallback: string): string {
  const c = color?.trim();
  if (c && /^(?:#[0-9a-f]{3,8}|rgba?\([\d.,\s/%]+\))$/i.test(c)) return c;
  return fallback;
}

function cardPowerIconKind(
  kind?: string,
): "anarchy" | "x" | "fest" | "event" {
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
  selected,
  toggle,
  append,
}: Props) {
  return (
    <div className="battleCards">
      {page.map((b) => {
        const hit = { b, append };
        const stageNameText = stageName(b.stage, b.extra?.["地图键"]);
        const stage = stageNameText || b.title || "场地待补";
        const scene = stageImage(b.stage, b.extra?.["地图键"]);
        const stamp = b.time ? day(b.time) + " " + clock(b.time) : "时间待补";
        const name = modeName(b.mode);
        const hasMedia = linked.has(b.id);
        const kit = weaponKit(b.weapon);
        const stats = [
          ["纯击倒", b.kills],
          ["助攻", b.assists],
          ["阵亡", b.deaths],
          ["特殊", b.specials],
          ["涂地", b.ink != null ? `${b.ink}p` : undefined],
        ] as const;
        const rank = b.rankAfter ?? b.rankBefore;
        const powerVal = b.powerAfter ?? b.powerBefore;
        const powerPrefix =
          b.powerKind === "X 战力"
            ? "X"
            : b.powerKind === "蛮颓开放分"
              ? "开放"
              : b.powerKind === "活动战力"
                ? "活动"
                : b.powerKind === "祭典战力"
                  ? "祭典"
                  : b.powerKind === "武器战力"
                    ? "武器"
                    : b.powerKind || "战力";
        const powerTag =
          powerVal != null ? `${powerPrefix} ${Math.round(powerVal)}` : "";
        const medalCount = b.medals?.length ?? 0;
        const lobbyLabel = b.lobby ? lobbyName(b.lobby) : "";
        const hasRich = Boolean(
          lobbyLabel || rank || powerTag || medalCount > 0,
        );
        const ourInk = safeCardInk(b.teams?.[0]?.color, "#c7f432");
        const theirInk = safeCardInk(b.teams?.[1]?.color, "#ff4f79");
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
                    label={"筛选场地 " + stage}
                    title={"追加筛选 · " + stage}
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
                        title={"追加筛选 · " + stage}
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
                  <i style={{ width: `${ourPct.toFixed(1)}%` }} />
                </span>
              </span>
              <span className="bcMeta">
                <b>
                  <FilterHit {...hit} field="weapon">
                    <WeaponSticker name={b.weapon} inline />
                    {b.weapon || "武器待补"}
                  </FilterHit>
                </b>
                {b.time ? (
                  <FilterHit {...hit} field="time">
                    <span className="bcTime">
                      <span>{day(b.time)}</span> {clock(b.time)}
                    </span>
                  </FilterHit>
                ) : (
                  <span className="bcTime">{stamp}</span>
                )}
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
                        title={b.rankUp ? `${rank} · 升段战` : rank}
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
                        title={`${b.powerKind || "战力"} ${powerVal}`}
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
                {stats.map(([label, value], si) => (
                  <span key={label}>
                    <FilterHit
                      {...hit}
                      field={
                        ["kills", "assists", "deaths", "specials", "ink"][si]
                      }
                    >
                      {si === 3 && kit?.special ? (
                        <span className="bcStatSp">
                          <SpecialIcon name={kit.special} size={14} />
                          {label}
                        </span>
                      ) : (
                        label
                      )}
                      <strong>{value ?? "—"}</strong>
                    </FilterHit>
                  </span>
                ))}
              </span>
              {!eligible(b) && (
                <span className="bcIssue">
                  <FilterHit {...hit} field="status">
                    {b.issue || "未纳入常规统计"}
                  </FilterHit>
                </span>
              )}
            </div>
            <button
              className="bcOpen"
              aria-label={"查看对局 " + stage + " " + stamp}
              title="查看详情"
              onClick={() => a.detail(b.id)}
            >
              <ArrowUpRight size={18} />
            </button>
            <label
              className="bcCheck"
              title={selected.has(b.id) ? "取消选择" : "选择对局"}
            >
              <input
                type="checkbox"
                aria-label={`选择 ${stage} ${stamp}`}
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

import {
  BattleFlags,
  FilterHit,
  MedalCounts,
  SpecialFilters,
  TimeFilters,
  type Append,
} from "./BattleFilter";
import { medalCounts, medalTier, tierLabels } from "../model/medals";
import { OrderOptions, ordered } from "./OrderOptions";
import { ReviewList } from "../../../src/ReviewList";
import { detachNote } from "../../../src/highlights";
import { HighlightNotes } from "../../../src/HighlightLibrary";
import { removeReviews } from "../../../src/reviews";
import { BattleCards } from "./BattleCards";
import { MatchScore } from "./StageGallery";
import { StatSticker, WeaponSticker } from "./Stickers";
import { RuleIcon } from "./RuleIcon";
import {
  LobbyIcon,
  MedalIcon,
  RankTierIcon,
  RoleIcon,
  SpecialIcon,
} from "./GameIcons";
import {
  DetailNav,
  DetailSource,
  RosterPlayerCell,
  RosterTeam,
  useDetailNotes,
} from "./DetailParts";
import { BattlePlayerKit, PlayerCardModal } from "./PlayerCardModal";
import { pickRandomInks } from "../assets/inkPool";
import { weaponKit } from "../model/weaponKits";
import { battleStageName, stageImage } from "../assets/stageArt";
import { applyChanges, changes, type BulkChange } from "../../../src/bulk";
import {
  useEffect,
  useState,
  useMemo,
  useRef,
  type CSSProperties,
} from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  LayoutGrid,
  List,
  Trash2,
  Pencil,
  Video,
} from "lucide-react";
import type { Actions, Battle, Player } from "../../../src/model";
import { day, clock, duration } from "../../../src/labels";
import { lobbyName, modeName } from "../model/labels";
import { exportRows } from "../../../src/core";
import { eligible, value } from "../model/workspaceCore";
import { Modal, Fav, Result } from "./Home";
import "./richBattle.css";

const rosterStats = ["纯击倒", "助攻", "阵亡", "特殊", "涂地"] as const;

function normalizeRank(raw?: string): string | undefined {
  const s = raw?.trim();
  if (!s) return;
  return /^[a-z][+-]?$/i.test(s) ? s.toUpperCase() : s;
}

function parseNumber(raw?: string): number | undefined {
  if (!raw?.trim()) return;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function fmtPower(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function roleLabel(role?: string): string {
  if (!role) return "";
  switch (role.trim().toLowerCase()) {
    case "attacker":
    case "attack":
    case "attack1":
    case "attack2":
      return "进攻";
    case "defender":
    case "defense":
      return "防守";
    default:
      return role;
  }
}

function safeColor(color?: string): string | undefined {
  const c = color?.trim();
  if (!c) return;
  return /^(?:#[0-9a-f]{3,8}|rgba?\([\d.,\s/%]+\))$/i.test(c) ? c : undefined;
}

function rankTierClass(rank?: string): string {
  if (!rank) return "";
  const t = rank.trim().toUpperCase();
  if (t.startsWith("S+")) return "rankTierSPlus";
  if (t.startsWith("S")) return "rankTierS";
  if (t.startsWith("A")) return "rankTierA";
  if (t.startsWith("B")) return "rankTierB";
  if (t.startsWith("C")) return "rankTierC";
  return "";
}

function battleDecalIndex(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 7;
}

function powerIconKind(kind?: string): "anarchy" | "x" | "fest" | "event" {
  if (!kind) return "anarchy";
  if (/x/i.test(kind)) return "x";
  if (/祭典|fest/i.test(kind)) return "fest";
  if (/活动|event|challenge/i.test(kind)) return "event";
  return "anarchy";
}

const STAT_COL_INDEX: Partial<Record<Key, number>> = {
  kills: 0,
  assists: 1,
  deaths: 2,
  specials: 3,
  ink: 4,
};

function extractRichMeta(b: Battle) {
  const extra = b.extra || {};
  const rankBefore = b.rankBefore || normalizeRank(extra["赛前段位"]);
  const rankAfter = b.rankAfter || normalizeRank(extra["赛后段位"]);
  const rankExpChange = b.rankExpChange ?? parseNumber(extra["段位分变化"]);
  const rankUp = Boolean(b.rankUp);

  let rankText = "";
  if (rankBefore && rankAfter && rankBefore !== rankAfter)
    rankText = `${rankBefore} → ${rankAfter}`;
  else rankText = rankAfter || rankBefore || "";

  let powerBefore = b.powerBefore;
  let powerAfter = b.powerAfter;
  let powerKind = b.powerKind;
  if (powerBefore == null && powerAfter == null) {
    const xb = parseNumber(extra["X 赛前"]);
    const xa = parseNumber(extra["X 赛后"]);
    if (xb != null || xa != null) {
      powerBefore = xb;
      powerAfter = xa;
      powerKind = "X 战力";
    } else if (parseNumber(extra["开放分"]) != null) {
      powerAfter = parseNumber(extra["开放分"]);
      powerKind = "蛮颓开放分";
    } else if (parseNumber(extra["活动分"]) != null) {
      powerAfter = parseNumber(extra["活动分"]);
      powerKind = "活动战力";
    } else if (parseNumber(extra["祭典分"]) != null) {
      powerAfter = parseNumber(extra["祭典分"]);
      powerKind = "祭典战力";
    }
  }
  let powerText = "";
  if (powerBefore != null && powerAfter != null && powerBefore !== powerAfter)
    powerText = `${fmtPower(powerBefore)} → ${fmtPower(powerAfter)}`;
  else if (powerAfter != null) powerText = fmtPower(powerAfter);
  else if (powerBefore != null) powerText = fmtPower(powerBefore);

  const medals = b.medals?.length ? b.medals : undefined;
  const replayCode = b.replayCode?.trim() || undefined;
  const hasRich = Boolean(
    rankText ||
    rankExpChange != null ||
    rankUp ||
    powerText ||
    replayCode ||
    medals?.length,
  );
  return {
    rankText,
    rankTier: rankTierClass(rankAfter || rankBefore),
    rankExpChange,
    rankUp,
    powerKind: powerKind || "战力",
    powerText,
    replayCode,
    medals,
    hasRich,
  };
}

function BattleRoster({ b }: { b: Battle }) {
  const [activePlayer, setActivePlayer] = useState<{
    player: Player;
    teamInk: string;
    teamLabel: string;
  } | null>(null);
  const teamInks = useMemo(
    () => pickRandomInks(Math.max(b.players?.length ?? 2, 2) * 4),
    [b.id, b.players?.length],
  );
  return (
    <>
      {b.players?.length ? (
        <div className="rosterTeams">
          {b.players.map((team, i) => {
            if (!team.length) return null;
            const teamMeta = b.teams?.[i];
            const teamInk =
              safeColor(teamMeta?.color) ||
              (i === 0 ? "#c7f432" : i === 1 ? "#ff4f79" : "#2be0b8");
            const fallback = ["我方", "对方", "第三队"][i] || `队伍 ${i + 1}`;
            const teamTitle = teamMeta?.name
              ? `${fallback} · ${teamMeta.name}`
              : fallback;
            const hasKills = team.some((x) => x.kills != null);
            const hasInk = team.some((x) => x.ink != null);
            const totalKills = hasKills
              ? team.reduce((sum, x) => sum + (x.kills ?? 0), 0)
              : undefined;
            const totalInk = hasInk
              ? team.reduce((sum, x) => sum + (x.ink ?? 0), 0)
              : undefined;
            const teamOutcome =
              b.mode === "tricolor" && i > 0
                ? undefined
                : b.result === "win"
                  ? i === 0
                    ? "win"
                    : "lose"
                  : b.result === "lose"
                    ? i === 0
                      ? "lose"
                      : "win"
                    : undefined;
            return (
              <RosterTeam
                key={i}
                index={i}
                teamInk={teamInk}
                inks={teamInks.slice(i * 4, i * 4 + 4)}
                title={
                  <>
                    {teamOutcome && (
                      <span className={"rosterTeamOutcome " + teamOutcome}>
                        {teamOutcome === "win" ? "WIN!" : "LOSE..."}
                      </span>
                    )}
                    <b className="rosterTeamName">{teamTitle}</b>
                    {teamMeta?.role && (
                      <span className="teamRole">
                        <RoleIcon role={teamMeta.role} size={14} />
                        {roleLabel(teamMeta.role)}
                      </span>
                    )}
                    {teamMeta?.streak != null && teamMeta.streak > 0 && (
                      <span className="teamStreak">
                        {teamMeta.streak} 连胜
                      </span>
                    )}
                  </>
                }
                totals={
                  (totalKills != null || totalInk != null) && (
                    <span className="rosterTeamTotals">
                      {totalKills != null && (
                        <span
                          className="rosterTeamSum"
                          title="全队纯击倒小计"
                        >
                          <StatSticker index={0} />
                          <strong>{totalKills}</strong>
                        </span>
                      )}
                      {totalInk != null && (
                        <span className="rosterTeamSum" title="全队涂地小计">
                          <StatSticker index={4} />
                          <strong>{totalInk}p</strong>
                        </span>
                      )}
                    </span>
                  )
                }
              >
                <table className="roster" aria-label={teamTitle + "成员战绩"}>
                  <thead>
                    <tr>
                      <th>
                        <span className="sr-only">玩家</span>
                      </th>
                      <th>
                        <span className="sr-only">武器</span>
                      </th>
                      {rosterStats.map((label, idx) => (
                        <th
                          key={label}
                          className="rosterNumTh"
                          title={label}
                          aria-label={label}
                        >
                          <span
                            className="rosterStatTh"
                            title={label}
                            aria-label={label}
                            data-tip={label}
                            tabIndex={0}
                          >
                            <StatSticker index={idx} />
                            <span className="sr-only">{label}</span>
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {team.map((x, j) => {
                      const pKit = weaponKit(x.weapon, x.sub, x.special);
                      const openCard = () =>
                        setActivePlayer({
                          player: x,
                          teamInk,
                          teamLabel: teamTitle,
                        });
                      return (
                        <tr
                          key={i + "-" + j}
                          data-team={i}
                          data-summary={`击倒 ${x.kills ?? "—"} · 助攻 ${x.assists ?? "—"} · 倒下 ${x.deaths ?? "—"}`}
                          className={
                            "rosterRowClickable " +
                            (x.me ? "mine " : "") +
                            (x.disconnected ? "disconnected" : "")
                          }
                          onClick={openCard}
                        >
                          <RosterPlayerCell player={x} openCard={openCard} />
                          <td className="rosterWeaponCell">
                            <span className="rosterWeapon">
                              <WeaponSticker name={x.weapon} inline />
                              <span>{x.weapon}</span>
                            </span>
                          </td>
                          {(
                            [
                              x.kills,
                              x.assists,
                              x.deaths,
                              x.specials,
                              x.ink,
                            ] as const
                          ).map((v, k) => (
                            <td
                              key={k}
                              className={"rosterNum rosterNum-" + k}
                            >
                              <span
                                className="rosterSmallLabel"
                                aria-hidden="true"
                              >
                                {rosterStats[k]}
                              </span>
                              {k === 3 ? (
                                <span className="rosterSpecialCell">
                                  {pKit?.special ? (
                                    <SpecialIcon
                                      name={pKit.special}
                                      size={18}
                                    />
                                  ) : (
                                    <StatSticker index={3} />
                                  )}
                                  <span>{v ?? "—"}</span>
                                </span>
                              ) : k === 4 ? (
                                v != null ? (
                                  `${v}p`
                                ) : (
                                  "—"
                                )
                              ) : (
                                (v ?? "—")
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </RosterTeam>
            );
          })}
        </div>
      ) : (
        <p className="muted">没有完整的成员记录</p>
      )}
      {activePlayer && (
        <PlayerCardModal
          player={activePlayer.player}
          teamInk={activePlayer.teamInk}
          teamLabel={activePlayer.teamLabel}
          close={() => setActivePlayer(null)}
        >
          <BattlePlayerKit player={activePlayer.player} />
        </PlayerCardModal>
      )}
    </>
  );
}

export function Detail({
  a,
  b,
  close,
  step,
  facet,
}: {
  a: Actions;
  b: Battle;
  close: () => void;
  step: (n: number) => void;
  facet: (k: string, v: string) => void;
}) {
  const { leave, editor } = useDetailNotes(a, b);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    setCopied(false);
    if (copyTimer.current !== undefined) {
      clearTimeout(copyTimer.current);
      copyTimer.current = undefined;
    }
  }, [b.id]);
  useEffect(
    () => () => {
      if (copyTimer.current !== undefined) {
        clearTimeout(copyTimer.current);
        copyTimer.current = undefined;
      }
    },
    [],
  );
  const media = a.profile.media.filter((m) =>
    m.links.some((l) => l.battleId === b.id),
  );
  const transition = (from?: number, to?: number) =>
    from == null && to == null
      ? undefined
      : (from ?? "—") + " → " + (to ?? "—");
  const settlement = [
    ["活动", b.eventName ?? b.eventKey],
    ["祭典倍率赛", b.festDragon],
    ["海螺争夺战", b.conchClash],
    ["段位分", transition(b.rankExpBefore, b.rankExpAfter)],
    ["金钱", transition(b.cashBefore, b.cashAfter)],
    ["己方总涂地", b.ourTeamInk],
    ["对方总涂地", b.theirTeamInk],
    ["第三队总涂地", b.thirdTeamInk],
    ["第三队", b.third == null ? undefined : b.third + "%"],
    ["信号", b.signal],
    ["队内排名", b.teamRank],
    [
      "等级",
      [b.levelBefore, b.levelAfter].filter((v) => v != null).join(" → ") ||
        undefined,
    ],
    [
      "挑战",
      b.challengeWins != null || b.challengeLosses != null
        ? (b.challengeWins ?? "—") + " 胜 " + (b.challengeLosses ?? "—") + " 负"
        : undefined,
    ],
    [
      "祭典贡献度",
      [b.cloutBefore, b.cloutAfter].filter((v) => v != null).join(" → ") ||
        undefined,
    ],
    ["获得贡献度", b.cloutChange],
  ].filter(([, value]) => value != null);
  const rich = extractRichMeta(b);
  const showTeams = Boolean(
    b.teams &&
    (b.teams.length > 2 || !b.players?.length) &&
    b.teams.some((t) => t.name || t.role || (t.streak != null && t.streak > 0)),
  );
  const myPlayer = b.players?.flat().find((x) => x.me);
  const myKit = weaponKit(b.weapon, myPlayer?.sub, myPlayer?.special);
  async function copyReplay() {
    if (!rich.replayCode) return;
    try {
      await navigator.clipboard?.writeText(rich.replayCode);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
    setCopied(true);
    a.notify("已复制回放码");
    if (copyTimer.current !== undefined) clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => {
      setCopied(false);
      copyTimer.current = undefined;
    }, 1500);
  }
  return (
    <Modal
      wide
      title={b.title || "对局详情"}
      close={() => {
        if (leave()) close();
      }}
    >
      <div
        className="battleDetailBody"
        data-result={b.result}
        data-decal={battleDecalIndex(b.id)}
      >
        <div className="row wrap matchMeta">
          <Result b={b} />
          {b.ko != null && (
            <b className={"metaKo" + (b.ko ? " isKo" : "")}>
              {b.ko ? "KO" : "非 KO"}
            </b>
          )}
          <b className="metaChip metaTime">
            {day(b.time)} {clock(b.time)}
          </b>
          <span className="metaChip">{duration(b.duration)}</span>
          <span className="metaChip metaLobby">
            <LobbyIcon lobby={b.lobby} size={15} />
            <span>{lobbyName(b.lobby)}</span> · {b.version || "未知版本"}
          </span>
          <Fav a={a} b={b} />
          <div className="spacer" />
          <DetailNav step={(n) => leave() && step(n)} />
        </div>
        {b.issue && <div className="notice">未纳入常规统计 · {b.issue}</div>}
        <MatchScore b={b} select={(k) => leave() && facet(k, b[k])} />
        <div className="quickStats">
          {[
            ["纯击倒", b.kills],
            ["助攻", b.assists],
            ["阵亡", b.deaths],
            ["特殊", b.specials],
            ["涂地", b.ink != null ? `${b.ink}p` : undefined],
          ].map(([k, v], index) => (
            <div key={k}>
              {index === 3 && myKit?.special ? (
                <SpecialIcon name={myKit.special} size={22} />
              ) : (
                <StatSticker index={index} />
              )}
              {k}
              <strong>{v ?? "—"}</strong>
            </div>
          ))}
        </div>
        {b.totalKills != null && (
          <small className="totalKillsHint">含助攻击倒 {b.totalKills}</small>
        )}
        {!!settlement.length && (
          <div className="richStrip">
            <div className="richRow">
              {settlement.map(([label, value]) => (
                <span className="richItem" key={label}>
                  <span className="richLabel">{label}</span>
                  <strong>{value}</strong>
                </span>
              ))}
            </div>
          </div>
        )}
        {rich.hasRich && (
          <div className="richStrip">
            {(rich.rankText ||
              rich.rankExpChange != null ||
              rich.rankUp ||
              rich.powerText ||
              rich.replayCode) && (
              <div className="richRow">
                {(rich.rankText ||
                  rich.rankExpChange != null ||
                  rich.rankUp ||
                  rich.powerText) && (
                  <div className="richPrimary">
                    {(rich.rankText || rich.rankExpChange != null) && (
                      <span className="richItem">
                        <RankTierIcon kind="anarchy" size={18} />
                        <span className="richLabel">段位</span>
                        {rich.rankText && (
                          <strong className={"richRankVal " + rich.rankTier}>
                            {rich.rankText}
                          </strong>
                        )}
                        {rich.rankExpChange != null && (
                          <span
                            className={
                              "richDelta " +
                              (rich.rankExpChange > 0
                                ? "pos"
                                : rich.rankExpChange < 0
                                  ? "neg"
                                  : "")
                            }
                          >
                            {rich.rankExpChange > 0 ? "+" : ""}
                            {rich.rankExpChange}p
                          </span>
                        )}
                      </span>
                    )}
                    {rich.rankUp && <span className="richBadge">升段战</span>}
                    {rich.powerText && (
                      <span className="richItem">
                        <RankTierIcon
                          kind={powerIconKind(rich.powerKind)}
                          size={17}
                        />
                        <span className="richLabel">{rich.powerKind}</span>
                        <strong className="richPowerVal">
                          {rich.powerText}
                        </strong>
                      </span>
                    )}
                  </div>
                )}
                {rich.replayCode && (
                  <span className="richItem richReplay">
                    <span className="richLabel">回放码</span>
                    <button
                      type="button"
                      className={"richReplayBtn" + (copied ? " copied" : "")}
                      title={copied ? "已复制回放码" : "点击复制回放码"}
                      aria-label={
                        copied
                          ? "已复制回放码"
                          : `复制回放码 ${rich.replayCode}`
                      }
                      onClick={copyReplay}
                    >
                      <code className="richCode">{rich.replayCode}</code>
                      <span className="richCopy">
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                        {copied ? "已复制 ✓" : "复制"}
                      </span>
                    </button>
                  </span>
                )}
              </div>
            )}
            {rich.medals && (
              <div className="richMedals">
                {rich.medals.map((m, i) => {
                  const tier = medalTier(b, i);
                  return (
                    <span
                      key={m}
                      className={"richMedal " + tier}
                      title={tierLabels[tier] + "徽章"}
                    >
                      {tier !== "unknown" && (
                        <MedalIcon tier={tier} size={32} />
                      )}
                      <span className="richMedalText">{m}</span>
                      <span className="richMedalTab" aria-hidden="true" />
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {showTeams && b.teams && (
          <div className="teamBar">
            {b.teams.map((t, i) => {
              if (!t.name && !t.role && t.streak == null && !t.color)
                return null;
              const swatch = safeColor(t.color);
              const fallback = ["我方", "对方", "第三队"][i] || `队伍 ${i + 1}`;
              return (
                <span
                  key={i}
                  className="teamChip"
                  style={
                    swatch
                      ? ({ "--team-ink": swatch } as CSSProperties)
                      : undefined
                  }
                >
                  {swatch && (
                    <i
                      className="teamSwatch"
                      style={{ background: swatch }}
                      aria-hidden="true"
                    />
                  )}
                  <b>{t.name || fallback}</b>
                  {t.role && (
                    <span className="teamRole">
                      <RoleIcon role={t.role} size={15} />
                      {roleLabel(t.role)}
                    </span>
                  )}
                  {t.streak != null && t.streak > 0 && (
                    <span className="teamStreak">{t.streak} 连胜</span>
                  )}
                </span>
              );
            })}
          </div>
        )}
        <BattleRoster key={b.id} b={b} />
        <div className="row wrap detailMediaRow">
          <b>关联素材</b>
          {media.length ? (
            media.map((m) => (
              <button
                key={m.id}
                className="btn"
                onClick={() =>
                  leave() &&
                  a.openMedia(
                    m.id,
                    m.links.find((l) => l.battleId === b.id)?.start,
                  )
                }
              >
                {m.name}
              </button>
            ))
          ) : (
            <button
              className="textBtn"
              onClick={() => leave() && a.openMedia()}
            >
              去媒体库关联
            </button>
          )}
        </div>
        <HighlightNotes profile={a.profile} battleId={b.id} openHighlight={(id, clip) => {
          if (leave()) a.openHighlight(id, clip);
        }} />
        <ReviewList {...a} target="battle" id={b.id} />
        {editor}
        <DetailSource record={b}>
          {a.profile.history
            .filter((r) => r.after?.id === b.id)
            .map((h) => (
              <p key={h.id}>
                {day(h.time)} {h.label}
              </p>
            ))}
        </DetailSource>
        <div className="row between wrap detailFooter">
          <button
            className="btn danger"
            onClick={() => {
              if (
                !confirm(
                  "移除此局和笔记、修订记录，并解除 " +
                    media.length +
                    " 个素材关联？原始文件不受影响。",
                )
              )
                return;
              a.update((p) => {
                removeReviews(p, "battle", b.id);
                detachNote(p, b.id);
                p.battles = p.battles.filter((x) => x.id !== b.id);
                p.history = p.history.filter(
                  (h) => h.after?.id !== b.id && h.before?.id !== b.id,
                );
                for (const m of p.media)
                  m.links = m.links.filter((l) => l.battleId !== b.id);
              });
              close();
            }}
          >
            <Trash2 size={15} />
            移除对局
          </button>
          <button className="btn" onClick={() => leave() && a.edit(b)}>
            <Pencil size={15} />
            修订对局
          </button>
        </div>
      </div>
    </Modal>
  );
}
const fields = {
  result: "结果",
  time: "时间",
  mode: "规则",
  stage: "场地",
  weapon: "武器",
  duration: "局时",
  ko: "KO",
  kills: "击倒",
  assists: "助攻",
  deaths: "阵亡",
  specials: "特殊",
  ink: "涂地",
  medals: "徽章",
  lobby: "模式",
  version: "版本",
  session: "场次",
  issue: "状态",
  source: "来源",
  title: "标题",
};
type Key = keyof typeof fields;
const keys = Object.keys(fields) as Key[];

function cellTitle(k: Key, b: Battle, sessions: Map<string, string>) {
  if (k === "duration") return;
  const label =
    k === "mode"
      ? modeName(b.mode)
      : k === "lobby"
        ? lobbyName(b.lobby)
        : value(b, k === "issue" ? "status" : k, sessions);
  return fields[k] + " · " + (label || "—");
}

export function Battles({
  a,
  rows,
  sessions,
  compare,
  append: addFilter,
  linked,
  notes = false,
}: {
  a: Actions;
  rows: Battle[];
  sessions: Map<string, string>;
  compare: (x: string[], y: string[]) => void;
  append: Append;
  linked: Set<string>;
  notes?: boolean;
}) {
  const { profile: p } = a;
  const viewKey = "ink-battle-cards:" + p.id;
  const [cards, showCards] = useState(() => {
    try {
      return a.practice || localStorage.getItem(viewKey) !== "0";
    } catch {
      return true;
    }
  });
  function changeView(next: boolean) {
    showCards(next);
    if (a.practice) return;
    try {
      localStorage.setItem(viewKey, next ? "1" : "0");
    } catch {
      a.notify("本次切换已生效，无法记住视图偏好");
    }
  }
  const [offset, move] = useState(0),
    [selected, select] = useState<string[]>([]),
    [group, setGroup] = useState<string[]>([]),
    [sort, setSort] = useState<[Key, number][]>([["time", -1]]);
  const [undo, history] = useState<BulkChange[]>([]);
  const append: Append = (b, k, v) => {
    move(0);
    addFilter(b, k, v);
  };
  const order = ordered(keys, p.prefs.columnOrder);
  const hidden = Array.isArray(p.prefs.columns)
    ? [
        ...new Set<string>([
          ...p.prefs.columns,
          ...(p.prefs.columnOrder ? [] : ["medals"]),
        ]),
      ]
    : ["issue", "medals", "version", "lobby", "session", "source", "title"];
  const cols = order.filter((k) => !hidden.includes(k));
  const sorted = useMemo(
    () =>
      [...rows].sort((a, b) => {
        for (const [k, s] of sort) {
          if (k === "medals") {
            const x = medalCounts(a),
              y = medalCounts(b);
            const diff =
              x.gold - y.gold || x.silver - y.silver || x.unknown - y.unknown;
            if (diff) return s * diff;
            continue;
          }
          const l = k === "session" ? sessions.get(a.id) : a[k],
            r = k === "session" ? sessions.get(b.id) : b[k];
          if (l === r) continue;
          if (l == null || r == null) return l == null ? 1 : -1;
          return (
            s *
            (typeof l === "number"
              ? l - Number(r)
              : String(l).localeCompare(String(r), "zh"))
          );
        }
        return 0;
      }),
    [rows, sort, sessions],
  );
  const start = Math.max(
    0,
    Math.min(offset, Math.floor((rows.length - 1) / 50) * 50),
  );
  const page = sorted.slice(start, start + 50),
    sel = new Set(selected),
    picked = sorted.filter((b) => sel.has(b.id));
  function toggle(id: string, checked: boolean) {
    checked ? sel.add(id) : sel.delete(id);
    select([...sel]);
  }
  const selectPage = (
    <input
      type="checkbox"
      aria-label="全选此页"
      disabled={!page.length}
      checked={!!page.length && page.every((b) => sel.has(b.id))}
      onChange={(e) => {
        page.forEach((b) =>
          e.target.checked ? sel.add(b.id) : sel.delete(b.id),
        );
        select([...sel]);
      }}
    />
  );
  function bulk(key: "tags" | "session" | "favorite") {
    const val =
      key === "favorite"
        ? "yes"
        : prompt(
            key === "tags"
              ? "要添加的标签，用空格分隔"
              : "输入场次名称，选择部分对局可拆分或合并场次。留空恢复自动分组。",
          )?.trim();
    if (
      val == null ||
      !confirm("将修改 " + picked.length + " 场对局，可在当前页面撤销。")
    )
      return;
    const batch = changes(picked, key, val);
    history(batch);
    a.update((d) => applyChanges(d.battles, batch));
    select([]);
  }
  function goPage(button: HTMLButtonElement, next: number) {
    move(next);
    if (cards) button.closest("section")?.scrollIntoView({ block: "start" });
  }
  return (
    <section className="panel">
      <div className="row wrap">
        <h2>
          {notes ? "复盘手记" : "对局记录"} · {rows.length}
        </h2>
        <div className="battleView" role="group" aria-label="对局视图">
          <button aria-pressed={!cards} onClick={() => changeView(false)}>
            <List size={16} />
            表格
          </button>
          <button data-guide="cards" aria-pressed={cards} onClick={() => changeView(true)}>
            <LayoutGrid size={16} />
            卡片
          </button>
        </div>
        <div className="spacer" />
        <button
          className="btn"
          disabled={!rows.length}
          data-battle-help="export"
          onClick={() => exportRows(picked.length ? picked : sorted, "csv")}
        >
          导出 CSV
        </button>
        <button
          className="btn"
          disabled={!rows.length}
          data-battle-help="export"
          onClick={() => exportRows(picked.length ? picked : sorted, "json")}
        >
          导出 JSON
        </button>
        {!cards && (
          <button
            className="btn"
            data-battle-help="density"
            onClick={() =>
              a.update((d) => {
                d.prefs.dense = !d.prefs.dense;
              })
            }
          >
            {p.prefs.dense ? "舒展" : "紧凑"}
          </button>
        )}
      </div>
      {cards ? (
        <div className="row wrap bcToolbar">
          <label>{selectPage}全选此页</label>
          <div className="spacer" />
          {sort.length > 1 && (
            <span className="muted">
              多列排序 ·{" "}
              {sort
                .map(([field, dir]) => fields[field] + (dir === 1 ? "↑" : "↓"))
                .join(" / ")}
            </span>
          )}
          <select
            aria-label="卡片排序"
            value={sort[0][0]}
            onChange={(e) => {
              setSort([[e.target.value as Key, sort[0][1]]]);
              move(0);
            }}
          >
            {keys.map((k) => (
              <option key={k} value={k}>
                {fields[k]}
              </option>
            ))}
          </select>
          <button
            className="btn"
            onClick={() => {
              setSort([[sort[0][0], -sort[0][1]], ...sort.slice(1)]);
              move(0);
            }}
          >
            {sort[0][1] === 1 ? "升序 ↑" : "降序 ↓"}
          </button>
        </div>
      ) : (
        <details className="battleColumns">
          <summary>显示列与排序</summary>
          <small className="muted">
            单击切换，长按拖动调整列顺序。点击表头排序，按住 Shift 追加。
          </small>
          <OrderOptions
            items={order}
            label={(k) => fields[k]}
            hidden={hidden}
            onChange={(order, hidden) =>
              a.update((d) => {
                d.prefs.columnOrder = order;
                d.prefs.columns = hidden;
              })
            }
          />
        </details>
      )}
      {Boolean(undo.length || picked.length || group.length) && (
        <div
          className={"row wrap notice" + (cards ? " bcBatch" : "")}
          data-battle-help="batch"
        >
          <b>已选 {picked.length} 局</b>
          {!!picked.length && (
            <>
              <button className="btn" onClick={() => bulk("favorite")}>
                收藏
              </button>
              <button className="btn" onClick={() => bulk("tags")}>
                加标签
              </button>
              <button
                className="btn"
                data-battle-help="assign"
                onClick={() => bulk("session")}
              >
                分配场次
              </button>
              <button
                className="btn"
                data-battle-help="compare"
                onClick={() => {
                  setGroup(picked.map((b) => b.id));
                  select([]);
                }}
              >
                作为 A 组
              </button>
              {!!group.length && (
                <button
                  className="btn primary"
                  data-battle-help="compare"
                  onClick={() =>
                    compare(
                      group,
                      picked.map((b) => b.id),
                    )
                  }
                >
                  与 A 组 {group.length} 局比较
                </button>
              )}
            </>
          )}
          <button
            onClick={() => {
              select([]);
              setGroup([]);
            }}
          >
            清空选择
          </button>
          {!!undo.length && (
            <button
              className="btn"
              onClick={() => {
                a.update((d) => applyChanges(d.battles, undo, true));
                history([]);
              }}
            >
              撤销批量修改
            </button>
          )}
        </div>
      )}
      {cards ? (
        <BattleCards
          a={a}
          page={page}
          selected={sel}
          linked={linked}
          sessions={sessions}
          toggle={toggle}
          append={append}
        />
      ) : (
        <div className="scroll battleTableWrap">
          <table className={"battleTable" + (p.prefs.dense ? " dense" : "")}>
            <thead>
              <tr>
                <th className="btCheckCol">{selectPage}</th>
                <th className="btDetailCol">详情</th>
                {cols.map((k) => {
                  const activeSort = sort.find((s) => s[0] === k);
                  const statIdx = STAT_COL_INDEX[k];
                  return (
                    <th
                      key={k}
                      className={
                        (statIdx != null ? "btNumCol " : "") +
                        (activeSort ? "isSorted" : "")
                      }
                    >
                      <button
                        className={activeSort ? "isSorted" : undefined}
                        title={fields[k]}
                        aria-label={fields[k]}
                        data-tip={statIdx != null ? fields[k] : undefined}
                        onClick={(e) => {
                          const pair: [Key, number] = [
                            k,
                            activeSort?.[1] === -1 ? 1 : -1,
                          ];
                          setSort(
                            e.shiftKey
                              ? [...sort.filter((s) => s[0] !== k), pair]
                              : [pair],
                          );
                          move(0);
                        }}
                      >
                        {statIdx != null ? (
                          <>
                            <StatSticker index={statIdx} />
                            <span className="sr-only">{fields[k]}</span>
                          </>
                        ) : (
                          fields[k]
                        )}
                        {activeSort?.[1] === -1 ? " ↓" : activeSort ? " ↑" : ""}
                      </button>
                    </th>
                  );
                })}
                <th className="btFavCol">收藏</th>
              </tr>
            </thead>
            <tbody>
              {page.map((b) => {
                const hit = { b, append };
                const stageNameText = battleStageName(b);
                const stageImg = stageImage(stageNameText);
                const stageText = stageNameText || b.title || "未命名";
                const rankVal = b.rankAfter ?? b.rankBefore;
                const powerVal = b.powerAfter ?? b.powerBefore;
                const hasMedia = linked.has(b.id);
                return (
                  <tr
                    key={b.id}
                    data-result={b.result}
                    className={sel.has(b.id) ? "mine" : ""}
                    onDoubleClick={() => a.detail(b.id)}
                  >
                    <td className="btCheckCol">
                      <input
                        type="checkbox"
                        aria-label={"选择 " + b.id}
                        checked={sel.has(b.id)}
                        onChange={(e) => toggle(b.id, e.target.checked)}
                      />
                    </td>
                    <td className="btDetailCol">
                      <button
                        className="deepLink btOpenBtn"
                        aria-label="查看"
                        title={
                          "查看详情 · " +
                          stageText +
                          " " +
                          day(b.time) +
                          " " +
                          clock(b.time)
                        }
                        onClick={() => a.detail(b.id)}
                      >
                        {hasMedia && <Video size={13} />}
                        <span>查看</span>
                        <ArrowUpRight
                          size={15}
                          className="btCompactOpen"
                          aria-hidden="true"
                        />
                      </button>
                    </td>
                    {cols.map((k) => {
                      const statIdx = STAT_COL_INDEX[k];
                      return (
                        <td
                          key={k}
                          className={
                            statIdx != null ? `btNum btNum-${k}` : `btCol-${k}`
                          }
                        >
                          {k === "medals" ? (
                            <MedalCounts b={b} append={append} />
                          ) : k === "result" ? (
                            <span className="btResultCell">
                              <FilterHit
                                {...hit}
                                field="result"
                                title={
                                  "筛选结果 · " +
                                  (b.result === "win"
                                    ? "胜"
                                    : b.result === "lose"
                                      ? "负"
                                      : "未定")
                                }
                              >
                                <Result b={b} />
                              </FilterHit>
                              {(rankVal || powerVal != null) && (
                                <span className="btResultSub">
                                  {rankVal && (
                                    <FilterHit
                                      b={b}
                                      append={append}
                                      field="rank"
                                      title={"筛选段位 · " + rankVal}
                                    >
                                      <span
                                        className={
                                          "btMiniRank " + rankTierClass(rankVal)
                                        }
                                      >
                                        {rankVal}
                                      </span>
                                    </FilterHit>
                                  )}
                                  {powerVal != null && (
                                    <FilterHit
                                      b={b}
                                      append={append}
                                      field="power"
                                      title={
                                        (b.powerKind || "战力") +
                                        " · " +
                                        powerVal
                                      }
                                    >
                                      <span className="btMiniPower">
                                        {Math.round(powerVal)}
                                      </span>
                                    </FilterHit>
                                  )}
                                </span>
                              )}
                            </span>
                          ) : k === "stage" ? (
                            <span className="btStageCell">
                              <FilterHit
                                b={b}
                                append={append}
                                field={
                                  !stageNameText && b.title ? "title" : "stage"
                                }
                                label={stageText}
                                title={"追加筛选 · " + stageText}
                              >
                                <span className="btStageBtn">
                                  {stageImg && (
                                    <img
                                      className="btStageThumb"
                                      src={stageImg}
                                      alt=""
                                      loading="lazy"
                                      decoding="async"
                                      width={44}
                                      height={24}
                                    />
                                  )}
                                  <span className="btStageName">
                                    {stageText}
                                  </span>
                                </span>
                              </FilterHit>
                              <BattleFlags
                                b={b}
                                append={append}
                                media={hasMedia}
                              />
                            </span>
                          ) : k === "time" ? (
                            <TimeFilters
                              {...hit}
                              session={sessions.get(b.id)}
                            />
                          ) : k === "specials" ? (
                            <SpecialFilters {...hit} />
                          ) : (
                            <FilterHit
                              {...hit}
                              field={k === "issue" ? "status" : k}
                              label={
                                k === "mode"
                                  ? modeName(b.mode)
                                  : k === "weapon"
                                    ? b.weapon || "武器待补"
                                    : k === "lobby"
                                      ? lobbyName(b.lobby)
                                      : undefined
                              }
                              title={cellTitle(k, b, sessions)}
                            >
                              {k === "weapon" ? (
                                <span className="btWeaponCell">
                                  <WeaponSticker name={b.weapon} inline />
                                  <span>{b.weapon || "—"}</span>
                                </span>
                              ) : k === "mode" ? (
                                <span className="btModeCell">
                                  <RuleIcon mode={b.mode} />
                                  <span>{modeName(b.mode)}</span>
                                </span>
                              ) : k === "ko" ? (
                                b.ko == null ? (
                                  "—"
                                ) : b.ko ? (
                                  <span className="btKo isKo">KO</span>
                                ) : (
                                  <span className="btKo">否</span>
                                )
                              ) : k === "session" ? (
                                sessions.get(b.id) || "—"
                              ) : k === "lobby" ? (
                                <span className="btLobbyCell">
                                  <LobbyIcon lobby={b.lobby} size={15} />
                                  <span>{lobbyName(b.lobby)}</span>
                                </span>
                              ) : k === "ink" ? (
                                b.ink != null ? (
                                  `${b.ink}p`
                                ) : (
                                  "—"
                                )
                              ) : k === "duration" ? (
                                duration(b.duration)
                              ) : k === "issue" ? (
                                b.issue || (eligible(b) ? "有效" : "待确认")
                              ) : (
                                (b[k] ?? "—")
                              )}
                            </FilterHit>
                          )}
                        </td>
                      );
                    })}
                    <td className="btFavCol">
                      <Fav a={a} b={b} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!rows.length && (
        <p className="muted">没有匹配的对局。调整筛选或手记一局。</p>
      )}
      <div className="row between battlePages">
        <span className="muted">
          {rows.length ? start + 1 : 0} – {start + page.length} / {rows.length}
        </span>
        <div className="row">
          <button
            className="btn"
            disabled={!start}
            onClick={(e) => goPage(e.currentTarget, start - 50)}
          >
            上一页
          </button>
          <button
            className="btn"
            disabled={start + 50 >= rows.length}
            onClick={(e) => goPage(e.currentTarget, start + 50)}
          >
            下一页
          </button>
        </div>
      </div>
    </section>
  );
}

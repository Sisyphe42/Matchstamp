import { BattleCards } from "./BattleCards";
import { MatchScore } from "./StageGallery";
import { StatSticker, WeaponSticker } from "./Stickers";
import { RuleIcon } from "./RuleIcon";
import {
  CrownIcon,
  LobbyIcon,
  MedalIcon,
  RankTierIcon,
  RoleIcon,
  SpecialIcon,
} from "./GameIcons";
import { PlayerCardModal } from "./PlayerCardModal";
import { pickRandomInks } from "./inkPool";
import { weaponKit } from "./weaponKits";
import { stageImage, stageName } from "./stageArt";
import { applyChanges, changes, type BulkChange } from "./bulk";
import { useEffect, useState, useMemo, useRef, type CSSProperties } from "react";
import {
  Check,
  Copy,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  NotebookPen,
  Trash2,
  Pencil,
  Video,
} from "lucide-react";
import type { Actions, Battle, Player } from "./model";
import { lobbyName, modeName, day, clock, duration } from "./labels";
import { exportRows, eligible } from "./core";
import { Modal, Fav, Result } from "./Home";
import "./richBattle.css";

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

function medalTier(name: string): "gold" | "silver" {
  return /第一名|金/.test(name) ? "gold" : "silver";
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
  const [note, setNote] = useState(b.notes || ""),
    [tags, setTags] = useState(b.tags?.join(" ") || ""),
    [copied, setCopied] = useState(false),
    [activePlayer, setActivePlayer] = useState<{
      player: Player;
      teamInk: string;
      teamLabel: string;
    } | null>(null);
  const copyTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    setCopied(false);
    setActivePlayer(null);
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
  const dirty = note !== (b.notes || "") || tags !== (b.tags?.join(" ") || "");
  const leave = () => !dirty || confirm("要放弃未保存的笔记修改吗？");
  const rich = extractRichMeta(b);
  const showTeams = Boolean(
    b.teams &&
      (b.teams.length > 2 || !b.players?.length) &&
      b.teams.some(
        (t) => t.name || t.role || (t.streak != null && t.streak > 0),
      ),
  );
  const myPlayer = b.players?.flat().find((x) => x.me);
  const myKit = weaponKit(b.weapon, myPlayer?.sub, myPlayer?.special);
  const teamInks = useMemo(() => {
    const count = Math.max(b.players?.length ?? 2, 2);
    const picks = pickRandomInks(count * 4);
    return Array.from({ length: count }, (_, idx) => ({
      bite: picks[idx * 4],
      under: picks[idx * 4 + 1],
      headA: picks[idx * 4 + 2],
      headB: picks[idx * 4 + 3],
    }));
  }, [b.id]);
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
            {lobbyName(b.lobby)} · {b.version || "未知版本"}
          </span>
          <Fav a={a} b={b} />
          <div className="spacer" />
          <div className="metaNav">
            <button title="上一局" onClick={() => leave() && step(-1)}>
              <ChevronLeft />
            </button>
            <button title="下一局" onClick={() => leave() && step(1)}>
              <ChevronRight />
            </button>
          </div>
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
                {rich.medals.map((m) => (
                  <span key={m} className={"richMedal " + medalTier(m)}>
                    <MedalIcon tier={medalTier(m)} size={32} />
                    <span className="richMedalText">{m}</span>
                    <span className="richMedalTab" aria-hidden="true" />
                  </span>
                ))}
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
                b.result === "win"
                  ? i === 0
                    ? "win"
                    : "lose"
                  : b.result === "lose"
                    ? i === 0
                      ? "lose"
                      : "win"
                    : undefined;
              const inkSlot = teamInks[i] || teamInks[0];
              const teamStyle = {
                "--team-ink": teamInk,
                ...(inkSlot?.bite
                  ? {
                      "--ink-bite": inkSlot.bite.cssUrl,
                      "--ink-bite-rot": inkSlot.bite.rot,
                    }
                  : {}),
                ...(inkSlot?.under
                  ? {
                      "--ink-under": inkSlot.under.cssUrl,
                      "--ink-under-rot": inkSlot.under.rot,
                    }
                  : {}),
                ...(inkSlot?.headA
                  ? {
                      "--ink-head-a": inkSlot.headA.cssUrl,
                      "--ink-head-a-rot": inkSlot.headA.rot,
                    }
                  : {}),
                ...(inkSlot?.headB
                  ? {
                      "--ink-head-b": inkSlot.headB.cssUrl,
                      "--ink-head-b-rot": inkSlot.headB.rot,
                    }
                  : {}),
              } as CSSProperties;
              return (
                <section
                  key={i}
                  className="rosterTeamBlock"
                  data-team={i}
                  style={teamStyle}
                >
                  <header className="rosterTeamHead">
                    <span className="rosterTeamHeadInk" aria-hidden="true" />
                    <span className="rosterTeamTitleWrap">
                      <span className="rosterTeamRibbonInkUnder" aria-hidden="true" />
                      <span className="rosterTeamRibbonShadow" aria-hidden="true" />
                      <i className="rosterTeamSlash" aria-hidden="true" />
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
                    </span>
                    {(totalKills != null || totalInk != null) && (
                      <span className="rosterTeamTotals">
                        {totalKills != null && (
                          <span className="rosterTeamSum" title="全队纯击倒小计">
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
                    )}
                  </header>
                  <div className="scroll rosterTableScroll">
                    <table className="roster">
                      <thead>
                        <tr>
                          <th>
                            <span className="sr-only">玩家</span>
                          </th>
                          <th>
                            <span className="sr-only">武器</span>
                          </th>
                          {(
                            [
                              ["纯击倒", 0],
                              ["助攻", 1],
                              ["阵亡", 2],
                              ["特殊", 3],
                              ["涂地", 4],
                            ] as const
                          ).map(([label, idx]) => (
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
                          const subMeta = [
                            x.tag ? `#${x.tag}` : "",
                            x.title || "",
                          ]
                            .filter(Boolean)
                            .join(" · ");
                          const pKit = weaponKit(x.weapon, x.sub, x.special);
                          const displayName = x.me
                            ? x.name || "我"
                            : x.name || "匿名";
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
                              className={
                                "rosterRowClickable " +
                                (x.me ? "mine " : "") +
                                (x.disconnected ? "disconnected" : "")
                              }
                              onClick={openCard}
                            >
                              <td className="rosterPlayerCell">
                                <button
                                  type="button"
                                  className="rosterPlayerBtn"
                                  aria-label={`查看 ${displayName} 的名牌与配装`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openCard();
                                  }}
                                >
                                  <span className="rosterPlayer">
                                    <span className="rosterPlayerName">
                                      {displayName}
                                    </span>
                                    {x.me && x.name && (
                                      <span className="rosterMeTag">我</span>
                                    )}
                                    {x.crown && (
                                      <CrownIcon crown={x.crown} size={20} />
                                    )}
                                    {x.disconnected && (
                                      <span className="rosterDcTag">掉线</span>
                                    )}
                                  </span>
                                  {subMeta && (
                                    <span
                                      className="rosterPlayerSub"
                                      title={subMeta}
                                    >
                                      {subMeta}
                                    </span>
                                  )}
                                </button>
                              </td>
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
                  </div>
                </section>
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
          />
        )}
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
        <h3 className="detailHeading">复盘笔记</h3>
        <textarea
          rows={3}
          placeholder="这局有哪些值得回看的地方？"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="row detailNoteRow">
          <input
            className="grow"
            value={tags}
            placeholder="标签，用空格分隔"
            onChange={(e) => setTags(e.target.value)}
          />
          <button
            className="btn primary"
            disabled={!dirty}
            onClick={() => {
              a.update((p) => {
                const row = p.battles.find((x) => x.id === b.id)!;
                row.notes = note;
                row.tags = tags.split(/[，,\s]+/).filter(Boolean);
              });
              setTags(
                tags
                  .split(/[，,\s]+/)
                  .filter(Boolean)
                  .join(" "),
              );
              a.notify("笔记已更新");
            }}
          >
            保存笔记
          </button>
        </div>
        <details className="detailSource">
          <summary>
            数据来源 · {b.source}　{b.sourceId}
          </summary>
          {Object.entries(b.extra || {}).map(([k, v]) => (
            <p key={k}>
              {k}　{String(v)}
            </p>
          ))}
          {a.profile.history
            .filter((r) => r.after?.id === b.id)
            .map((h) => (
              <p key={h.id}>
                {day(h.time)} {h.label}
              </p>
            ))}
        </details>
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
  lobby: "队列",
  version: "版本",
  session: "场次",
  issue: "状态",
  source: "来源",
  title: "标题",
};
type Key = keyof typeof fields;
const keys = Object.keys(fields) as Key[];
export function Battles({
  a,
  rows,
  sessions,
  compare,
  notes = false,
}: {
  a: Actions;
  rows: Battle[];
  sessions: Map<string, string>;
  compare: (x: string[], y: string[]) => void;
  notes?: boolean;
}) {
  const { profile: p } = a;
  const viewKey = "ink-battle-cards:" + p.id;
  const [cards, showCards] = useState(() => {
    try {
      return localStorage.getItem(viewKey) === "1";
    } catch {
      return false;
    }
  });
  function changeView(next: boolean) {
    showCards(next);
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
  const hidden = (p.prefs.columns as string[]) || [
    "version",
    "lobby",
    "session",
    "source",
    "title",
  ];
  const cols = keys.filter((k) => !hidden.includes(k));
  const sorted = useMemo(
    () =>
      [...rows].sort((a, b) => {
        for (const [k, s] of sort) {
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
  const linked = new Set(
    p.media.flatMap((m) => m.links.map((l) => l.battleId)),
  );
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
          <button aria-pressed={cards} onClick={() => changeView(true)}>
            <LayoutGrid size={16} />
            卡片
          </button>
        </div>
        <div className="spacer" />
        <button
          className="btn"
          disabled={!rows.length}
          onClick={() => exportRows(picked.length ? picked : sorted, "csv")}
        >
          导出 CSV
        </button>
        <button
          className="btn"
          disabled={!rows.length}
          onClick={() => exportRows(picked.length ? picked : sorted, "json")}
        >
          导出 JSON
        </button>
        {!cards && (
          <button
            className="btn"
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
        <details>
          <summary>显示列与排序　·　点击列名排序，按住 Shift 追加</summary>
          <div className="row wrap">
            {keys.map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={cols.includes(k)}
                  disabled={cols.length === 1 && cols.includes(k)}
                  onChange={() =>
                    a.update((d) => {
                      d.prefs.columns = cols.includes(k)
                        ? [...hidden, k]
                        : hidden.filter((h) => h !== k);
                    })
                  }
                />
                {fields[k]}
              </label>
            ))}
          </div>
        </details>
      )}
      {Boolean(undo.length || picked.length || group.length) && (
        <div className={"row wrap notice" + (cards ? " bcBatch" : "")}>
          <b>已选 {picked.length} 局</b>
          {!!picked.length && (
            <>
              <button className="btn" onClick={() => bulk("favorite")}>
                收藏
              </button>
              <button className="btn" onClick={() => bulk("tags")}>
                加标签
              </button>
              <button className="btn" onClick={() => bulk("session")}>
                分配场次
              </button>
              <button
                className="btn"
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
          toggle={toggle}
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
                        {activeSort?.[1] === -1
                          ? " ↓"
                          : activeSort
                            ? " ↑"
                            : ""}
                      </button>
                    </th>
                  );
                })}
                <th className="btFavCol">收藏</th>
              </tr>
            </thead>
            <tbody>
              {page.map((b) => {
                const stageImg = stageImage(b.stage, b.extra?.["地图键"]);
                const stageText =
                  stageName(b.stage, b.extra?.["地图键"]) ||
                  b.title ||
                  "未命名";
                const rankVal = b.rankAfter ?? b.rankBefore;
                const powerVal = b.powerAfter ?? b.powerBefore;
                const hasNote = Boolean(b.notes?.trim());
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
                        onClick={() => a.detail(b.id)}
                      >
                        {hasMedia && <Video size={13} />}查看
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
                          {k === "result" ? (
                            <div className="btResultCell">
                              <Result b={b} />
                              {(rankVal || powerVal != null) && (
                                <span className="btResultSub">
                                  {rankVal && (
                                    <span
                                      className={
                                        "btMiniRank " + rankTierClass(rankVal)
                                      }
                                    >
                                      {rankVal}
                                    </span>
                                  )}
                                  {powerVal != null && (
                                    <span className="btMiniPower">
                                      {Math.round(powerVal)}
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          ) : k === "weapon" ? (
                            <span className="btWeaponCell">
                              <WeaponSticker name={b.weapon} inline />
                              <span>{b.weapon || "—"}</span>
                            </span>
                          ) : k === "mode" ? (
                            <span className="btModeCell">
                              <RuleIcon mode={b.mode} />
                              <span>{modeName(b.mode)}</span>
                            </span>
                          ) : k === "stage" ? (
                            <div className="btStageCell">
                              <button
                                className="deepLink btStageBtn"
                                onClick={() => a.detail(b.id)}
                              >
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
                                <span className="btStageName">{stageText}</span>
                              </button>
                              {(hasNote || hasMedia) && (
                                <span className="btStageFlags">
                                  {hasNote && (
                                    <span title="有复盘笔记">
                                      <NotebookPen
                                        size={12}
                                        aria-hidden="true"
                                      />
                                    </span>
                                  )}
                                  {hasMedia && (
                                    <span title="已关联素材">
                                      <Video size={12} aria-hidden="true" />
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          ) : k === "time" ? (
                            <span className="btTimeCell">
                              {day(b.time)} {clock(b.time)}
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
                          ) : k === "specials" ? (
                            (() => {
                              const rowKit = weaponKit(b.weapon);
                              return (
                                <span className="btSpecialCell">
                                  {rowKit?.special ? (
                                    <SpecialIcon
                                      name={rowKit.special}
                                      size={17}
                                    />
                                  ) : (
                                    <StatSticker index={3} />
                                  )}
                                  <span>{b.specials ?? "—"}</span>
                                </span>
                              );
                            })()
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
      <div className="row between">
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

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  ChevronLeft,
  ChevronRight,
  NotebookPen,
  Search,
  Star,
  Trash2,
  Upload,
  Waves,
} from "lucide-react";
import type {
  Actions,
  CoopBossStat,
  CoopPlayer,
  CoopScales,
  CoopShift,
  CoopWave,
  Player,
} from "./model";
import {
  coopBossCanonicalName,
  coopEventCanonicalName,
  coopFailReasonName,
  coopRuleName,
  coopStageCanonicalName,
  coopSummary,
  coopTideName,
} from "./coopImport";
import { clock, day } from "./labels";
import { Modal } from "./Home";
import { PlayerCardModal } from "./PlayerCardModal";
import { stageImage } from "./stageArt";
import {
  CoopBossIcon,
  CoopRuleIcon,
  CoopStageIcon,
  EggIcon,
  GradeDeltaArrow,
  HazardMaxIcon,
  RescueIcon,
  SalmometerIcon,
  ScaleIcon,
  SpecialIcon,
  TideIcon,
} from "./GameIcons";
import { WeaponSticker } from "./Stickers";
import { pickRandomInks } from "./inkPool";
import "./coop.css";

const PAGE_SIZE = 30;

function formatNum(n?: number): string {
  if (n == null) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function shiftOutcomeLabel(c: CoopShift): string {
  if (c.cleared) return "Clear!!";
  return "Failure";
}

function shiftStatusText(c: CoopShift): string {
  if (c.cleared) return "通关";
  if (c.clearedWaves != null) return `WAVE ${c.clearedWaves + 1} 失败`;
  return "失败";
}

function tideClass(tide?: string): "high" | "low" | "normal" {
  const t = tide?.trim().toLowerCase();
  if (t === "high" || t === "满潮") return "high";
  if (t === "low" || t === "干潮") return "low";
  return "normal";
}

function hasAnyScale(scales?: CoopScales): boolean {
  if (!scales) return false;
  return (scales.gold ?? 0) + (scales.silver ?? 0) + (scales.bronze ?? 0) > 0;
}

function ScalesInline({
  scales,
  showEmpty = false,
}: {
  scales?: CoopScales;
  showEmpty?: boolean;
}) {
  if (!scales && !showEmpty) return null;
  return (
    <span className="coopScales">
      {(
        [
          ["bronze", "铜鳞片"],
          ["silver", "银鳞片"],
          ["gold", "金鳞片"],
        ] as const
      ).map(([kind, label]) => (
        <span key={kind} className="coopScaleItem" title={label}>
          <ScaleIcon kind={kind} size={17} />
          <span className="sr-only">{label} </span>
          <b>x{scales?.[kind] ?? "—"}</b>
        </span>
      ))}
    </span>
  );
}

function gradeText(shift: CoopShift) {
  return [shift.grade, shift.gradePoint].filter((v) => v != null).join(" ");
}

function suppliedWeaponList(shift: CoopShift): string[] {
  if (shift.suppliedWeapons?.length) return shift.suppliedWeapons.slice(0, 4);
  const player = shift.players?.find((p) => p.me) ?? shift.players?.[0];
  return [...new Set(player?.weapons)].slice(0, 4);
}

function WeaponRack({ shift }: { shift: CoopShift }) {
  const weapons = suppliedWeaponList(shift);
  return (
    <span className="coopWeaponRack" aria-hidden="true">
      {[0, 1, 2, 3].map((idx) => {
        const name = weapons[idx];
        return (
          <span key={idx} className={"coopWeaponSlot" + (name ? "" : " empty")}>
            {name && <WeaponSticker name={name} inline />}
          </span>
        );
      })}
    </span>
  );
}

function CoopStageThumb({ stage }: { stage: string }) {
  const src = stageImage(stage);
  if (src) {
    return <img className="coopStagePhoto" src={src} alt="" loading="lazy" />;
  }
  return (
    <span className="coopStageEmblem">
      <CoopStageIcon stage={stage} size={22} />
      <Waves size={18} aria-hidden="true" />
    </span>
  );
}

function toPlayerCardModel(p: CoopPlayer): Player {
  return {
    name: p.name,
    me: p.me,
    weapon: p.weapons?.[0] || "未知武器",
    special: p.special,
    disconnected: p.disconnected,
    tag: p.tag,
    title: p.title,
    nameplate: p.nameplate,
  };
}

function WaveCard({
  shift,
  wave: w,
  extra,
}: {
  shift: CoopShift;
  wave: CoopWave;
  extra: boolean;
}) {
  const king = extra && shift.king;
  const cleared = king ? (shift.kingDefeated ?? w.cleared) : w.cleared;
  const hasQuota = w.quota != null && w.quota > 0 && w.delivered != null;
  const pct = hasQuota ? Math.round((w.delivered! / w.quota!) * 100) : 0;
  const tide = tideClass(w.tide);
  const tideLevel = tide === "high" ? 74 : tide === "low" ? 26 : 48;
  const eventName = w.event ? coopEventCanonicalName(w.event) : undefined;
  const waveTitle = extra ? "EX-WAVE" : `WAVE ${w.num}`;

  return (
    <article
      className={
        "coopWaveCard tide-" +
        tide +
        (extra ? " isExtra" : "") +
        (cleared === false ? " isFail" : "")
      }
    >
      <div className="coopWaveCardHead">
        <span className="coopWaveCardNum">{waveTitle}</span>
        {cleared != null && (
          <span
            className={"coopWaveStamp " + (cleared ? "gj" : "ng")}
            aria-label={cleared ? "通关" : "失败"}
          >
            {cleared ? "GJ!" : "NG"}
          </span>
        )}
      </div>

      <div className="coopWaveQuotaBand">
        {king ? (
          <span className="coopWaveKingName">{king}</span>
        ) : (
          <span className="coopWaveQuotaText">
            <b>{w.delivered ?? "—"}</b>
            <i>/</i>
            <span>{w.quota ?? "—"}</span>
          </span>
        )}
      </div>

      <div
        className="coopWaveBody"
        style={{ "--tide-level": `${tideLevel}%` } as CSSProperties}
      >
        <span className="coopWaveWater" aria-hidden="true" />
        <div className="coopWaveMeta">
          <span className={"coopTideLabel " + tide}>
            <TideIcon tide={tide} night={Boolean(eventName)} size={16} />
            {w.tide ? coopTideName(w.tide) : "—"}
          </span>
          <span className="coopWaveEventText">
            {eventName ? (
              <span className="coopEventTag">{eventName}</span>
            ) : (
              <span className="coopWaveDash">—</span>
            )}
          </span>
        </div>

        <div className="coopWaveFoot">
          {hasQuota ? (
            <span
              className="coopWaveBar"
              role="progressbar"
              aria-label={`${waveTitle} 金鲑鱼卵完成度`}
              aria-valuenow={Math.min(w.delivered!, w.quota!)}
              aria-valuemin={0}
              aria-valuemax={w.quota}
              aria-valuetext={`交付 ${w.delivered}，目标配额 ${w.quota}`}
              title={`${pct}%`}
            >
              <i
                className={w.delivered! >= w.quota! ? "met" : "miss"}
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </span>
          ) : (
            <span className="coopWaveBarSpacer" aria-hidden="true" />
          )}
          <span className="coopWavePop">
            <EggIcon kind="golden" size={14} />
            <b>x{w.appearances ?? "—"}</b>
          </span>
          <span className="coopWavePopLabel">出现数量</span>
        </div>
      </div>

      <div className="coopWaveSpecials" aria-label="特殊武器使用">
        {w.specialUses?.length ? (
          w.specialUses.slice(0, 8).map((sp, i) => (
            <span key={i} className="coopWaveSpSlot" title={sp}>
              <SpecialIcon name={sp} size={18} />
            </span>
          ))
        ) : (
          <span className="coopWaveSpEmpty" aria-hidden="true" />
        )}
      </div>
    </article>
  );
}

function BossRow({ boss }: { boss: CoopBossStat }) {
  const name = coopBossCanonicalName(boss.name);
  const total = boss.appearances ?? 0;
  const team = boss.teamDefeated ?? 0;
  const allCleared = total > 0 && team >= total;
  const width = (n: number) =>
    total > 0 ? `${Math.min(100, (n / total) * 100)}%` : "0%";
  return (
    <div className={"coopBossRow" + (allCleared ? " allCleared" : "")}>
      <span className="coopBossEmblem">
        <CoopBossIcon name={name} size={36} />
      </span>
      <span className="coopBossInfo">
        <b className="coopBossName">{name}</b>
        <span className="coopBossBar" aria-hidden="true">
          <i className="teamFill" style={{ width: width(team) }} />
          <i className="meFill" style={{ width: width(boss.defeated ?? 0) }} />
        </span>
      </span>
      <span className="coopBossCount">
        <strong className={allCleared ? "allCleared" : ""}>
          {boss.teamDefeated ?? "—"}
          <small>({boss.defeated ?? "—"})</small>
        </strong>
        <span className="coopBossPop">
          <i>/</i> 出现数量x{boss.appearances ?? "—"}
        </span>
      </span>
    </div>
  );
}

function CoopFav({ a, shift }: { a: Actions; shift: CoopShift }) {
  const stage = coopStageCanonicalName(shift.stage);
  return (
    <button
      type="button"
      className={"coopFav" + (shift.favorite ? " gold" : "")}
      title={shift.favorite ? "取消收藏" : "收藏"}
      aria-pressed={Boolean(shift.favorite)}
      aria-label={`收藏 ${stage}${shift.time ? " " + day(shift.time) + " " + clock(shift.time) : ""}`}
      onClick={() =>
        a.update((p) => {
          const target = p.coops?.find((x) => x.id === shift.id);
          if (target) target.favorite = !target.favorite;
        })
      }
    >
      <Star
        aria-hidden="true"
        size={17}
        fill={shift.favorite ? "currentColor" : "none"}
      />
    </button>
  );
}

function CoopDetail({
  a,
  shift,
  close,
  step,
  hasPrev,
  hasNext,
  filterStage,
}: {
  a: Actions;
  shift: CoopShift;
  close: () => void;
  step: (n: number) => void;
  hasPrev: boolean;
  hasNext: boolean;
  filterStage: (stage: string) => void;
}) {
  const [note, setNote] = useState(shift.notes || "");
  const [tags, setTags] = useState(shift.tags?.join(" ") || "");
  const [activePlayer, setActivePlayer] = useState<CoopPlayer | null>(null);
  const [ink, accent] = useMemo(() => pickRandomInks(2), [shift.id]);

  useEffect(() => {
    setNote(shift.notes || "");
    setTags(shift.tags?.join(" ") || "");
    setActivePlayer(null);
  }, [shift.id]);

  const dirty =
    note !== (shift.notes || "") || tags !== (shift.tags?.join(" ") || "");
  const leave = () => !dirty || confirm("要放弃未保存的笔记修改吗？");
  const stage = coopStageCanonicalName(shift.stage);
  const title = `${stage} · ${coopRuleName(shift.rule)}`;
  const rawFailure = !shift.cleared ? shift.extra?.["失败原因"] : undefined;
  const failure = rawFailure ? coopFailReasonName(rawFailure) : undefined;
  const delta = shift.gradePointDelta;
  const targetWaves = shift.rule === "eggstra_work" ? 5 : 3;
  const heroBg = stageImage(stage);
  const supplied = suppliedWeaponList(shift);
  const kingList =
    shift.king && /头目联合|triumvirate/i.test(shift.king)
      ? (["横纲", "辰龙", "巨颚"] as const)
      : shift.king
        ? ([shift.king] as const)
        : [];
  const gradePct =
    shift.gradePoint != null
      ? Math.max(8, Math.min(100, (shift.gradePoint / 999) * 100))
      : 0;

  return (
    <Modal
      wide
      title={title}
      close={() => {
        if (leave()) close();
      }}
    >
      <div
        className="coopDetailBody"
        data-cleared={shift.cleared ? "true" : "false"}
        style={
          {
            "--coop-ink": ink?.cssUrl,
            "--coop-ink-rot": ink?.rot,
            "--coop-ink-flip": ink?.flipX,
            "--coop-accent": accent?.cssUrl,
            "--coop-accent-rot": accent?.rot,
            "--coop-accent-flip": accent?.flipX,
          } as CSSProperties
        }
      >
        <span
          className="sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {title} {shift.time ? `${day(shift.time)} ${clock(shift.time)}` : ""}{" "}
          {shiftStatusText(shift)}
        </span>

        <div className="coopTopMeta">
          <span
            className={
              "coopStatus coopHeroStatus " + (shift.cleared ? "clear" : "fail")
            }
          >
            <span className="coopOutcomeArt" aria-hidden="true">
              {shiftOutcomeLabel(shift)}
            </span>
            <span className="coopOutcomeText">{shiftStatusText(shift)}</span>
          </span>
          {failure && <span className="coopFailReason">{failure}</span>}
          <span className={"coopRuleTag " + shift.rule}>
            <CoopRuleIcon rule={shift.rule} size={15} />
            {coopRuleName(shift.rule)}
          </span>
          {shift.time && (
            <b className="coopMetaChip">
              {day(shift.time)} {clock(shift.time)}
            </b>
          )}
          <div className="coopDetailActions">
            <CoopFav a={a} shift={shift} />
            <button
              type="button"
              title="上一个打工"
              aria-label="上一个打工"
              disabled={!hasPrev}
              onClick={() => leave() && step(-1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              title="下一个打工"
              aria-label="下一个打工"
              disabled={!hasNext}
              onClick={() => leave() && step(1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="coopStageHero">
          {heroBg && <img className="coopStageHeroBg" src={heroBg} alt="" />}
          <div className="coopStageHeroTop">
            <span className="coopHeroTime">
              {shift.time ? `${day(shift.time)} ${clock(shift.time)}` : "—"}
            </span>
            <button
              type="button"
              className="coopHeroStageBtn"
              title={`仅查看 ${stage}`}
              onClick={() => {
                if (leave()) {
                  filterStage(stage);
                  close();
                }
              }}
            >
              {stage}
            </button>
          </div>
          <div
            className={
              "coopHeroBanner " + (shift.cleared ? "clear" : "fail")
            }
            aria-hidden="true"
          >
            {shiftOutcomeLabel(shift)}
          </div>
          <div className="coopHeroDock">
            <div className="coopHeroWeapons" aria-label="发放武器">
              {[0, 1, 2, 3].map((idx) => {
                const name = supplied[idx];
                return (
                  <span
                    key={idx}
                    className={"coopHeroWeaponSlot" + (name ? "" : " empty")}
                    title={name || "空槽"}
                  >
                    {name && <WeaponSticker name={name} inline />}
                  </span>
                );
              })}
            </div>
            <span
              className={
                "coopHeroHazard" +
                ((shift.hazardLevel ?? 0) >= 200 ? " high" : "")
              }
            >
              <span className="coopHazardLabel">危险度</span>
              <strong>
                {shift.hazardLevel != null
                  ? `${formatNum(shift.hazardLevel)}%`
                  : "—"}
              </strong>
              {(shift.hazardLevel ?? 0) >= 200 && <HazardMaxIcon size={17} />}
            </span>
          </div>
        </div>

        <div className="coopSummaryPair">
          <div className="coopSumCard coopSumGradeCard">
            <div className="coopSumGradeHead">
              <strong className="coopGradeText">
                {gradeText(shift) || "评价"}
              </strong>
              {delta != null && (
                <span className="coopGradeMove">
                  <GradeDeltaArrow delta={delta} size={15} />
                  <span
                    className={
                      "coopDelta" +
                      (delta > 0 ? " pos" : delta < 0 ? " neg" : "")
                    }
                  >
                    {delta > 0 ? "+" : ""}
                    {delta}
                  </span>
                </span>
              )}
            </div>
            <span className="coopGradeGauge" aria-hidden="true">
              <i style={{ width: `${gradePct}%` }} />
            </span>
            <div className="coopSumEggRow">
              <span className="coopEggStat">
                <EggIcon kind="golden" size={18} />
                <span className="sr-only">金鲑鱼卵 </span>
                <b>x{shift.goldenEggs ?? "—"}</b>
              </span>
              <span className="coopEggStat">
                <EggIcon kind="power" size={18} />
                <span className="sr-only">鲑鱼卵 </span>
                <b>x{shift.powerEggs ?? "—"}</b>
              </span>
            </div>
            <ScalesInline scales={shift.scales} showEmpty />
          </div>

          <div className="coopSumCard coopSumPointCard">
            <div className="coopPointTop">
              <span>获得点数</span>
              <strong>
                {shift.jobPoint != null ? `${shift.jobPoint}p` : "—"}
              </strong>
            </div>
            <div className="coopPointFormula">
              <div>
                <b>{shift.jobScore ?? "—"}</b>
                <small>打工分数</small>
              </div>
              <span className="coopOp" aria-hidden="true">
                ×
              </span>
              <div>
                <b>{shift.jobRate != null ? shift.jobRate.toFixed(2) : "—"}</b>
                <small>评价倍率</small>
              </div>
              <span className="coopOp" aria-hidden="true">
                +
              </span>
              <div>
                <b>{shift.jobBonus ?? "—"}</b>
                <small>通关奖励</small>
              </div>
            </div>
          </div>
        </div>

        {shift.waves && shift.waves.length > 0 && (
          <section aria-label="WAVE 明细" className="coopDetailSection">
            <h3 className="coopSectionTitle">WAVE 明细</h3>
            <div
              className="coopWaveGrid"
              style={
                {
                  "--wave-cols": Math.min(shift.waves.length, 5),
                } as CSSProperties
              }
            >
              {shift.waves.map((w, i) => {
                const isExtra =
                  w.num > targetWaves ||
                  (w.quota == null && shift.king != null && i >= targetWaves);
                return (
                  <WaveCard key={i} shift={shift} wave={w} extra={isExtra} />
                );
              })}
            </div>
          </section>
        )}

        {shift.players && shift.players.length > 0 && (
          <section aria-label="成员表现" className="coopDetailSection">
            <h3 className="coopSectionTitle">成员表现</h3>
            <div className="coopCrewList" role="list">
              {shift.players.map((p, i) => {
                const displayName = p.name || (p.me ? "我" : "匿名");
                const openPlayer = () => setActivePlayer(p);
                return (
                  <div
                    key={i}
                    role="listitem"
                    className={
                      "coopCrewRow" +
                      (p.me ? " mine" : "") +
                      (p.disconnected ? " disconnected" : "")
                    }
                    onClick={openPlayer}
                  >
                    <button
                      type="button"
                      className="coopCrewIdentity"
                      aria-label={`查看 ${displayName} 的名牌与工作服`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openPlayer();
                      }}
                    >
                      <span className="coopCrewNameLine">
                        {p.me && <span className="coopMeTag">我</span>}
                        <b className="coopCrewName">{displayName}</b>
                        {p.disconnected && (
                          <span className="coopDcTag">掉线</span>
                        )}
                      </span>
                      <span className="coopCrewSub">
                        巨大鲑鱼 x{p.bosses ?? "—"}
                      </span>
                    </button>

                    <div className="coopCrewLoadout" aria-label="发放武器">
                      <div className="coopCrewWeapons">
                        {(p.weapons || []).slice(0, 5).map((w, wi) => (
                          <span
                            key={wi}
                            className="coopCrewWeaponOrb"
                            title={w}
                          >
                            <WeaponSticker name={w} inline />
                          </span>
                        ))}
                      </div>
                      {p.special && (
                        <span
                          className="coopCrewSpecialBox"
                          title={`特殊武器 · ${p.special}`}
                        >
                          <SpecialIcon name={p.special} size={20} />
                        </span>
                      )}
                    </div>

                    <div className="coopCrewTelemetry">
                      <span className="coopTelCell">
                        <EggIcon kind="golden" size={16} />
                        <span className="sr-only">金鲑鱼卵 </span>
                        <b>x{p.golden ?? "—"}</b>
                        {!!p.assist && (
                          <span className="coopAssistTag">
                            <span className="sr-only">助攻 </span>
                            &lt;{p.assist}&gt;
                          </span>
                        )}
                      </span>
                      <span className="coopTelCell">
                        <RescueIcon kind="rescue" size={16} />
                        <span className="sr-only">救援 </span>
                        <b>x{p.rescues ?? "—"}</b>
                      </span>
                      <span className="coopTelCell">
                        <EggIcon kind="power" size={16} />
                        <span className="sr-only">鲑鱼卵 </span>
                        <b>x{p.power ?? "—"}</b>
                      </span>
                      <span className="coopTelCell">
                        <RescueIcon kind="rescued" size={16} />
                        <span className="sr-only">被救助 </span>
                        <b>x{p.rescued ?? "—"}</b>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {shift.bosses && shift.bosses.length > 0 && (
          <section aria-label="已击倒的巨大鲑鱼" className="coopDetailSection">
            <h3 className="coopSectionTitle">已击倒的巨大鲑鱼</h3>
            <div className="coopBossBoard">
              <div className="coopBossGrid">
                {shift.bosses.map((boss, i) => (
                  <BossRow key={boss.name + "-" + i} boss={boss} />
                ))}
              </div>
              <p className="coopBossNote">※括号内的数字为自己击倒的数量</p>
            </div>
          </section>
        )}

        {kingList.length > 0 && (
          <section aria-label="已出现的头目鲑鱼" className="coopDetailSection">
            <h3 className="coopSectionTitle">已出现的头目鲑鱼</h3>
            <div className="coopExKingPanel">
              {kingList.map((kName, ki) => (
                <div key={kName + "-" + ki} className="coopExKingCard">
                  <span className="coopExKingPortrait">
                    <CoopBossIcon name={kName} size={78} />
                  </span>
                  <b className="coopExKingTitle">{kName}</b>
                  {shift.kingDefeated != null && (
                    <span
                      className={
                        "coopKingResult " +
                        (shift.kingDefeated ? "clear" : "fail")
                      }
                    >
                      {shift.kingDefeated ? "成功击倒！" : "未能击倒……"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <h3 className="coopSectionTitle">复盘笔记</h3>
        <textarea
          aria-label="复盘笔记内容"
          rows={3}
          placeholder="记录这场打工的要点或特殊状况"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="row coopNoteRow">
          <input
            className="grow"
            aria-label="打工标签"
            value={tags}
            placeholder="标签，用空格分隔"
            onChange={(e) => setTags(e.target.value)}
          />
          <button
            className="btn primary"
            disabled={!dirty}
            onClick={() => {
              const cleaned = tags.split(/[，,\s]+/).filter(Boolean);
              a.update((p) => {
                const row = p.coops?.find((x) => x.id === shift.id);
                if (!row) return;
                row.notes = note;
                row.tags = cleaned;
              });
              setTags(cleaned.join(" "));
              a.notify("打工笔记已更新");
            }}
          >
            保存笔记
          </button>
        </div>

        <details className="detailSource">
          <summary>
            数据来源 · {shift.source}
            {shift.sourceId ? `　${shift.sourceId}` : ""}
          </summary>
          {Object.entries(shift.extra || {}).map(([k, v]) => (
            <p key={k}>
              {k}　{String(v)}
            </p>
          ))}
        </details>

        <div className="row between wrap coopFooter">
          <button
            className="btn danger"
            onClick={() => {
              if (!confirm("确认移除这条打工记录吗？")) return;
              a.update((p) => {
                if (p.coops) p.coops = p.coops.filter((x) => x.id !== shift.id);
              });
              a.notify("已移除打工记录");
              close();
            }}
          >
            <Trash2 size={15} />
            移除打工记录
          </button>
        </div>
      </div>

      {activePlayer && (
        <PlayerCardModal
          player={toPlayerCardModel(activePlayer)}
          teamInk="#ff6b1a"
          teamLabel="熊先生商会"
          coopSuit={{
            name: activePlayer.uniform || "打工连身工作服 橘色",
            weapons: activePlayer.weapons,
            special: activePlayer.special,
          }}
          close={() => setActivePlayer(null)}
        />
      )}
    </Modal>
  );
}

export function CoopView({
  a,
  openImport,
  initialShiftId,
  onClearInitial,
}: {
  a: Actions;
  openImport: () => void;
  initialShiftId?: string;
  onClearInitial?: () => void;
}) {
  const coops = a.profile.coops ?? [];
  const [rule, setRule] = useState<"all" | CoopShift["rule"]>("all");
  const [stage, setStage] = useState("");
  const [outcome, setOutcome] = useState<"all" | "cleared" | "failed" | "king">(
    "all",
  );
  const [favOnly, setFavOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [activeId, setActiveId] = useState<string>();

  useEffect(() => {
    if (!initialShiftId) return;
    if (coops.some((c) => c.id === initialShiftId)) {
      setActiveId(initialShiftId);
      onClearInitial?.();
    }
  }, [initialShiftId, coops, onClearInitial]);

  const sortedAll = useMemo(
    () =>
      [...coops].sort(
        (x, y) => (y.time || 0) - (x.time || 0) || x.id.localeCompare(y.id),
      ),
    [coops],
  );

  const stages = useMemo(
    () =>
      Array.from(
        new Set(
          sortedAll
            .map((c) => coopStageCanonicalName(c.stage))
            .filter(Boolean),
        ),
      ).sort((x, y) => x.localeCompare(y, "zh")),
    [sortedAll],
  );

  const filteredWithoutStage = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedAll.filter((c) => {
      if (rule !== "all" && c.rule !== rule) return false;
      if (outcome === "cleared" && !c.cleared) return false;
      if (outcome === "failed" && c.cleared) return false;
      if (outcome === "king" && !(c.king || c.kingDefeated !== undefined))
        return false;
      if (favOnly && !c.favorite) return false;
      if (q) {
        const parts: string[] = [
          c.stage,
          coopStageCanonicalName(c.stage),
          coopRuleName(c.rule),
          c.rule === "regular" ? "常规打工" : "",
          c.king || "",
          c.grade || "",
          c.notes || "",
          ...(c.tags ?? []),
          ...(c.players ?? []).flatMap((p) => [p.name, ...(p.weapons ?? [])]),
          ...(c.bosses ?? []).map((b) => coopBossCanonicalName(b.name)),
          ...(c.waves ?? []).map((w) =>
            w.event ? coopEventCanonicalName(w.event) : "",
          ),
        ];
        if (!parts.some((s) => s.toLowerCase().includes(q))) return false;
      }
      return true;
    });
  }, [sortedAll, rule, outcome, favOnly, query]);

  const filtered = useMemo(
    () =>
      stage
        ? filteredWithoutStage.filter(
            (c) => coopStageCanonicalName(c.stage) === stage,
          )
        : filteredWithoutStage,
    [filteredWithoutStage, stage],
  );

  const summary = useMemo(() => coopSummary(filtered), [filtered]);
  const stageStats = useMemo(() => {
    const map = new Map<
      string,
      { total: number; cleared: number; goldenSum: number; goldenCount: number }
    >();
    for (const c of filteredWithoutStage) {
      const name = coopStageCanonicalName(c.stage);
      const st = map.get(name) ?? {
        total: 0,
        cleared: 0,
        goldenSum: 0,
        goldenCount: 0,
      };
      st.total++;
      if (c.cleared) st.cleared++;
      if (c.goldenEggs !== undefined) {
        st.goldenSum += c.goldenEggs;
        st.goldenCount++;
      }
      map.set(name, st);
    }
    return Array.from(map.entries())
      .map(([name, s]) => ({
        stage: name,
        total: s.total,
        cleared: s.cleared,
        avgGolden: s.goldenCount ? s.goldenSum / s.goldenCount : 0,
      }))
      .sort((x, y) => y.total - x.total || x.stage.localeCompare(y.stage));
  }, [filteredWithoutStage]);
  const start = Math.max(
    0,
    Math.min(
      offset,
      Math.floor(Math.max(0, filtered.length - 1) / PAGE_SIZE) * PAGE_SIZE,
    ),
  );
  const page = filtered.slice(start, start + PAGE_SIZE);
  const activeShift = activeId
    ? coops.find((c) => c.id === activeId)
    : undefined;
  const navList =
    activeShift && filtered.some((c) => c.id === activeShift.id)
      ? filtered
      : sortedAll;
  const activeIndex = activeShift
    ? navList.findIndex((c) => c.id === activeShift.id)
    : -1;
  const hasFilter =
    rule !== "all" ||
    Boolean(stage) ||
    outcome !== "all" ||
    favOnly ||
    Boolean(query.trim());

  const latestGrade = sortedAll.find((c) => c.grade);
  const resetFilters = () => {
    setRule("all");
    setStage("");
    setOutcome("all");
    setFavOnly(false);
    setQuery("");
    setOffset(0);
  };

  if (coops.length === 0) {
    return (
      <section className="panel empty">
        <Waves size={34} />
        <h2>还没有打工记录</h2>
        <button className="btn primary" onClick={openImport}>
          <Upload size={15} />
          导入打工记录
        </button>
      </section>
    );
  }

  return (
    <div className="coopView">
      <section className="panel coopBoard">
        <div className="coopBoardHead">
          <span className="coopBrandTag" aria-hidden="true">
            GRIZZCO
          </span>
          <h2>打工历史 · {filtered.length}</h2>
          {latestGrade && (
            <span className="coopGradeBadge">
              <span className="sr-only">最新评价 </span>
              {gradeText(latestGrade)}
            </span>
          )}
          <button className="btn" onClick={openImport}>
            <Upload size={15} />
            导入打工记录
          </button>
        </div>

        <div className="coopSummary">
          <div className="coopStatCard isPointCard">
            <span className="coopStatLabel">
              <CoopRuleIcon rule="regular" size={16} />
              打工次数
            </span>
            <strong>{summary.total}</strong>
            <small>{summary.cleared} 场通关</small>
          </div>
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <TideIcon tide="normal" size={16} />
              通关率
            </span>
            <strong>
              {summary.total ? `${(summary.clearRate * 100).toFixed(1)}%` : "—"}
            </strong>
            <small>
              {summary.cleared} / {summary.total}
            </small>
          </div>
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <EggIcon kind="golden" size={16} />
              平均金鲑鱼卵
            </span>
            <strong>
              {summary.total ? summary.avgGolden.toFixed(1) : "—"}
            </strong>
            <small>最高 {summary.maxGolden}</small>
          </div>
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <HazardMaxIcon size={16} />
              平均危险度
            </span>
            <strong>
              {summary.avgHazard > 0 ? `${summary.avgHazard.toFixed(1)}%` : "—"}
            </strong>
            <small>常规上限 333%</small>
          </div>
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <SalmometerIcon
                king={filtered.find((c) => c.king)?.king}
                size={16}
              />
              击退头目鲑鱼
            </span>
            <strong>{summary.kingDefeated}</strong>
            <small>出现 {summary.kingSeen} 次</small>
          </div>
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <ScaleIcon kind="gold" size={16} />
              鳞片
            </span>
            <strong>
              <ScalesInline scales={summary.scales} />
            </strong>
            <small>
              共{" "}
              {summary.scales.gold +
                summary.scales.silver +
                summary.scales.bronze}{" "}
              枚
            </small>
          </div>
        </div>

        {stageStats.length > 0 && (
          <div className="coopStages" role="group" aria-label="场地表现">
            {stageStats.map((s) => {
              const rate = s.total
                ? Math.round((s.cleared / s.total) * 100)
                : 0;
              const selected = stage === s.stage;
              const photo = stageImage(s.stage);
              return (
                <button
                  key={s.stage}
                  type="button"
                  className={"coopStageCard" + (selected ? " active" : "")}
                  aria-pressed={selected}
                  onClick={() => {
                    setStage((prev) => (prev === s.stage ? "" : s.stage));
                    setOffset(0);
                  }}
                >
                  {photo && (
                    <span className="coopStageBanner" aria-hidden="true">
                      <img src={photo} alt="" loading="lazy" />
                      <span className="coopStageCount">{s.total}场打工</span>
                    </span>
                  )}
                  <span className="coopStageBody">
                    <span className="coopStageTitle" title={s.stage}>
                      <CoopStageIcon stage={s.stage} size={18} />
                      <b>{s.stage}</b>
                    </span>
                    <span className="coopStageMeta">
                      <span>{rate}% 通关</span>
                      <span className="coopStageEgg">
                        <EggIcon kind="golden" size={13} />
                        {s.avgGolden.toFixed(1)}
                      </span>
                    </span>
                    <span className="coopStageBar" aria-hidden="true">
                      <i style={{ width: `${rate}%` }} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="coopFilters">
          <div className="coopSeg" role="group" aria-label="规则筛选">
            {(
              [
                ["all", "全部"],
                ["regular", "平时的打工"],
                ["big_run", "大型跑"],
                ["eggstra_work", "团队打工竞赛"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={rule === k}
                onClick={() => {
                  setRule(k);
                  setOffset(0);
                }}
              >
                {k !== "all" && <CoopRuleIcon rule={k} size={14} />}
                {label}
              </button>
            ))}
          </div>

          <div className="coopSeg" role="group" aria-label="结果筛选">
            {(
              [
                ["all", "全部"],
                ["cleared", "通关"],
                ["failed", "失败"],
                ["king", "头目鲑鱼"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={outcome === k}
                onClick={() => {
                  setOutcome(k);
                  setOffset(0);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={"coopFavFilter" + (favOnly ? " active" : "")}
            aria-pressed={favOnly}
            onClick={() => {
              setFavOnly((v) => !v);
              setOffset(0);
            }}
          >
            <Star
              size={14}
              fill={favOnly ? "currentColor" : "none"}
              aria-hidden="true"
            />
            仅收藏
          </button>

          <select
            aria-label="场地筛选"
            value={stage}
            onChange={(e) => {
              setStage(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">全部场地</option>
            {stages.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <label className="coopSearch">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              aria-label="搜索打工记录"
              placeholder="搜索场地、头目鲑鱼、武器、玩家、笔记…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOffset(0);
              }}
            />
          </label>

          <span className="coopFilterStatus">
            <span className="coopFilterCount" role="status" aria-live="polite">
              显示 {filtered.length} / {coops.length} 场打工
            </span>
            {hasFilter && page.length > 0 && (
              <button type="button" className="textBtn" onClick={resetFilters}>
                重置筛选
              </button>
            )}
          </span>
        </div>

        {page.length > 0 ? (
          <div className="coopList">
            {page.map((c) => {
              const stageName = coopStageCanonicalName(c.stage);
              const hasNote = Boolean(c.notes?.trim() || c.tags?.length);
              return (
                <div key={c.id} className="coopRow">
                  <button
                    type="button"
                    className="coopRowOpen"
                    onClick={() => setActiveId(c.id)}
                  >
                    <span
                      className={
                        "coopStatus coopRowStatus " +
                        (c.cleared ? "clear" : "fail")
                      }
                    >
                      <span className="coopOutcomeArt" aria-hidden="true">
                        {shiftOutcomeLabel(c)}
                      </span>
                      <span className="coopOutcomeText">
                        {shiftStatusText(c)}
                      </span>
                    </span>

                    <span className="coopRowStageCol">
                      <CoopStageThumb stage={stageName} />
                      <span className="coopRowStageInfo">
                        <span className="coopStageName" title={stageName}>
                          {stageName}
                        </span>
                        <span className="coopRowSubTags">
                          <span className={"coopRuleTag " + c.rule}>
                            <CoopRuleIcon rule={c.rule} size={13} />
                            {coopRuleName(c.rule)}
                          </span>
                          {(c.king || c.kingDefeated != null) && (
                            <span
                              className={
                                "coopKing" + (c.kingDefeated ? " defeated" : "")
                              }
                            >
                              <CoopBossIcon name={c.king} size={16} />
                              {c.king || "头目鲑鱼"}
                            </span>
                          )}
                          {hasNote && (
                            <span
                              className="coopNoteFlag"
                              title={c.notes?.trim() || c.tags?.join(" · ")}
                              role="img"
                              aria-label="含笔记或标签"
                            >
                              <NotebookPen size={13} aria-hidden="true" />
                            </span>
                          )}
                        </span>
                      </span>
                    </span>

                    <span className="coopRowGrade">
                      <span className="coopGradeVal">
                        {c.grade ? gradeText(c) : "—"}
                      </span>
                      <GradeDeltaArrow delta={c.gradePointDelta} size={14} />
                    </span>

                    <WeaponRack shift={c} />

                    <span
                      className={
                        "coopRowHazard" +
                        ((c.hazardLevel ?? 0) >= 200 ? " high" : "")
                      }
                    >
                      <span className="coopHazardLabel">危险度</span>
                      <b>
                        {c.hazardLevel != null
                          ? `${formatNum(c.hazardLevel)}%`
                          : "—"}
                      </b>
                    </span>

                    <span className="coopRowEggPod">
                      <span className="coopEggPodLine" title="金鲑鱼卵">
                        <EggIcon kind="golden" size={16} />
                        <span className="sr-only">金鲑鱼卵 </span>
                        <b>x{c.goldenEggs ?? "—"}</b>
                      </span>
                      <span className="coopEggPodLine" title="鲑鱼卵">
                        <EggIcon kind="power" size={16} />
                        <span className="sr-only">鲑鱼卵 </span>
                        <b>x{c.powerEggs ?? "—"}</b>
                      </span>
                    </span>

                    <span className="coopRowMetaEnd">
                      {c.time && (
                        <span className="coopTime">
                          {day(c.time)} {clock(c.time)}
                        </span>
                      )}
                      {hasAnyScale(c.scales) && (
                        <ScalesInline scales={c.scales} />
                      )}
                    </span>
                  </button>
                  <CoopFav a={a} shift={c} />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="row wrap">
            <p className="muted" role="status">
              没有匹配的打工记录。
            </p>
            <button className="btn" type="button" onClick={resetFilters}>
              重置筛选
            </button>
          </div>
        )}

        <nav className="row between wrap" aria-label="打工记录分页">
          <span className="muted">
            {filtered.length ? start + 1 : 0} – {start + page.length} /{" "}
            {filtered.length}
          </span>
          <div className="row">
            <button
              className="btn"
              disabled={!start}
              onClick={() => setOffset(Math.max(0, start - PAGE_SIZE))}
            >
              上一页
            </button>
            <button
              className="btn"
              disabled={start + PAGE_SIZE >= filtered.length}
              onClick={() => setOffset(start + PAGE_SIZE)}
            >
              下一页
            </button>
          </div>
        </nav>
      </section>

      {activeShift && (
        <CoopDetail
          a={a}
          shift={activeShift}
          close={() => setActiveId(undefined)}
          hasPrev={activeIndex > 0}
          hasNext={activeIndex >= 0 && activeIndex < navList.length - 1}
          filterStage={(s) => {
            setStage(s);
            setOffset(0);
          }}
          step={(n) => {
            const target = navList[activeIndex + n];
            if (target) setActiveId(target.id);
            else a.notify("已到范围边界");
          }}
        />
      )}
    </div>
  );
}

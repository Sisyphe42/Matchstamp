import { term, searchAliases } from "../i18n/game";
import { getLanguage, msg } from "../i18n";
import { moduleServices } from "../../../sdk/v3";
import { salmonLogo } from "../assets/previewImages";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Gauge,
  NotebookPen,
  Search,
  Star,
  Trash2,
  Upload,
  Waves,
} from "lucide-react";
import { type Actions, type CoopShift, clock, day } from "../../../sdk/compat";
import {
  coopBossCanonicalName,
  coopEventCanonicalName,
  coopFailReasonName,
  coopRuleName,
  coopStageCanonicalName,
  coopSummary,
  coopWaveWeapons,
} from "../import/coopImport";
import { Modal } from "./Home";
import { DetailNav, DetailSource, useDetailNotes } from "./DetailParts";
import { BossCard, CoopCrew, WaveResults } from "./CoopResults";
import { ScalesInline, ScaleSummary } from "./CoopRewards";
import { CoopHazard } from "./CoopHazard";
import { CoopRecordingRow } from "./CoopRecordingRow";
import { StagePhoto } from "./StageGallery";
import { stageImage } from "./stageArt";
import {
  CoopBossIcon,
  CoopRuleIcon,
  CoopStageIcon,
  EggIcon,
  GradeDeltaArrow,
  SalmometerIcon,
  TideIcon,
} from "./GameIcons";
import { RandomWeaponMark, WeaponSticker } from "./Stickers";
import { coopMode, coopModes, type CoopMode } from "../model/coopRotation";
import "./coop.css";

const baseModes = ["all", "regular", "big_run", "eggstra_work"] as const;
const publicModes = [...baseModes, "random1", "random4", "grizzco"] as const;

function ModeIcon({ mode, size }: { mode: CoopMode; size: number }) {
  if (mode === "random1" || mode === "random4" || mode === "grizzco")
    return <RandomWeaponMark size={size} gold={mode === "grizzco"} />;
  return <CoopRuleIcon rule={mode} size={size} />;
}

export function shiftSearchText(c: CoopShift) {
  const mode = coopMode(c);
  return [
    c.private ? "私人打工" : "",
    ...searchAliases(
      coopStageCanonicalName(c.stage, c.stageKey),
      coopRuleName(mode),
      c.king,
      c.grade,
      ...(c.suppliedWeapons ?? []),
      ...(c.players ?? []).flatMap((p) => p.weapons ?? []),
      ...(c.bosses ?? []).map((b) => coopBossCanonicalName(b.name)),
    ),
    c.gradeBefore,
    c.stage,
    day(c.time),
    c.version,
    c.source,
    c.sourceAgent,
    c.sourceId,
    c.sourcePeriod,
    c.sourceNote,
    c.stageKey,
    c.kingKey,
    c.predictedKing && "排班预计头目 " + c.predictedKing,
    c.scenarioCode,
    c.extra?.["上传编号"],
    c.extra?.["导出工具"],
    c.jobPoint,
    c.jobScore,
    c.kingMeter,
    coopStageCanonicalName(c.stage, c.stageKey),
    coopRuleName(mode),
    mode === "random1"
      ? "单绿 绿问号"
      : mode === "random4"
        ? "四绿 绿问号"
        : mode === "grizzco"
          ? "金工 金问号"
          : "",
    c.rule === "regular" ? "常规打工" : "",
    c.king || "",
    c.grade || "",
    c.notes || "",
    ...(c.tags ?? []),
    ...(c.suppliedWeapons ?? []),
    ...(c.waves ?? []).flatMap((w) => w.specialUses ?? []),
    ...(c.players ?? []).flatMap((p) => [
      p.name,
      p.special,
      p.uniform,
      p.title,
      p.tag,
      ...(p.weapons ?? []),
      ...(p.weaponKeys ?? []),
    ]),
    ...(c.bosses ?? []).flatMap((b) => [
      b.bossKey,
      coopBossCanonicalName(b.name),
    ]),
    ...(c.waves ?? []).map((w) =>
      w.event ? coopEventCanonicalName(w.event) : "",
    ),
  ]
    .join(" ")
    .toLowerCase();
}

const PAGE_SIZE = 30;

function shiftOutcomeLabel(c: CoopShift): string {
  if (c.cleared) return "Clear!!";
  return c.cleared == null ? "—" : "Failure";
}

function failedWave(c: CoopShift) {
  if (c.cleared !== false) return;
  const limit = c.rule === "eggstra_work" ? 5 : 3;
  const wave =
    c.clearedWaves != null
      ? c.clearedWaves + 1
      : c.waves?.find((w) => w.cleared === false)?.num;
  if (wave != null && wave >= 1 && wave <= limit) return wave;
}

function shiftStatusText(c: CoopShift): string {
  if (c.cleared == null) return msg("结果未知");
  if (c.cleared) return msg("通关");
  const wave = failedWave(c);
  return wave ? msg("WAVE {0} 失败", wave) : msg("失败");
}

function GradeBadge({ shift }: { shift: CoopShift }) {
  const full = 99;
  const points = shift.gradePoint;
  const level =
    points == null ? undefined : Math.min(full, Math.max(0, points));
  const label = gradeText(shift);
  const date = shift.time
    ? " · " + day(shift.time) + " " + clock(shift.time)
    : "";
  return (
    <span
      className="coopGradeBadge"
      title={msg("最近记录的评价 · {0}{1}", label, date)}
    >
      <span className="coopGradeName">
        <span className="sr-only">{msg("最新评价")} </span>
        {term(shift.grade)} {points != null && <b>{points}</b>}
      </span>
      {level != null && (
        <span
          className="coopGradeTrack"
          role="progressbar"
          aria-label={msg("打工评价")}
          aria-valuenow={level}
          aria-valuemin={0}
          aria-valuemax={full}
          aria-valuetext={label}
        >
          <span
            className="coopGradeLiquid"
            style={{ width: (level / full) * 100 + "%" }}
          >
            <svg
              viewBox="0 0 160 6"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M0 3 Q10 0 20 2 T40 3 T60 3 Q70 6 80 3 Q90 0 100 2 T120 3 T140 3 Q150 6 160 3 V6 H0 Z" />
            </svg>
          </span>
        </span>
      )}
    </span>
  );
}

function gradeText(shift: CoopShift) {
  return [term(shift.grade), shift.gradePoint]
    .filter((v) => v != null)
    .join(" ");
}

function WeaponRack({ shift }: { shift: CoopShift }) {
  return (
    <span className="coopWeaponRack" aria-hidden="true">
      {coopWaveWeapons(shift).map((name, idx) => (
        <span key={idx} className="coopWeaponSlot">
          {name && <WeaponSticker name={name} inline />}
        </span>
      ))}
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

function CoopFav({ a, shift }: { a: Actions; shift: CoopShift }) {
  const stage = coopStageCanonicalName(shift.stage, shift.stageKey);
  return (
    <button
      type="button"
      className={"coopFav" + (shift.favorite ? " gold" : "")}
      title={shift.favorite ? msg("取消收藏") : msg("收藏")}
      aria-pressed={Boolean(shift.favorite)}
      aria-label={msg(
        "收藏 {0}{1}",
        term(stage),
        shift.time ? " " + day(shift.time) + " " + clock(shift.time) : "",
      )}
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

function CoopScore({
  shift,
  stage,
  select,
}: {
  shift: CoopShift;
  stage: string;
  select: () => void;
}) {
  const supplied =
    coopMode(shift) === "grizzco"
      ? Array<string>(4).fill("随机武器（稀有）")
      : shift.suppliedWeapons;
  const before = [term(shift.gradeBefore), shift.gradePointBefore]
    .filter((v) => v != null)
    .join(" ");
  const grade = [
    before && !gradeText(shift) ? msg("打工前 {0}", before) : before,
    gradeText(shift),
  ]
    .filter(Boolean)
    .join(" → ");
  const delta = shift.gradePointDelta;
  const details = [
    [
      msg("排班预计头目"),
      shift.king || shift.kingDefeated != null
        ? undefined
        : term(shift.predictedKing),
    ],
    [msg("剧本码"), shift.scenarioCode],
    [
      msg("头目槽"),
      shift.kingMeter != null ? `${shift.kingMeter}/5` : undefined,
    ],
  ].filter(([, value]) => value != null);
  const payout = [
    [msg("打工分数"), shift.jobScore, ""],
    [msg("评价倍率"), shift.jobRate?.toFixed(2), "×"],
    [msg("通关奖励"), shift.jobBonus, "+"],
    [
      msg("获得点数"),
      shift.jobPoint != null ? `${shift.jobPoint}p` : undefined,
      "=",
    ],
  ] as const;
  const complete = payout.every(([, value]) => value != null);
  const recorded = payout.filter(([, value]) => value != null);
  return (
    <>
      <div className="matchScore coopScore">
        <StagePhoto b={{ stage }} className="scoreScene" />
        <div className="scoreCaption">
          <CoopStageIcon stage={stage} size={46} />
          <div className="scoreLinks">
            <button
              type="button"
              disabled={!stage}
              title={msg("仅查看 {0}", term(stage))}
              onClick={select}
            >
              <b>{term(stage)}</b>
              <ArrowUpRight size={14} />
            </button>
            {(!!supplied?.length || shift.hazardLevel != null) && (
              <div className="coopLoadout">
                {!!supplied?.length && (
                  <span className="coopSupplied">
                    <span className="sr-only">{msg("提供的武器")}</span>
                    {supplied.map((name, i) => (
                      <span key={i} title={term(name)}>
                        <WeaponSticker name={name} inline />
                        <span className="sr-only">{term(name)}</span>
                      </span>
                    ))}
                  </span>
                )}
                {shift.hazardLevel != null && (
                  <CoopHazard level={shift.hazardLevel} />
                )}
              </div>
            )}
          </div>
        </div>
        {(shift.goldenEggs != null || shift.powerEggs != null) && (
          <dl className="coopTeamEggs">
            {shift.goldenEggs != null && (
              <div>
                <dt>
                  <EggIcon kind="golden" size={19} />
                  {msg("金鲑鱼卵")}
                </dt>
                <dd>{shift.goldenEggs}</dd>
              </div>
            )}
            {shift.powerEggs != null && (
              <div>
                <dt>
                  <EggIcon kind="power" size={19} />
                  {msg("鲑鱼卵")}
                </dt>
                <dd>{shift.powerEggs}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
      {(grade ||
        delta != null ||
        details.length > 0 ||
        recorded.length > 0) && (
        <div className="richStrip coopPay">
          <div className="richRow">
            {(grade || delta != null) && (
              <span className="richItem coopGrade">
                <span className="richLabel">{msg("评价")}</span>
                <strong>{grade}</strong>
                {delta != null && (
                  <span
                    className={
                      "richDelta " +
                      (delta > 0 ? "pos" : delta < 0 ? "neg" : "")
                    }
                  >
                    {delta > 0 ? "+" : ""}
                    {delta}
                  </span>
                )}
              </span>
            )}
            {details.map(([label, value]) => (
              <span key={label} className="richItem">
                <span className="richLabel">{label}</span>
                <strong>{value}</strong>
              </span>
            ))}
            {recorded.length > 0 && (
              <span className="coopEquation">
                {recorded.map(([label, value, operator]) => (
                  <span className="richItem" key={label}>
                    {complete && operator && (
                      <span className="coopOperator">{operator}</span>
                    )}
                    <span className="richLabel">{label}</span>
                    <strong>{value}</strong>
                  </span>
                ))}
              </span>
            )}
          </div>
        </div>
      )}
    </>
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
  const { ReviewList, removeReviews } = moduleServices();
  const { leave, editor } = useDetailNotes(a, shift);
  const stage = coopStageCanonicalName(shift.stage, shift.stageKey);
  const title = `${term(stage)} · ${term(coopRuleName(shift))}`;
  const rawFailure = !shift.cleared ? shift.extra?.["失败原因"] : undefined;
  const failure = rawFailure ? coopFailReasonName(rawFailure) : undefined;
  return (
    <Modal
      wide
      title={msg("打工详情")}
      close={() => {
        if (leave()) close();
      }}
    >
      <div className="battleDetailBody coopDetailBody">
        <span
          className="sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {title} {shift.time ? `${day(shift.time)} ${clock(shift.time)}` : ""}{" "}
          {shiftStatusText(shift)}
        </span>
        <div className="row wrap matchMeta">
          <span
            className={
              "outcome " +
              (shift.cleared == null ? "" : shift.cleared ? "win" : "lose")
            }
          >
            {shiftStatusText(shift)}
          </span>
          {failure && <span className="coopFailReason">{term(failure)}</span>}
          {shift.time && (
            <b className="metaChip metaTime">
              <span>{day(shift.time)}</span> <span>{clock(shift.time)}</span>
            </b>
          )}
          <div className="coopConditions">
            <span className="metaChip metaLobby">
              <ModeIcon mode={coopMode(shift)} size={15} />
              {shift.private && msg("私人 ·") + " "}
              {term(coopRuleName(shift))}
            </span>
          </div>
          <CoopFav a={a} shift={shift} />
          <div className="spacer" />
          <DetailNav
            previous={msg("上一个打工")}
            next={msg("下一个打工")}
            hasPrev={hasPrev}
            hasNext={hasNext}
            step={(n) => leave() && step(n)}
          />
        </div>
        <CoopScore
          shift={shift}
          stage={stage}
          select={() => {
            if (!leave()) return;
            filterStage(stage);
            close();
          }}
        />
        <WaveResults shift={shift} />
        {!!shift.players?.length && <CoopCrew key={shift.id} shift={shift} />}
        {!!shift.bosses?.length && (
          <section className="coopSection">
            <h3 className="detailHeading">{msg("巨大鲑鱼")}</h3>
            <div className="coopBossGrid">
              {shift.bosses.map((boss, i) => (
                <BossCard key={i} boss={boss} />
              ))}
            </div>
          </section>
        )}
        <CoopRecordingRow
          key={shift.id + "-video"}
          a={a}
          shift={shift}
          leave={leave}
        />
        <ReviewList {...a} target="coop" id={shift.id} />
        {editor}
        <DetailSource record={shift}>
          {shift.version && <p>{msg("游戏版本　{0}", shift.version)}</p>}
          {shift.shiftStart != null && shift.shiftEnd != null && (
            <p>
              {msg("排班　{0}", day(shift.shiftStart))}{" "}
              {clock(shift.shiftStart)} – {day(shift.shiftEnd)}{" "}
              {clock(shift.shiftEnd)}
            </p>
          )}
        </DetailSource>

        <div className="row between wrap detailFooter">
          <button
            className="btn danger"
            onClick={() => {
              if (!confirm(msg("确认移除这条打工记录吗？"))) return;
              a.update((p) => {
                removeReviews(p, "coop", shift.id);
                if (p.coops) p.coops = p.coops.filter((x) => x.id !== shift.id);
              });
              a.notify(msg("已移除打工记录"));
              close();
            }}
          >
            <Trash2 size={15} />
            {msg("移除打工记录")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function CoopView({
  a,
  openImport,
  initialShiftId,
  initialStage,
  onClearInitial,
}: {
  a: Actions;
  openImport: () => void;
  initialShiftId?: string;
  initialStage?: string;
  onClearInitial?: () => void;
}) {
  const coops = a.profile.coops ?? [];
  const [rule, setRule] = useState<"all" | CoopMode>("all");
  const [privateOnly, setPrivateOnly] = useState(
    () => !initialStage && coops.length > 0 && coops.every((c) => c.private),
  );
  const [stage, setStage] = useState(initialStage ?? "");
  const [outcome, setOutcome] = useState<"all" | "cleared" | "failed" | "king">(
    "all",
  );
  const [favOnly, setFavOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [activeId, setActiveId] = useState<string>();

  useEffect(() => {
    if (initialStage) onClearInitial?.();
    if (!initialShiftId) return;
    if (coops.some((c) => c.id === initialShiftId)) {
      setPrivateOnly(!!coops.find((c) => c.id === initialShiftId)?.private);
      setActiveId(initialShiftId);
      onClearInitial?.();
    }
  }, [initialShiftId, initialStage, coops, onClearInitial]);

  const sortedAll = useMemo(
    () =>
      coops
        .filter((c) => !!c.private === privateOnly)
        .sort(
          (x, y) => (y.time || 0) - (x.time || 0) || x.id.localeCompare(y.id),
        ),
    [coops, privateOnly],
  );

  const stages = useMemo(
    () =>
      Array.from(
        new Set(
          sortedAll
            .map((c) => coopStageCanonicalName(c.stage, c.stageKey))
            .filter(Boolean),
        ),
      ).sort((x, y) => x.localeCompare(y, getLanguage())),
    [sortedAll],
  );

  const filteredWithoutStage = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedAll.filter((c) => {
      if (rule !== "all" && coopMode(c) !== rule) return false;
      if (outcome === "cleared" && !c.cleared) return false;
      if (outcome === "failed" && c.cleared !== false) return false;
      if (outcome === "king" && !(c.king || c.kingDefeated !== undefined))
        return false;
      if (favOnly && !c.favorite) return false;
      if (q) {
        if (!shiftSearchText(c).includes(q)) return false;
      }
      return true;
    });
  }, [sortedAll, rule, outcome, favOnly, query]);

  const filtered = useMemo(
    () =>
      stage
        ? filteredWithoutStage.filter(
            (c) => coopStageCanonicalName(c.stage, c.stageKey) === stage,
          )
        : filteredWithoutStage,
    [filteredWithoutStage, stage],
  );

  const allStages = useMemo(
    () => coopSummary(filteredWithoutStage, privateOnly),
    [filteredWithoutStage, privateOnly],
  );
  const stageStats = allStages.stages;
  const summary = useMemo(
    () => (stage ? coopSummary(filtered, privateOnly) : allStages),
    [stage, filtered, privateOnly, allStages],
  );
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

  const latestGrade =
    sortedAll.find((c) => c.grade && c.rule === "regular") ??
    sortedAll.find((c) => c.grade);
  const resetFilters = () => {
    setRule("all");
    setStage("");
    setOutcome("all");
    setFavOnly(false);
    setQuery("");
    setOffset(0);
  };

  return (
    <div className="coopView" lang={getLanguage()}>
      <section className="panel coopBoard">
        <div className="coopBoardHead">
          <img className="coopBrandTag" alt="" src={salmonLogo} />
          <h2>{msg("打工历史 · {0}", filtered.length)}</h2>
          {latestGrade && <GradeBadge shift={latestGrade} />}
          <button className="btn" onClick={openImport}>
            <Upload size={15} />
            {msg("导入打工记录")}
          </button>
        </div>

        <div className="coopSummary">
          <div className="coopStatCard isPointCard" data-battle-help="jobs">
            <span className="coopStatLabel">
              <CoopRuleIcon rule="regular" size={16} />
              {msg("打工次数")}
            </span>
            <strong>{summary.total}</strong>
            <small>
              {summary.known
                ? msg("{0} 场通关", summary.cleared)
                : msg("暂无通关记录")}
            </small>
          </div>
          <div className="coopStatCard" data-battle-help="clear">
            <span className="coopStatLabel">
              <TideIcon tide="normal" size={16} />
              {msg("通关率")}
            </span>
            <strong>
              {summary.known ? `${(summary.clearRate * 100).toFixed(1)}%` : "—"}
            </strong>
            <small>
              {summary.known
                ? summary.cleared + " / " + summary.known
                : msg("暂无结果")}
            </small>
          </div>
          <div className="coopStatCard" data-battle-help="eggs">
            <span className="coopStatLabel">
              <EggIcon kind="golden" size={16} />
              {msg("平均金鲑鱼卵")}
            </span>
            <strong>{summary.avgGolden?.toFixed(1) ?? "—"}</strong>
            <small>
              {msg("最高")} {summary.maxGolden ?? "—"}
            </small>
          </div>
          <div className="coopStatCard" data-battle-help="hazard">
            <span className="coopStatLabel">
              <Gauge aria-hidden="true" size={16} />
              {msg("平均危险度")}
            </span>
            <strong>
              {summary.avgHazard != null
                ? `${summary.avgHazard.toFixed(1)}%`
                : "—"}
            </strong>
            <small>{msg("常规上限 333%")}</small>
          </div>
          <div className="coopStatCard" data-battle-help="kings">
            <span className="coopStatLabel">
              <SalmometerIcon
                king={filtered.find((c) => c.king)?.king}
                size={16}
              />
              {msg("击退头目鲑鱼")}
            </span>
            <strong>{summary.kingKnown ? summary.kingDefeated : "—"}</strong>
            <small>
              {summary.kingSeen
                ? msg("出现 {0} 次", summary.kingSeen)
                : msg("暂无遇敌记录")}
            </small>
          </div>
          <ScaleSummary
            scales={summary.scales}
            recorded={summary.hasScaleRecord}
          />
        </div>

        {summary.rewards && (
          <p className="muted">
            {msg(
              "获得点数合计 {0}p · 已知",
              summary.rewards.points.toLocaleString(),
            )}{" "}
            {msg("{0} / {1} 场", summary.rewards.samples, summary.total)}
          </p>
        )}

        {stageStats.length > 0 && (
          <div className="coopStages" role="group" aria-label={msg("场地表现")}>
            {stageStats.map((s) => {
              const rate = s.known
                ? Math.round((s.cleared / s.known) * 100)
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
                  <span className="coopStageBanner" aria-hidden="true">
                    {photo && <img src={photo} alt="" loading="lazy" />}
                  </span>
                  <span className="coopStageCount">
                    {msg("{0} 场打工", s.total)}
                  </span>
                  <span className="coopStageBody">
                    <span className="coopStageTitle" title={term(s.stage)}>
                      <CoopStageIcon stage={s.stage} size={18} />
                      <b>{term(s.stage)}</b>
                    </span>
                    <span className="coopStageMeta">
                      <span>
                        {s.known ? msg("{0}% 通关", rate) : msg("结果未知")}
                      </span>
                      <span className="coopStageEgg">
                        <EggIcon kind="golden" size={13} />
                        {s.avgGolden?.toFixed(1) ?? "—"}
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

        <div className="coopFilters" hidden={!coops.length && !stage}>
          {(privateOnly || coops.some((c) => c.private)) && (
            <div className="coopSeg" role="group" aria-label={msg("打工范围")}>
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={privateOnly === v}
                  onClick={() => {
                    resetFilters();
                    setPrivateOnly(v);
                  }}
                >
                  {v ? msg("私人打工") : msg("公开打工")}
                </button>
              ))}
            </div>
          )}
          <div
            className="coopSeg coopRules"
            role="group"
            aria-label={msg("规则筛选")}
          >
            <span className="coopFilterLabel">{msg("规则")}</span>
            {(privateOnly ? baseModes : publicModes).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={rule === k}
                onClick={() => {
                  setRule(k);
                  setOffset(0);
                }}
              >
                {k !== "all" && <ModeIcon mode={k} size={14} />}
                {k === "all" ? msg("全部") : term(coopModes[k])}
              </button>
            ))}
          </div>

          <div
            className="coopSeg coopOutcomes"
            role="group"
            aria-label={msg("结果筛选")}
          >
            <span className="coopFilterLabel">{msg("结果")}</span>
            {(
              [
                ["all", msg("全部")],
                ["cleared", msg("通关")],
                ["failed", msg("失败")],
                ["king", msg("头目鲑鱼")],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={outcome === k}
                data-guide={k === "failed" ? "failed" : undefined}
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
            {msg("仅收藏")}
          </button>

          <select
            aria-label={msg("场地筛选")}
            value={stage}
            onChange={(e) => {
              setStage(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">{msg("全部场地")}</option>
            {stage && !stages.includes(stage) && (
              <option value={stage}>{term(stage)}</option>
            )}
            {stages.map((s) => (
              <option key={s} value={s}>
                {term(s)}
              </option>
            ))}
          </select>

          <label className="coopSearch">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              aria-label={msg("搜索打工记录")}
              placeholder={msg("搜索场地、头目鲑鱼、武器、玩家、笔记…")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOffset(0);
              }}
            />
          </label>

          <span className="coopFilterStatus">
            <span className="coopFilterCount" role="status" aria-live="polite">
              {msg("显示 {0} / {1} 场打工", filtered.length, sortedAll.length)}
            </span>
            {hasFilter && page.length > 0 && (
              <button type="button" className="textBtn" onClick={resetFilters}>
                {msg("重置筛选")}
              </button>
            )}
          </span>
        </div>

        {!coops.length && !stage ? (
          <p role="status" className="muted">
            {msg("还没有打工记录")}
          </p>
        ) : page.length ? (
          <div className="coopList">
            {page.map((c) => {
              const mode = coopMode(c);
              const wave = failedWave(c);
              const stageName = coopStageCanonicalName(c.stage, c.stageKey);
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
                        (c.cleared == null ? "" : c.cleared ? "clear" : "fail")
                      }
                    >
                      <span className="coopOutcomeArt" aria-hidden="true">
                        {shiftOutcomeLabel(c)}
                        {wave && <small>W{wave}</small>}
                      </span>
                      <span className="coopOutcomeText">
                        {shiftStatusText(c)}
                      </span>
                    </span>

                    <span className="coopRowStageCol">
                      <CoopStageThumb stage={stageName} />
                      <span className="coopRowStageInfo">
                        <span className="coopStageName" title={term(stageName)}>
                          {term(stageName)}
                          {hasNote && (
                            <span
                              className="coopNoteFlag"
                              title={c.notes?.trim() || c.tags?.join(" · ")}
                              role="img"
                              aria-label={msg("含笔记或标签")}
                            >
                              <NotebookPen size={13} aria-hidden="true" />
                            </span>
                          )}
                        </span>
                        <span className="coopRowSubTags">
                          <span className={"coopRuleTag " + mode}>
                            <ModeIcon mode={mode} size={13} />
                            {term(coopRuleName(mode))}
                          </span>
                          {(c.king || c.kingDefeated != null) && (
                            <span
                              className={
                                "coopKing" + (c.kingDefeated ? " defeated" : "")
                              }
                            >
                              <CoopBossIcon name={c.king} size={16} />
                              {term(c.king) || msg("头目鲑鱼")}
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

                    <CoopHazard
                      level={c.hazardLevel}
                      className="coopRowHazard"
                    />

                    <span className="coopRowEggPod">
                      <span className="coopEggPodLine" title={msg("金鲑鱼卵")}>
                        <EggIcon kind="golden" size={16} />
                        <span className="sr-only">{msg("金鲑鱼卵")} </span>
                        <b>x{c.goldenEggs ?? "—"}</b>
                      </span>
                      <span className="coopEggPodLine" title={msg("鲑鱼卵")}>
                        <EggIcon kind="power" size={16} />
                        <span className="sr-only">{msg("鲑鱼卵")} </span>
                        <b>x{c.powerEggs ?? "—"}</b>
                      </span>
                    </span>

                    <span className="coopRowMetaEnd">
                      {c.time && (
                        <span className="coopTime">
                          {day(c.time)} {clock(c.time)}
                        </span>
                      )}
                      <ScalesInline scales={c.scales} />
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
              {msg("没有匹配的打工记录。")}
            </p>
            <button className="btn" type="button" onClick={resetFilters}>
              {msg("重置筛选")}
            </button>
          </div>
        )}

        {page.length > 0 && (
          <nav className="row between wrap" aria-label={msg("打工记录分页")}>
            <span className="muted">
              {start + 1} – {start + page.length} / {filtered.length}
            </span>
            <div className="row">
              <button
                className="btn"
                disabled={!start}
                onClick={() => setOffset(Math.max(0, start - PAGE_SIZE))}
              >
                {msg("上一页")}
              </button>
              <button
                className="btn"
                disabled={start + PAGE_SIZE >= filtered.length}
                onClick={() => setOffset(start + PAGE_SIZE)}
              >
                {msg("下一页")}
              </button>
            </div>
          </nav>
        )}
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
            else a.notify(msg("已到范围边界"));
          }}
        />
      )}
    </div>
  );
}

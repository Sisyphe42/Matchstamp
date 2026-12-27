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
  CoopScales,
  CoopShift,
  CoopWave,
} from "./model";
import { coopRuleName, coopSummary, coopTideName } from "./coopImport";
import { clock, day } from "./labels";
import { Modal } from "./Home";
import {
  CoopBossIcon,
  CoopRuleIcon,
  CoopStageIcon,
  EggIcon,
  HazardMaxIcon,
  RescueIcon,
  SalmometerIcon,
  ScaleIcon,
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

function shiftStatusText(c: CoopShift): string {
  if (c.cleared) return "通关";
  if (c.clearedWaves != null) return `W${c.clearedWaves + 1} 失败`;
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

function ScalesInline({ scales }: { scales?: CoopScales }) {
  if (!scales) return null;
  return (
    <span className="coopScales">
      {(
        [
          ["gold", "金鳞片"],
          ["silver", "银鳞片"],
          ["bronze", "铜鳞片"],
        ] as const
      ).map(([kind, label]) => (
        <span key={kind} className="coopScaleItem" title={label}>
          <ScaleIcon kind={kind} size={16} />
          <span className="sr-only">{label} </span>
          {scales[kind] ?? 0}
        </span>
      ))}
    </span>
  );
}

function gradeText(shift: CoopShift) {
  return [shift.grade, shift.gradePoint].filter((v) => v != null).join(" ");
}

function WeaponRack({ shift }: { shift: CoopShift }) {
  const player = shift.players?.find((p) => p.me) ?? shift.players?.[0];
  const weapons = [...new Set(player?.weapons)].slice(0, 4);
  return (
    <span className="coopWeaponRack" aria-hidden="true">
      {weapons.map((name) => (
        <WeaponSticker key={name} name={name} inline />
      ))}
    </span>
  );
}

function SmallLabel({ children }: { children: string }) {
  return (
    <span className="coopSmallLabel" aria-hidden="true">
      {children}
    </span>
  );
}

function WaveRow({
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
  const kingOnly = king && !hasQuota && !w.delivered && !w.appearances;
  return (
    <tr>
      <td className="coopWaveNum">{extra ? "EX" : `W${w.num}`}</td>
      <td>
        <SmallLabel>潮位</SmallLabel>
        {w.tide ? (
          <span className={"coopTide " + tideClass(w.tide)}>
            <TideIcon
              tide={tideClass(w.tide)}
              night={Boolean(w.event)}
              size={18}
            />
            {coopTideName(w.tide)}
          </span>
        ) : (
          "—"
        )}
      </td>
      <td className="coopWaveEvent" colSpan={kingOnly ? 3 : 1}>
        <SmallLabel>{king ? "头目鲑鱼" : "特殊事件"}</SmallLabel>
        {w.event && <span className="coopEventTag">{w.event}</span>}
        {king ? (
          <span className="coopExKing">
            <CoopBossIcon name={king} size={22} />
            {king} {cleared == null ? "" : cleared ? "击倒!" : "未击倒"}
          </span>
        ) : (
          !w.event && "—"
        )}
      </td>
      {!kingOnly && (
        <>
          <td className="coopNum coopDelivery">
            <SmallLabel>交付 / 目标</SmallLabel>
            <div className="coopWaveQuota">
              <span>
                <b>{w.delivered ?? "—"}</b> / {w.quota ?? "—"}
              </span>
              {hasQuota && (
                <span
                  className="coopWaveBar"
                  role="progressbar"
                  aria-label={`W${w.num} 金蛋完成度`}
                  aria-valuenow={Math.min(w.delivered!, w.quota!)}
                  aria-valuemin={0}
                  aria-valuemax={w.quota}
                  aria-valuetext={`交付 ${w.delivered}，目标 ${w.quota}`}
                  title={`${pct}%`}
                >
                  <i
                    className={w.delivered! >= w.quota! ? "met" : "miss"}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </span>
              )}
            </div>
          </td>
          <td className="coopNum">
            <SmallLabel>生成数</SmallLabel>
            {w.appearances ?? "—"}
          </td>
        </>
      )}
      <td className="coopWaveResult">
        <SmallLabel>状态</SmallLabel>
        {cleared == null ? (
          "—"
        ) : (
          <span className={"coopStatus " + (cleared ? "clear" : "fail")}>
            {cleared ? "通关" : "失败"}
          </span>
        )}
      </td>
    </tr>
  );
}

function BossCard({ boss }: { boss: CoopBossStat }) {
  const { name, appearances, teamDefeated, defeated } = boss;
  const total = appearances ?? 0;
  const team = teamDefeated ?? 0;
  const width = (n: number) =>
    total > 0 ? `${Math.min(100, (n / total) * 100)}%` : "0%";
  return (
    <div className="coopBossCard">
      <div className="coopBossHead">
        <span className="coopBossEmblem">
          <CoopBossIcon name={name} size={26} />
        </span>
        <b>{name}</b>
        <span
          aria-hidden="true"
          className={
            "coopBossRatio" + (total > 0 && team >= total ? " allCleared" : "")
          }
        >
          {teamDefeated ?? "—"}/{appearances ?? "—"}
        </span>
      </div>
      <span className="coopBossBar" aria-hidden="true">
        <i className="teamFill" style={{ width: width(team) }} />
        <i className="meFill" style={{ width: width(defeated ?? 0) }} />
      </span>
      <span>
        出现 {appearances ?? "—"} · 全队 {teamDefeated ?? "—"} · 个人{" "}
        {defeated ?? "—"}
      </span>
    </div>
  );
}

function CoopFav({ a, shift }: { a: Actions; shift: CoopShift }) {
  return (
    <button
      type="button"
      className={"coopFav" + (shift.favorite ? " gold" : "")}
      title={shift.favorite ? "取消收藏" : "收藏"}
      aria-pressed={Boolean(shift.favorite)}
      aria-label={`收藏 ${shift.stage}${shift.time ? " " + day(shift.time) + " " + clock(shift.time) : ""}`}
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
}: {
  a: Actions;
  shift: CoopShift;
  close: () => void;
  step: (n: number) => void;
  hasPrev: boolean;
  hasNext: boolean;
}) {
  const [note, setNote] = useState(shift.notes || "");
  const [tags, setTags] = useState(shift.tags?.join(" ") || "");
  const [ink, accent] = useMemo(() => pickRandomInks(2), [shift.id]);

  useEffect(() => {
    setNote(shift.notes || "");
    setTags(shift.tags?.join(" ") || "");
  }, [shift.id]);

  const dirty =
    note !== (shift.notes || "") || tags !== (shift.tags?.join(" ") || "");
  const leave = () => !dirty || confirm("要放弃未保存的笔记修改吗？");
  const title = `${shift.stage} · ${coopRuleName(shift.rule)}`;
  const failure = !shift.cleared && shift.extra?.["失败原因"];
  const delta = shift.gradePointDelta;
  const targetWaves = shift.rule === "eggstra_work" ? 5 : 3;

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
        <div className="coopJobHero">
          <div className="coopDetailMeta">
            <span
              className={
                "coopStatus coopHeroStatus " +
                (shift.cleared ? "clear" : "fail")
              }
            >
              {shiftStatusText(shift)}
            </span>
            {failure && <span className="coopFailReason">{failure}</span>}
            <span className={"coopRuleTag " + shift.rule}>
              <CoopRuleIcon rule={shift.rule} size={15} />
              {coopRuleName(shift.rule)}
            </span>
            {shift.stage && (
              <span className="coopMetaChip coopStageChip">
                <CoopStageIcon stage={shift.stage} size={18} />
                {shift.stage}
              </span>
            )}
            {shift.time && (
              <b className="coopMetaChip">
                {day(shift.time)} {clock(shift.time)}
              </b>
            )}
            <div className="coopDetailActions">
              <CoopFav a={a} shift={shift} />
              <button
                type="button"
                title="上一班"
                aria-label="上一班"
                disabled={!hasPrev}
                onClick={() => leave() && step(-1)}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                title="下一班"
                aria-label="下一班"
                disabled={!hasNext}
                onClick={() => leave() && step(1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className="coopMetrics">
            <div className="coopMetricGolden">
              <span className="coopMetricLabel">
                <EggIcon kind="golden" size={15} />
                金蛋
              </span>
              <strong>{shift.goldenEggs ?? "—"}</strong>
            </div>
            <div className="coopMetricPower">
              <span className="coopMetricLabel">
                <EggIcon kind="power" size={15} />
                红蛋
              </span>
              <strong>{shift.powerEggs ?? "—"}</strong>
            </div>
            <div className="coopMetricHazard">
              <span className="coopMetricLabel">危险度</span>
              <strong className="coopValueWithIcon">
                {shift.hazardLevel != null
                  ? `${formatNum(shift.hazardLevel)}%`
                  : "—"}
                {shift.hazardLevel != null && shift.hazardLevel >= 200 && (
                  <HazardMaxIcon size={18} />
                )}
              </strong>
            </div>
            {(shift.grade || shift.gradePoint != null || delta != null) && (
              <div className="coopMetricGrade">
                <span className="coopMetricLabel">评价</span>
                <strong className="coopValueWithIcon">
                  {gradeText(shift)}
                  {delta != null && (
                    <span
                      className={
                        "coopDelta" +
                        (delta > 0 ? " pos" : delta < 0 ? " neg" : "")
                      }
                    >
                      {delta > 0 ? "+" : ""}
                      {delta}
                    </span>
                  )}
                </strong>
              </div>
            )}
            {(shift.king || shift.kingDefeated != null) && (
              <div className="coopMetricKing">
                <span className="coopMetricLabel">头目鲑鱼</span>
                <strong className="coopValueWithIcon">
                  <CoopBossIcon name={shift.king} size={20} />
                  {shift.king || "头目"}
                  {shift.kingDefeated != null
                    ? shift.kingDefeated
                      ? " · 击倒"
                      : " · 未击倒"
                    : ""}
                </strong>
              </div>
            )}
            {shift.scales && (
              <div>
                <span className="coopMetricLabel">鳞片</span>
                <strong>
                  <ScalesInline scales={shift.scales} />
                </strong>
              </div>
            )}
          </div>
        </div>
        {shift.waves && shift.waves.length > 0 && (
          <>
            <h3 className="coopSectionTitle">Wave 明细</h3>
            <div className="coopTableWrap">
              <table className="coopTable coopWaveTable" aria-label="Wave 明细">
                <thead>
                  <tr>
                    <th scope="col">波次</th>
                    <th scope="col">潮位</th>
                    <th scope="col">特殊事件</th>
                    <th scope="col" className="coopNum">
                      交付 / 目标
                    </th>
                    <th scope="col" className="coopNum">
                      生成数
                    </th>
                    <th scope="col">状态</th>
                  </tr>
                </thead>
                <tbody>
                  {shift.waves.map((w, i) => {
                    const isExtra =
                      w.num > targetWaves ||
                      (w.quota == null &&
                        shift.king != null &&
                        i >= targetWaves);
                    return (
                      <WaveRow key={i} shift={shift} wave={w} extra={isExtra} />
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {shift.players && shift.players.length > 0 && (
          <>
            <h3 className="coopSectionTitle">成员表现</h3>
            <div className="coopTableWrap">
              <table className="coopTable coopCrewTable" aria-label="成员表现">
                <thead>
                  <tr>
                    <th scope="col">成员</th>
                    <th scope="col">武器</th>
                    <th scope="col" className="coopNum">
                      <span className="coopThIcon">
                        <EggIcon kind="golden" size={14} />
                        金蛋
                      </span>
                    </th>
                    <th scope="col" className="coopNum">
                      <span className="coopThIcon">
                        <EggIcon kind="power" size={14} />
                        红蛋
                      </span>
                    </th>
                    <th scope="col" className="coopNum">
                      <span className="coopThIcon">
                        <RescueIcon kind="rescue" size={18} />
                        救援 /
                        <RescueIcon kind="rescued" size={18} />
                        被救
                      </span>
                    </th>
                    <th scope="col" className="coopNum">
                      击倒 Boss
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shift.players.map((p, i) => (
                    <tr
                      key={i}
                      className={
                        (p.me ? "mine" : "") +
                        (p.disconnected ? " disconnected" : "")
                      }
                    >
                      <td>
                        <span className="coopPlayer">
                          {p.me && <span className="coopMeTag">我</span>}
                          {p.name || (!p.me && "匿名")}
                          {p.disconnected && (
                            <span className="coopDcTag">掉线</span>
                          )}
                        </span>
                      </td>
                      <td>
                        <SmallLabel>武器</SmallLabel>
                        {p.weapons?.length ? (
                          <span className="coopWeaponList">
                            {p.weapons.map((w, wi) => (
                              <span key={wi} className="coopWeaponItem">
                                <WeaponSticker name={w} inline />
                                <span>{w}</span>
                              </span>
                            ))}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="coopNum">
                        <SmallLabel>金蛋</SmallLabel>
                        <span className="sr-only">金蛋 </span>
                        {p.golden ?? "—"}
                        {!!p.assist && (
                          <span className="coopAssistTag">
                            <span className="sr-only">助攻 </span>+{p.assist}
                          </span>
                        )}
                      </td>
                      <td className="coopNum">
                        <SmallLabel>红蛋</SmallLabel>
                        <span className="sr-only">红蛋 </span>
                        {p.power ?? "—"}
                      </td>
                      <td className="coopNum">
                        <SmallLabel>救援 / 被救</SmallLabel>
                        <span className="coopRescuePair">
                          <span className="coopRescueVal">
                            <RescueIcon kind="rescue" size={18} />
                            <span className="sr-only">救援 </span>
                            {p.rescues ?? "—"}
                          </span>
                          <span aria-hidden="true">/</span>
                          <span className="coopRescueVal">
                            <RescueIcon kind="rescued" size={18} />
                            <span className="sr-only">被救 </span>
                            {p.rescued ?? "—"}
                          </span>
                        </span>
                      </td>
                      <td className="coopNum">
                        <SmallLabel>击倒 Boss</SmallLabel>
                        {p.bosses ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {shift.bosses && shift.bosses.length > 0 && (
          <>
            <h3 className="coopSectionTitle">Boss 击倒统计</h3>
            <div className="coopBossGrid">
              {shift.bosses.map((boss, i) => (
                <BossCard key={boss.name + "-" + i} boss={boss} />
              ))}
            </div>
          </>
        )}

        <h3 className="coopSectionTitle">班次笔记</h3>
        <textarea
          aria-label="班次笔记内容"
          rows={3}
          placeholder="记录这班打工的要点或异常波次"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="row coopNoteRow">
          <input
            className="grow"
            aria-label="班次标签"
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

        <div className="row between wrap coopFooter">
          <button
            className="btn danger"
            onClick={() => {
              if (!confirm("确认移除这条打工班次记录吗？")) return;
              a.update((p) => {
                if (p.coops) p.coops = p.coops.filter((x) => x.id !== shift.id);
              });
              a.notify("已移除打工记录");
              close();
            }}
          >
            <Trash2 size={15} />
            移除班次
          </button>
          <span className="muted coopSource">
            {shift.source}
            {shift.sourceId ? ` · ${shift.sourceId}` : ""}
          </span>
        </div>
      </div>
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
      Array.from(new Set(sortedAll.map((c) => c.stage).filter(Boolean))).sort(
        (x, y) => x.localeCompare(y, "zh"),
      ),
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
          coopRuleName(c.rule),
          c.king || "",
          c.grade || "",
          c.notes || "",
          ...(c.tags ?? []),
          ...(c.players ?? []).flatMap((p) => [p.name, ...(p.weapons ?? [])]),
          ...(c.bosses ?? []).map((b) => b.name),
          ...(c.waves ?? []).map((w) => w.event || ""),
        ];
        if (!parts.some((s) => s.toLowerCase().includes(q))) return false;
      }
      return true;
    });
  }, [sortedAll, rule, outcome, favOnly, query]);

  const filtered = useMemo(
    () =>
      stage
        ? filteredWithoutStage.filter((c) => c.stage === stage)
        : filteredWithoutStage,
    [filteredWithoutStage, stage],
  );

  const summary = useMemo(() => coopSummary(filtered), [filtered]);
  const stageStats = useMemo(
    () => coopSummary(filteredWithoutStage).stages,
    [filteredWithoutStage],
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
          <h2>打工记录 · {filtered.length}</h2>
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
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <CoopRuleIcon rule="regular" size={18} />
              班次
            </span>
            <strong>{summary.total}</strong>
            <small>{summary.cleared} 通关</small>
          </div>
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <TideIcon tide="normal" size={18} />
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
              <EggIcon kind="golden" size={18} />
              平均金蛋
            </span>
            <strong>
              {summary.total ? summary.avgGolden.toFixed(1) : "—"}
            </strong>
            <small>最高 {summary.maxGolden}</small>
          </div>
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <HazardMaxIcon size={18} />
              平均危险度
            </span>
            <strong>
              {summary.avgHazard > 0 ? `${summary.avgHazard.toFixed(1)}%` : "—"}
            </strong>
          </div>
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <SalmometerIcon
                king={filtered.find((c) => c.king)?.king}
                size={18}
              />
              头目遇敌
            </span>
            <strong>{summary.kingSeen}</strong>
            <small>击倒 {summary.kingDefeated}</small>
          </div>
          <div className="coopStatCard">
            <span className="coopStatLabel">
              <ScaleIcon kind="gold" size={18} />
              鳞片合计
            </span>
            <strong>
              <ScalesInline scales={summary.scales} />
            </strong>
          </div>
        </div>

        {stageStats.length > 0 && (
          <div className="coopStages" role="group" aria-label="场地表现">
            {stageStats.map((s) => {
              const rate = s.total
                ? Math.round((s.cleared / s.total) * 100)
                : 0;
              const selected = stage === s.stage;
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
                  <span className="coopStageHead">
                    <span className="coopStageTitle">
                      <span className="coopStageEmblem">
                        <CoopStageIcon stage={s.stage} size={22} />
                        <Waves size={20} aria-hidden="true" />
                      </span>
                      <b title={s.stage}>{s.stage}</b>
                    </span>
                    <span className="coopStageCount">{s.total} 班</span>
                  </span>
                  <span className="coopStageMeta">
                    <span>{rate}% 通关</span>
                    <span className="coopStageEgg">
                      <EggIcon kind="golden" size={13} />均{" "}
                      {s.avgGolden.toFixed(1)} 金蛋
                    </span>
                  </span>
                  <span className="coopStageBar" aria-hidden="true">
                    <i style={{ width: `${rate}%` }} />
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
                ["regular", "常规打工"],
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
                ["king", "遇头目"],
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
              placeholder="搜索场地、头目、武器、玩家、笔记…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOffset(0);
              }}
            />
          </label>

          <span className="coopFilterStatus">
            <span className="coopFilterCount" role="status" aria-live="polite">
              显示 {filtered.length} / {coops.length} 班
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
              const hasNote = Boolean(c.notes?.trim() || c.tags?.length);
              return (
                <div key={c.id} className="coopRow">
                  <button
                    type="button"
                    className="coopRowOpen"
                    onClick={() => setActiveId(c.id)}
                  >
                    <span className="coopRowMain">
                      <span
                        className={
                          "coopStatus " + (c.cleared ? "clear" : "fail")
                        }
                      >
                        {shiftStatusText(c)}
                      </span>
                      <span className="coopStage">
                        <CoopStageIcon stage={c.stage} size={18} />
                        {c.stage}
                      </span>
                      <span className={"coopRuleTag " + c.rule}>
                        <CoopRuleIcon rule={c.rule} size={15} />
                        {coopRuleName(c.rule)}
                      </span>
                      {c.grade && (
                        <span className="coopGradeTag">{gradeText(c)}</span>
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
                    <WeaponRack shift={c} />
                    <span className="coopRowMetrics">
                      <span
                        className={
                          "coopMetric coopHazard" +
                          ((c.hazardLevel ?? 0) >= 200 ? " high" : "")
                        }
                      >
                        危险度{" "}
                        <b>
                          {c.hazardLevel != null
                            ? `${formatNum(c.hazardLevel)}%`
                            : "—"}
                        </b>
                        {(c.hazardLevel ?? 0) >= 200 && (
                          <HazardMaxIcon size={16} />
                        )}
                      </span>
                      <span className="coopMetric" title="金蛋">
                        <EggIcon kind="golden" size={16} />
                        <span className="sr-only">金蛋 </span>
                        <b>{c.goldenEggs ?? "—"}</b>
                      </span>
                      <span className="coopMetric" title="红蛋">
                        <EggIcon kind="power" size={15} />
                        <span className="sr-only">红蛋 </span>
                        {c.powerEggs ?? "—"}
                      </span>
                      {(c.king || c.kingDefeated != null) && (
                        <span
                          className={
                            "coopKing" + (c.kingDefeated ? " defeated" : "")
                          }
                        >
                          <CoopBossIcon name={c.king} size={18} />
                          {c.king || "头目"}
                          {c.kingDefeated == null
                            ? ""
                            : c.kingDefeated
                              ? " · 击倒"
                              : " · 未击倒"}
                        </span>
                      )}
                      {hasAnyScale(c.scales) && (
                        <ScalesInline scales={c.scales} />
                      )}
                      {c.time && (
                        <span className="coopTime">
                          {day(c.time)} {clock(c.time)}
                        </span>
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

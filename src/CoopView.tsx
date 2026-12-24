import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Star,
  Trash2,
  Upload,
  Waves,
} from "lucide-react";
import type { Actions, CoopScales, CoopShift } from "./model";
import { coopRuleName, coopSummary, coopTideName } from "./coopImport";
import { clock, day } from "./labels";
import { Modal } from "./Home";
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

function hasAnyScale(scales?: CoopScales): boolean {
  if (!scales) return false;
  return (scales.gold ?? 0) + (scales.silver ?? 0) + (scales.bronze ?? 0) > 0;
}

function ScalesInline({ scales }: { scales?: CoopScales }) {
  if (!scales) return null;
  const gold = scales.gold ?? 0;
  const silver = scales.silver ?? 0;
  const bronze = scales.bronze ?? 0;
  return (
    <span className="coopScales" aria-label={`金 ${gold} 银 ${silver} 铜 ${bronze}`}>
      <span className="coopScaleItem" title="金鳞片">
        <i className="scaleDot gold" aria-hidden="true" />
        {gold}
      </span>
      <span className="coopScaleItem" title="银鳞片">
        <i className="scaleDot silver" aria-hidden="true" />
        {silver}
      </span>
      <span className="coopScaleItem" title="铜鳞片">
        <i className="scaleDot bronze" aria-hidden="true" />
        {bronze}
      </span>
    </span>
  );
}

function CoopFav({ a, shift }: { a: Actions; shift: CoopShift }) {
  return (
    <button
      type="button"
      className={"coopFav" + (shift.favorite ? " gold" : "")}
      title={shift.favorite ? "取消收藏" : "收藏"}
      aria-label={shift.favorite ? "取消收藏" : "收藏"}
      onClick={() =>
        a.update((p) => {
          const target = p.coops?.find((x) => x.id === shift.id);
          if (target) target.favorite = !target.favorite;
        })
      }
    >
      <Star size={16} fill={shift.favorite ? "currentColor" : "none"} />
    </button>
  );
}

function CoopDetail({
  a,
  shift,
  close,
}: {
  a: Actions;
  shift: CoopShift;
  close: () => void;
}) {
  const [note, setNote] = useState(shift.notes || "");
  const [tags, setTags] = useState(shift.tags?.join(" ") || "");

  useEffect(() => {
    setNote(shift.notes || "");
    setTags(shift.tags?.join(" ") || "");
  }, [shift.id]);

  const dirty =
    note !== (shift.notes || "") || tags !== (shift.tags?.join(" ") || "");
  const leave = () => !dirty || confirm("要放弃未保存的笔记修改吗？");
  const targetWaves = shift.rule === "eggstra_work" ? 5 : 3;

  return (
    <Modal
      wide
      title={`${shift.stage} · ${coopRuleName(shift.rule)}`}
      close={() => {
        if (leave()) close();
      }}
    >
      <div className="coopDetailMeta">
        <span className={"coopStatus " + (shift.cleared ? "clear" : "fail")}>
          {shiftStatusText(shift)}
        </span>
        <span className={"coopRuleTag " + shift.rule}>
          {coopRuleName(shift.rule)}
        </span>
        {shift.time && (
          <b>
            {day(shift.time)} {clock(shift.time)}
          </b>
        )}
        {(shift.grade || shift.gradePoint != null) && (
          <span>
            {shift.grade || ""}
            {shift.gradePoint != null ? ` ${shift.gradePoint}` : ""}
            {shift.gradePointDelta != null && (
              <span
                className={
                  "coopDelta " +
                  (shift.gradePointDelta > 0
                    ? "pos"
                    : shift.gradePointDelta < 0
                      ? "neg"
                      : "")
                }
              >
                {" "}
                ({shift.gradePointDelta > 0 ? "+" : ""}
                {shift.gradePointDelta})
              </span>
            )}
          </span>
        )}
        <div className="spacer" />
        <CoopFav a={a} shift={shift} />
      </div>

      <div className="coopMetrics">
        <div>
          <span>金蛋</span>
          <strong>{shift.goldenEggs ?? "—"}</strong>
        </div>
        <div>
          <span>红蛋</span>
          <strong>{shift.powerEggs ?? "—"}</strong>
        </div>
        <div>
          <span>危险度</span>
          <strong>
            {shift.hazardLevel != null ? `${formatNum(shift.hazardLevel)}%` : "—"}
          </strong>
        </div>
        {(shift.king || shift.kingDefeated != null) && (
          <div>
            <span>头目鲑鱼</span>
            <strong>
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
            <span>鳞片</span>
            <strong>
              <ScalesInline scales={shift.scales} />
            </strong>
          </div>
        )}
      </div>

      {shift.waves && shift.waves.length > 0 && (
        <>
          <h3 className="coopSectionTitle">Wave 明细</h3>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>波次</th>
                  <th>潮位</th>
                  <th>特殊事件</th>
                  <th>交付 / 目标</th>
                  <th>生成数</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {shift.waves.map((w, i) => {
                  const isExtra =
                    w.num > targetWaves ||
                    (w.quota == null && shift.king != null && i >= targetWaves);
                  return (
                    <tr key={w.num + "-" + i}>
                      <td>{isExtra ? "EX" : `W${w.num}`}</td>
                      <td>{coopTideName(w.tide) || "—"}</td>
                      <td>{w.event || "—"}</td>
                      <td>
                        {w.delivered != null || w.quota != null
                          ? `${w.delivered ?? "—"} / ${w.quota ?? "—"}`
                          : "—"}
                      </td>
                      <td>{w.appearances ?? "—"}</td>
                      <td>
                        {w.cleared == null ? (
                          "—"
                        ) : (
                          <span
                            className={
                              "coopStatus " + (w.cleared ? "clear" : "fail")
                            }
                          >
                            {w.cleared ? "通关" : "失败"}
                          </span>
                        )}
                      </td>
                    </tr>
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
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>成员</th>
                  <th>武器</th>
                  <th>金蛋</th>
                  <th>红蛋</th>
                  <th>救援 / 被救</th>
                  <th>击倒 Boss</th>
                </tr>
              </thead>
              <tbody>
                {shift.players.map((p, i) => (
                  <tr key={i} className={p.me ? "mine" : ""}>
                    <td>
                      {p.me ? p.name || "我" : p.name || "匿名"}
                      {p.disconnected ? " · 掉线" : ""}
                    </td>
                    <td>{p.weapons?.length ? p.weapons.join(" / ") : "—"}</td>
                    <td>
                      {p.golden ?? "—"}
                      {p.assist ? ` (+${p.assist})` : ""}
                    </td>
                    <td>{p.power ?? "—"}</td>
                    <td>
                      {p.rescues != null || p.rescued != null
                        ? `${p.rescues ?? "—"} / ${p.rescued ?? "—"}`
                        : "—"}
                    </td>
                    <td>{p.bosses ?? "—"}</td>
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
              <div key={boss.name + "-" + i} className="coopBossCard">
                <b>{boss.name}</b>
                <span>
                  出现 {boss.appearances ?? "—"} · 队击倒{" "}
                  {boss.teamDefeated ?? "—"} · 个人 {boss.defeated ?? "—"}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <h3 className="coopSectionTitle">班次笔记</h3>
      <textarea
        rows={3}
        placeholder="记录这班打工的要点或异常波次"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="row">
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

      <div className="row between wrap">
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
        <span className="muted">
          {shift.source}
          {shift.sourceId ? ` · ${shift.sourceId}` : ""}
        </span>
      </div>
    </Modal>
  );
}

export function CoopView({
  a,
  openImport,
}: {
  a: Actions;
  openImport: () => void;
}) {
  const coops = a.profile.coops ?? [];
  const [rule, setRule] = useState<"all" | CoopShift["rule"]>("all");
  const [stage, setStage] = useState("");
  const [outcome, setOutcome] = useState<"all" | "cleared" | "failed" | "king">(
    "all",
  );
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [activeId, setActiveId] = useState<string>();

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedAll.filter((c) => {
      if (rule !== "all" && c.rule !== rule) return false;
      if (stage && c.stage !== stage) return false;
      if (outcome === "cleared" && !c.cleared) return false;
      if (outcome === "failed" && c.cleared) return false;
      if (outcome === "king" && !(c.king || c.kingDefeated !== undefined))
        return false;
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
  }, [sortedAll, rule, stage, outcome, query]);

  const summary = useMemo(() => coopSummary(filtered), [filtered]);
  const start = Math.max(
    0,
    Math.min(offset, Math.floor(Math.max(0, filtered.length - 1) / PAGE_SIZE) * PAGE_SIZE),
  );
  const page = filtered.slice(start, start + PAGE_SIZE);
  const activeShift = activeId
    ? coops.find((c) => c.id === activeId)
    : undefined;
  const hasFilter =
    rule !== "all" || Boolean(stage) || outcome !== "all" || Boolean(query.trim());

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
      <section className="panel">
        <div className="row wrap between">
          <h2>打工记录 · {filtered.length}</h2>
          <button className="btn" onClick={openImport}>
            <Upload size={15} />
            导入打工记录
          </button>
        </div>

        <div className="coopSummary">
          <div className="coopStatCard">
            <span>班次</span>
            <strong>{summary.total}</strong>
            <small>{summary.cleared} 通关</small>
          </div>
          <div className="coopStatCard">
            <span>通关率</span>
            <strong>
              {summary.total ? `${(summary.clearRate * 100).toFixed(1)}%` : "—"}
            </strong>
            <small>
              {summary.cleared} / {summary.total}
            </small>
          </div>
          <div className="coopStatCard">
            <span>平均金蛋</span>
            <strong>
              {summary.total ? summary.avgGolden.toFixed(1) : "—"}
            </strong>
            <small>最高 {summary.maxGolden}</small>
          </div>
          <div className="coopStatCard">
            <span>平均危险度</span>
            <strong>
              {summary.avgHazard > 0 ? `${summary.avgHazard.toFixed(1)}%` : "—"}
            </strong>
          </div>
          <div className="coopStatCard">
            <span>头目遇敌</span>
            <strong>{summary.kingSeen}</strong>
            <small>击倒 {summary.kingDefeated}</small>
          </div>
          <div className="coopStatCard">
            <span>鳞片合计</span>
            <strong>
              <ScalesInline scales={summary.scales} />
            </strong>
          </div>
        </div>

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

          {hasFilter && (
            <button
              type="button"
              className="textBtn"
              onClick={() => {
                setRule("all");
                setStage("");
                setOutcome("all");
                setQuery("");
                setOffset(0);
              }}
            >
              重置筛选
            </button>
          )}
        </div>

        {page.length > 0 ? (
          <div className="coopList">
            {page.map((c) => (
              <div key={c.id} className="coopRow">
                <button
                  type="button"
                  className="coopRowOpen"
                  onClick={() => setActiveId(c.id)}
                >
                  <span className="coopRowMain">
                    <span
                      className={"coopStatus " + (c.cleared ? "clear" : "fail")}
                    >
                      {shiftStatusText(c)}
                    </span>
                    <span className={"coopRuleTag " + c.rule}>
                      {coopRuleName(c.rule)}
                    </span>
                    <span className="coopStage">{c.stage}</span>
                  </span>
                  <span className="coopRowMetrics">
                    {c.hazardLevel != null && (
                      <span className="coopMetric">
                        危险度 <b>{formatNum(c.hazardLevel)}%</b>
                      </span>
                    )}
                    <span className="coopMetric" title="金蛋">
                      <i className="coopEgg golden" aria-hidden="true" />
                      <b>{c.goldenEggs ?? "—"}</b>
                    </span>
                    <span className="coopMetric" title="红蛋">
                      <i className="coopEgg power" aria-hidden="true" />
                      {c.powerEggs ?? "—"}
                    </span>
                    {(c.king || c.kingDefeated != null) && (
                      <span
                        className={
                          "coopKing" + (c.kingDefeated ? " defeated" : "")
                        }
                      >
                        {c.king || "头目"}
                        {c.kingDefeated ? " · 击倒" : ""}
                      </span>
                    )}
                    {hasAnyScale(c.scales) && <ScalesInline scales={c.scales} />}
                    {c.time && (
                      <span className="coopTime">
                        {day(c.time)} {clock(c.time)}
                      </span>
                    )}
                  </span>
                </button>
                <CoopFav a={a} shift={c} />
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">没有匹配的打工记录。</p>
        )}

        <div className="row between">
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
        </div>
      </section>

      {activeShift && (
        <CoopDetail
          a={a}
          shift={activeShift}
          close={() => setActiveId(undefined)}
        />
      )}
    </div>
  );
}

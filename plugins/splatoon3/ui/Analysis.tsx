import { OrderOptions, ordered } from "./OrderOptions";
import { defaultRules, ruleStats, winStyle } from "../model/ruleStats";
import { StagePhoto, stageLabel } from "./StageGallery";
import { RuleIcon } from "./RuleIcon";
import { WeaponSticker } from "./Stickers";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import {
  ArrowRight,
  Info,
  SlidersHorizontal,
  LockKeyhole,
  LockKeyholeOpen,
  Copy,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { Actions, Battle } from "../../../src/model";
import { duration } from "../../../src/labels";
import { modeName, lobbyName, filterOptions } from "../model/labels";
import {
  measure,
  trend,
  wins,
  winLoss,
  byTime,
  keys,
  names,
  units,
  isValid,
  settlementCounts,
  metricName,
  performanceKeys,
  gap,
  grouped,
  knowsKO,
  dateKey,
  intersection,
  dimValue,
  scoped,
  dimensions,
  wilson,
} from "../model/metrics";
import type { Metric, Key, Unit, Dim, Scope } from "../model/metrics";
import "./analysis.css";

type Comparison = { a: string[]; b: string[]; token: number };
type Props = Actions & { compare?: Comparison };
const tabs = [
  "表现趋势",
  "规则与模式",
  "地图矩阵",
  "武器",
  "终局",
  "A/B 对比",
] as const;
type Tab = (typeof tabs)[number];
type Side = { ids?: string[]; scope: Scope };
const freshPair = () => ({
  a: { scope: {} } as Side,
  b: { scope: {} } as Side,
  locks: ["mode", "lobby", "version"] as Dim[],
  disjoint: false,
});
type Pair = ReturnType<typeof freshPair>;
type State = {
  tab: Tab;
  metric: Key;
  unit: Unit;
  daily: boolean;
  chartPage: number;
  range?: Scope;
  matrix: Key;
  weapon: string;
  rule: string;
  page: number;
  pair: Pair;
  token?: number;
};
// Keep view-only choices on back navigation without storing a copy of battle data.
const views = new Map<string, State>();
const practiceViews = new WeakMap<Actions["profile"], State>();
function loadState(id: string, compare?: Comparison): State {
  const saved: State = views.get(id) ?? {
    tab: "表现趋势",
    metric: "kills",
    unit: "每分钟",
    daily: false,
    chartPage: 0,
    matrix: "win",
    weapon: "",
    rule: "",
    page: 0,
    pair: freshPair(),
  };
  if (!compare || compare.token === saved.token) return saved;
  return {
    ...saved,
    token: compare.token,
    tab: "A/B 对比",
    pair: {
      ...freshPair(),
      a: { ids: compare.a, scope: {} },
      b: { ids: compare.b, scope: {} },
    },
  };
}
type UI = {
  props: Props;
  s: State;
  change: (patch: Partial<State>) => void;
  inspect: (m: Metric) => void;
  rules: string[];
  visibleRules: string[];
};
const Context = createContext<UI>(null!);
const useUI = () => useContext(Context);
export function Analysis(props: Props) {
  return (
    <Workspace
      key={String([props.profile.id, props.compare?.token])}
      {...props}
    />
  );
}
function Workspace(props: Props) {
  const [s, set] = useState(
    () =>
      (props.practice && practiceViews.get(props.profile)) ||
      loadState(props.profile.id, props.compare),
  );
  const [selected, inspect] = useState<Metric>();
  const change = (patch: Partial<State>) =>
    set((old) => ({ ...old, ...patch }));
  useEffect(() => {
    if (props.practice) practiceViews.set(props.profile, s);
    else views.set(props.profile.id, s);
  }, [props.profile, props.practice, s]);
  const filtered = useMemo(() => props.rows.filter(isValid), [props.rows]);
  const input = { ...props, rows: filtered };
  const prefs = props.profile.prefs;
  const rules = useMemo(
    () =>
      ordered(
        [
          ...new Set([
            ...defaultRules,
            ...props.profile.battles
              .filter(isValid)
              .map((b) => dimValue(b, "mode")),
          ]),
        ],
        prefs.ruleOrder,
      ),
    [props.profile.battles, prefs.ruleOrder],
  );
  const visible = rules.filter(
    (k) => !Array.isArray(prefs.hiddenRules) || !prefs.hiddenRules.includes(k),
  );
  const visibleRules = visible.length ? visible : rules;
  const special = useMemo(() => settlementCounts(filtered), [filtered]);
  const overview = [
    special.events && "活动比赛 " + special.events + " 场",
    special.multipliers && "祭典倍率赛 " + special.multipliers + " 场",
    special.conchClashes && "海螺争夺战 " + special.conchClashes + " 场",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Context.Provider
      value={{ props: input, s, change, inspect, rules, visibleRules }}
    >
      <div className="ia-analysis">
        <div className="ia-sections">
          <nav aria-label="分析专题">
            {tabs.map((tab) => (
              <button
                key={tab}
                data-guide={tab === "地图矩阵" ? "matrix" : undefined}
                aria-pressed={s.tab === tab}
                onClick={() => change({ tab })}
              >
                {tab}
              </button>
            ))}
          </nav>
          <div className="ia-control">
            {units.map((unit) => (
              <button
                key={unit}
                aria-pressed={s.unit === unit}
                onClick={() => change({ unit })}
              >
                {unit}
              </button>
            ))}
          </div>
        </div>
        {overview && s.tab !== "A/B 对比" && (
          <div className="muted">公开双队胜负局 · {overview}</div>
        )}
        {s.tab === "A/B 对比" ? (
          <Compare />
        ) : s.tab === "地图矩阵" || s.tab === "规则与模式" ? (
          <Matrix />
        ) : !input.rows.length ? (
          <div className="panel ia-panel">
            当前范围没有有效双队胜负记录，请调整筛选。
          </div>
        ) : s.tab === "表现趋势" ? (
          <Trends />
        ) : s.tab === "终局" ? (
          <Scores />
        ) : (
          <Weapons />
        )}
        {selected && <Evidence m={selected} close={() => inspect(undefined)} />}
      </div>
    </Context.Provider>
  );
}
function Evidence({ m, close }: { m: Metric; close: () => void }) {
  const { props } = useUI();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const explanation = {
    win: "胜局数 ÷ 明确胜负的局数",
    ko: "KO 局数 ÷ KO 状态已知的真格对局数。活动比赛和涂地不计入。",
    kd: "同批纯击倒总数 ÷ 阵亡总数。仅含两项均明确的比赛。",
    duration: "有效时长总秒数 ÷ 有时长的局数。",
  };
  const detail =
    m.key in explanation
      ? explanation[m.key as keyof typeof explanation]
      : m.unit === "每分钟"
        ? "总量 × 60 ÷ 同批局时。仅计该项已知且局时大于零的对局。"
        : m.unit === "场均"
          ? "总量 ÷ 该项已知的局数。"
          : "仅合计该项已知的对局。";
  return (
    <dialog
      ref={ref}
      className="ia-evidence"
      onCancel={close}
      aria-label="指标口径"
    >
      <header>
        <b>{m.label}</b>
        <button className="btn" aria-label="关闭" onClick={close}>
          <X size={16} />
        </button>
      </header>
      <h2>{m.text}</h2>
      <p>{detail}</p>
      <p>{m.calculation}</p>
      {m.key === "win" && m.used.length > 0 && (
        <p>
          95% Wilson 区间 {wilson(m.numerator, m.denominator)}
          。同组对局可能相关，区间仅供参考。
        </p>
      )}
      {m.used.length > 0 && m.used.length < 5 && (
        <p>样本不足 5 局，请谨慎比较。</p>
      )}
      <p>当前单元格共 {m.used.length + m.excluded.length} 局，按来源划分</p>
      {grouped([...m.used, ...m.excluded], (b) => b.source || "未知").map(
        ([source, list]) => (
          <button
            className="ia-link"
            key={source}
            onClick={() => {
              close();
              props.drill(list, source);
            }}
          >
            {source} · {list.length} 局
          </button>
        ),
      )}
      <footer>
        {(
          [
            ["已纳入", m.used],
            ["缺少字段或不适用", m.excluded],
          ] as const
        ).map(([title, rows]) => (
          <button
            key={title}
            className="btn"
            disabled={!rows.length}
            onClick={() => {
              close();
              props.drill(rows, m.label + " · " + title);
            }}
          >
            {title} {rows.length} 局 <ArrowRight size={14} />
          </button>
        ))}
      </footer>
    </dialog>
  );
}
function Value({ m, showN = false }: { m: Metric; showN?: boolean }) {
  const { inspect } = useUI();
  return (
    <button
      type="button"
      className="ia-val"
      title={m.label + "  ·  " + m.calculation + "  ·  查看口径"}
      onClick={() => inspect(m)}
    >
      {m.text}
      {(showN || !!m.excluded.length) && <small> · {m.used.length} 局</small>}
    </button>
  );
}
function Open({
  rows,
  label,
  children,
}: {
  rows: Battle[];
  label: string;
  children?: ReactNode;
}) {
  const { props } = useUI();
  return (
    <button
      className="ia-link"
      title={label + " · " + rows.length + " 局"}
      disabled={!rows.length}
      onClick={() => props.drill(rows, label)}
    >
      {children ?? rows.length + " 局"}
    </button>
  );
}
function Pager({
  page,
  max,
  set,
}: {
  page: number;
  max: number;
  set: (n: number) => void;
}) {
  return max > 0 ? (
    <div className="ia-control">
      <button
        aria-label="上一页"
        disabled={page === 0}
        onClick={() => set(page - 1)}
      >
        <ChevronLeft size={16} />
      </button>
      <span>
        {page + 1} / {max + 1}
      </span>
      <button
        aria-label="下一页"
        disabled={page === max}
        onClick={() => set(page + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  ) : null;
}
function Breakdown({ rows, field }: { rows: Battle[]; field: Dim }) {
  const { visibleRules } = useUI();
  const groups =
    field === "mode"
      ? ruleStats(rows, visibleRules).map(
          (stat) => [stat.rule, stat.rows] as const,
        )
      : grouped(rows, (r) => dimValue(r, field));
  return (
    <div className="ia-breakdown">
      {groups.map(([key, list]) => (
        <Open key={key} rows={list} label={fieldName(field, key)}>
          {fieldName(field, key)} <b>{list.length}</b>
        </Open>
      ))}
    </div>
  );
}

function Trends() {
  const {
    props: { rows, drill },
    s,
    change,
  } = useUI();
  const stats = useMemo(
    () => keys.map((k) => measure(rows, k, s.unit)),
    [rows, s.unit],
  );
  const subset = useMemo(() => scoped(rows, s.range ?? {}), [rows, s.range]);
  const points = useMemo(() => trend(subset, s.daily), [subset, s.daily]);
  const maxPage = Math.max(0, Math.ceil(points.length / 36) - 1);
  const page = Math.max(0, maxPage - s.chartPage);
  const end = points.length - 36 * (maxPage - page),
    start = Math.max(0, end - 36);
  const visible = points
    .slice(start, end)
    .map((p) => ({ ...p, m: measure(p.rows, s.metric, s.unit) }));
  const pageRows = visible.flatMap((p) => p.rows);
  const missing = rows.filter((b) => !dateKey(b.time));
  const maxValue = Math.max(
    1,
    ...visible.map((p) => (p.m.pct ? 100 : (p.m.value ?? 0))),
  );
  const xp = (i: number) => (100 * (i + 0.5)) / visible.length;
  const yp = (n: number) => 100 - (100 * n) / maxValue;
  return (
    <>
      <section className="panel ia-panel">
        <header>
          <h3>个人表现</h3>
          <span className="muted">点指标查看计算方式 · {rows.length} 局</span>
        </header>
        <div className="ia-stats">
          {stats.map((m) => (
            <div key={m.key}>
              <span>{m.label}</span>
              <Value m={m} />
            </div>
          ))}
        </div>
      </section>
      <section className="panel ia-panel">
        <header>
          <h3>表现轨迹</h3>
          <div className="ia-inline">
            <select
              aria-label="趋势指标"
              value={s.metric}
              onChange={(e) => change({ metric: e.target.value as Key })}
            >
              {keys.map((k) => (
                <option key={k} value={k}>
                  {metricName(k, s.unit)}
                </option>
              ))}
            </select>
            <div className="ia-control">
              {["逐局", "按日"].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={s.daily === !!i}
                  data-guide={i === 1 ? "daily" : undefined}
                  onClick={() => change({ daily: !!i, chartPage: 0 })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </header>
        <div className="ia-inline ia-date-range">
          <small>图表区间</small>
          <input
            type="date"
            aria-label="轨迹开始日"
            value={s.range?.from ?? ""}
            onChange={(e) =>
              change({
                range: { ...s.range, from: e.target.value },
                chartPage: 0,
              })
            }
          />
          至
          <input
            type="date"
            aria-label="轨迹结束日"
            value={s.range?.to ?? ""}
            onChange={(e) =>
              change({
                range: { ...s.range, to: e.target.value },
                chartPage: 0,
              })
            }
          />
          {(s.range?.from || s.range?.to) && (
            <button
              className="ia-link"
              onClick={() => change({ range: {}, chartPage: 0 })}
            >
              重置区间
            </button>
          )}
        </div>
        {!visible.length && (
          <p className="muted">所选区间没有可用的时间记录。</p>
        )}
        {missing.length > 0 && (
          <Open rows={missing} label="缺时间">
            未绘制 {missing.length} 局无时间记录
          </Open>
        )}
        {!!visible.length && (
          <>
            <div className="ia-plot-wrap">
              <div className="ia-scale">
                {[1, 0.75, 0.5, 0.25, 0].map((n) => (
                  <span key={n}>{+(maxValue * n).toFixed(2)}</span>
                ))}
              </div>
              <div className="ia-plot">
                <svg
                  width="100%"
                  height="100%"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {[0, 25, 50, 75, 100].map((y) => (
                    <line
                      key={y}
                      x1={0}
                      x2={100}
                      y1={y}
                      y2={y}
                      stroke="var(--line)"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                  {visible.map(({ m, split, afterGap }, i) => {
                    const prev = visible[i - 1]?.m.value;
                    if (split || afterGap)
                      return (
                        <line
                          key={i}
                          x1={(100 * i) / visible.length}
                          x2={(100 * i) / visible.length}
                          y1={0}
                          y2={100}
                          stroke={split ? "var(--accent)" : "var(--scroll)"}
                          strokeDasharray="4 4"
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    return prev != null && m.value != null ? (
                      <line
                        key={i}
                        x1={xp(i - 1)}
                        y1={yp(prev)}
                        x2={xp(i)}
                        y2={yp(m.value)}
                        stroke="var(--accent)"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                    ) : null;
                  })}
                </svg>
                {visible.map((p, i) => (
                  <button
                    key={i}
                    style={{
                      width: 100 / visible.length + "%",
                      left: (100 * i) / visible.length + "%",
                    }}
                    aria-label={p.label + " " + p.m.text}
                    title={p.label + " · " + p.m.text}
                    onClick={() => drill(p.rows, p.label)}
                  >
                    {p.m.value != null ? (
                      <span
                        className={
                          "ia-dot " +
                          (!s.daily && p.rows[0].result === "lose"
                            ? "ia-loss"
                            : "")
                        }
                        style={{ top: yp(p.m.value) + "%" }}
                      />
                    ) : (
                      <span className="ia-missing">×</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
            <div className="ia-between">
              <small>{visible[0].label}</small>
              <small>{visible.at(-1)!.label}</small>
            </div>
            <footer>
              <span className="muted">
                {!s.daily && "圆点胜，方点负。"}
                紫虚线为版本变更，灰虚线为日期断档。× 表示缺值。
              </span>
              <Open rows={pageRows} label="轨迹当前区间">
                查看本段 {pageRows.length} 局
              </Open>
              <Pager
                page={page}
                max={maxPage}
                set={(n) => change({ chartPage: maxPage - n })}
              />
            </footer>
            <details>
              <summary>查看图表数据</summary>
              <div className="ia-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>版本</th>
                      <th>战绩</th>
                      <th>{metricName(s.metric, s.unit)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((p, i) => (
                      <tr key={i}>
                        <td>
                          <Open rows={p.rows} label={p.label}>
                            {p.label}
                          </Open>
                        </td>
                        <td>{p.version || "未知"}</td>
                        <td>{winLoss(p.rows)}</td>
                        <td>
                          <Value m={p.m} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </section>
    </>
  );
}
function Matrix() {
  const {
    props: { rows, update },
    rules,
    visibleRules: cols,
    s,
    change,
  } = useUI();
  const [editing, setEditing] = useState(false);
  const [hideHelp, setHideHelp] = useState(false);
  const map = s.tab === "地图矩阵";
  const field = map ? "stage" : "lobby";
  const stats = ruleStats(rows, cols);
  const groups = grouped(rows, (b) =>
    map ? stageLabel(b) : dimValue(b, field),
  );
  const k = map ? s.matrix : "win";
  const maxDeath =
    k !== "deaths"
      ? 1
      : groups.reduce(
          (peak, [, group]) =>
            Math.max(
              peak,
              measure(group, k, s.unit).value ?? 0,
              ...grouped(group, (r) => dimValue(r, "mode")).map(
                ([, list]) => measure(list, k, s.unit).value ?? 0,
              ),
            ),
          1,
        );
  return (
    <section className="panel ia-panel">
      <header>
        <div className="ia-inline">
          <h3>{map ? "地图" : "模式"} × 规则</h3>
          <span className="matrixInfo">
            <button
              type="button"
              aria-label="矩阵说明"
              aria-describedby="matrix-help"
              onPointerEnter={() => setHideHelp(false)}
              onFocus={() => setHideHelp(false)}
              onClick={(e) => {
                setHideHelp(false);
                e.currentTarget.focus();
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setHideHelp(true);
              }}
            >
              <Info size={17} />
            </button>
            <span id="matrix-help" role="tooltip" hidden={hideHelp}>
              点样本数打开对局，点指标核对口径。
              {k === "win"
                ? "胜率高于 50% 显示绿色，低于 50% 显示红色。偏离越多，颜色越深。少于 5 局时减淡。"
                : k === "deaths"
                  ? "色深按当前最大值计算，少于 5 局不着色。"
                  : "KO 占比越高，颜色越深。少于 5 局不着色。"}
            </span>
          </span>
        </div>
        <div className="ia-inline">
          <button
            className="btn"
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
          >
            <SlidersHorizontal size={15} />
            显示规则
          </button>
          {map ? (
            <select
              aria-label="矩阵指标"
              value={k}
              onChange={(e) => change({ matrix: e.target.value as Key })}
            >
              {(["win", "ko", "deaths"] as Key[]).map((key) => (
                <option key={key} value={key}>
                  {metricName(key, s.unit)}
                </option>
              ))}
            </select>
          ) : (
            <span className="muted">胜率与胜负数</span>
          )}
        </div>
      </header>
      {editing && (
        <div className="ruleSettings">
          <div className="row wrap">
            <small className="muted">
              单击切换，长按拖动排序。仅影响分析页，「全部」仍统计所有规则。
            </small>
            <button
              className="btn"
              onClick={() =>
                update((d) => {
                  delete d.prefs.ruleOrder;
                  delete d.prefs.hiddenRules;
                })
              }
            >
              恢复默认
            </button>
          </div>
          <OrderOptions
            items={rules}
            label={modeName}
            hidden={rules.filter((k) => !cols.includes(k))}
            onChange={(order, hidden) =>
              update((d) => {
                d.prefs.ruleOrder = order;
                d.prefs.hiddenRules = hidden;
              })
            }
          />
        </div>
      )}
      <div className="ia-scroll">
        <table className="ia-grid">
          <thead>
            <tr>
              <th>{map ? "地图" : "模式"}</th>
              <th>全部</th>
              {cols.map((key) => (
                <th key={key}>
                  <RuleIcon mode={key} />
                  {modeName(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map(([key, list]) => {
              const cells = new Map(
                ruleStats(list, cols).map((stat) => [stat.rule, stat]),
              );
              return (
                <tr key={key}>
                  <td>
                    <Open rows={list} label={fieldName(field, key)}>
                      {map && (
                        <StagePhoto b={list[0]} className="matrixPhoto" />
                      )}
                      {fieldName(field, key)}
                    </Open>
                  </td>
                  {[null, ...cols].map((c) => {
                    const stat = c == null ? undefined : cells.get(c);
                    const bucket = stat ? stat.rows : list;
                    if (!bucket.length) return <td key={c}>—</td>;
                    const m =
                      k === "win" && stat
                        ? stat.win
                        : measure(bucket, k, s.unit);
                    const shade =
                      m.value == null || m.used.length < 5
                        ? 0
                        : Math.min(
                            0.22,
                            (0.22 * m.value) / (m.pct ? 100 : maxDeath),
                          );
                    return (
                      <td
                        key={c ?? "total"}
                        style={
                          k === "win"
                            ? winStyle(m)
                            : {
                                backgroundColor: `color-mix(in srgb, var(--accent) ${shade * 100}%, transparent)`,
                              }
                        }
                      >
                        <Value m={m} />
                        <br />
                        <Open
                          rows={bucket}
                          label={
                            fieldName(field, key) +
                            (c ? " · " + modeName(c) : "")
                          }
                        >
                          {map
                            ? bucket.length + " 局"
                            : winLoss(bucket) + " · " + bucket.length + " 局"}
                        </Open>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h4>各规则的结果与表现</h4>
      <div className="ia-scroll">
        <table>
          <thead>
            <tr>
              <th>规则</th>
              <th>场数</th>
              <th>KO 胜</th>
              <th>KO 负</th>
              <th>非 KO</th>
              <th>未知或不适用</th>
              <th>场均局时</th>
              <th>{s.unit}阵亡</th>
            </tr>
          </thead>
          <tbody>
            {stats.map(({ rule: mode, rows: list }) => (
              <tr key={mode}>
                <td>{modeName(mode)}</td>
                <td>
                  <Open rows={list} label={modeName(mode)} />
                </td>
                {["KO 胜", "KO 负", "非 KO", "未知或不适用"].map((label, i) => (
                  <td key={label}>
                    <Open
                      rows={list.filter((b) =>
                        !knowsKO(b)
                          ? i === 3
                          : !b.ko
                            ? i === 2
                            : b.result === "win"
                              ? i === 0
                              : i === 1,
                      )}
                      label={modeName(mode) + " · " + label}
                    />
                  </td>
                ))}
                <td>
                  <Value m={measure(list, "duration")} />
                </td>
                <td>
                  <Value m={measure(list, "deaths", s.unit)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function Weapons() {
  const {
    props: { rows, detail },
    s,
    change,
  } = useUI();
  const groupedWeapons = grouped(rows, (r) => dimValue(r, "weapon"));
  const known = rows.filter((b) => !!b.weapon && b.weapon !== "未知");
  const current =
    groupedWeapons.find(([name]) => s.weapon === name) ?? groupedWeapons[0];
  const ordered = current[1].filter((r) => dateKey(r.time)).sort(byTime);
  return (
    <>
      <section className="panel ia-panel">
        <header className="armory">
          <h3>武器使用情况</h3>
          <span className="muted">
            武器已知 {known.length} / {rows.length} 局 · 数据单位为{s.unit}
          </span>
        </header>
        <div className="ia-scroll">
          <table>
            <thead>
              <tr>
                <th>武器</th>
                <th>使用占比</th>
                <th>对局</th>
                <th>胜率</th>
                {performanceKeys.map((k) => (
                  <th key={k}>{names[k]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groupedWeapons.map(([name, list]) => {
                const share =
                  known.length && list[0].weapon && name !== "未知"
                    ? (100 * list.length) / known.length
                    : null;
                return (
                  <tr
                    key={name}
                    className={current[0] === name ? "ia-active" : ""}
                  >
                    <td>
                      <button
                        className="ia-link"
                        aria-pressed={current[0] === name}
                        onClick={() => change({ weapon: name })}
                      >
                        <WeaponSticker name={list[0].weapon} inline />
                        {name}
                      </button>
                    </td>
                    <td>
                      {share != null ? (
                        <button
                          className="ia-link ia-share"
                          title={list.length + " / " + known.length + " 局"}
                          onClick={() => change({ weapon: name })}
                        >
                          {share.toFixed(1)}%
                          <span style={{ width: share + "%" }} />
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <Open rows={list} label={name} />
                    </td>
                    <td>
                      <Value m={measure(list, "win")} />
                    </td>
                    {performanceKeys.map((k) => (
                      <td key={k}>
                        <Value m={measure(list, k, s.unit)} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel ia-panel">
        <header>
          <h3>
            {current[0]} · {winLoss(current[1])}
          </h3>
          {ordered.length > 0 && (
            <small>
              {dateKey(ordered[0].time)} 至 {dateKey(ordered.at(-1)?.time)}
            </small>
          )}
        </header>
        <h4>规则分布</h4>
        <Breakdown rows={current[1]} field="mode" />
        <h4>地图分布</h4>
        <Breakdown rows={current[1]} field="stage" />
        <h4>最近对局</h4>
        <div className="ia-breakdown">
          {ordered
            .slice(-6)
            .reverse()
            .map((b) => (
              <button
                key={b.id}
                className="ia-link"
                onClick={() => detail(b.id)}
              >
                {dateKey(b.time)} · {b.stage || "地图未知"}{" "}
                <b>{b.result === "win" ? "胜" : "负"}</b>
              </button>
            ))}
        </div>
      </section>
    </>
  );
}

function Scores() {
  const {
    props: { rows, detail },
    s,
    change,
    visibleRules,
  } = useUI();
  const groups = ruleStats(rows, visibleRules);
  const { rule: mode, rows: items } =
    groups.find((g) => g.rule === s.rule) ??
    groups.find((g) => g.rows.length) ??
    groups[0];
  const list = [...items].sort(
    (a, b) =>
      (b.time ?? -Infinity) - (a.time ?? -Infinity) || a.id.localeCompare(b.id),
  );
  const maxPage = Math.max(0, Math.ceil(list.length / 30) - 1),
    page = Math.min(maxPage, s.page);
  const turf = mode === "nawabari";
  const known = list.filter(knowsKO);
  const ko = known.filter((b) => b.ko);
  const non = known.filter((b) => !b.ko);
  const winRows = list.filter((b) => b.result === "win");
  return (
    <section className="panel ia-panel">
      <header>
        <h3>终局比分</h3>
        <select
          aria-label="终局规则"
          value={mode}
          onChange={(e) => change({ rule: e.target.value, page: 0 })}
        >
          {groups.map(({ rule: k, rows: g }) => (
            <option key={k} value={k}>
              {modeName(k)} · {g.length} 局
            </option>
          ))}
        </select>
      </header>
      <div className="ia-stats">
        <div>
          <span>战绩</span>
          <Open rows={list} label={modeName(mode)}>
            {winLoss(list)}
          </Open>
        </div>
        <div>
          <span>场均局时</span>
          <Value m={measure(list, "duration")} />
        </div>
        {turf ? (
          <div>
            <span>个人{s.unit}涂地量</span>
            <Value m={measure(list, "ink", s.unit)} />
          </div>
        ) : (
          <>
            <div>
              <span>KO 局中胜率</span>
              <Value m={measure(ko, "win")} />
            </div>
            <div>
              <span>非 KO 局中胜率</span>
              <Value m={measure(non, "win")} />
            </div>
            <div>
              <span>胜局中 KO 占比</span>
              <Value m={measure(winRows, "ko")} />
            </div>
          </>
        )}
      </div>
      <h4>局时分布</h4>
      <div className="ia-breakdown">
        {[
          "不足 2 分钟",
          "2 至不足 3 分钟",
          "3 至不足 5 分钟",
          "5 分钟及以上",
          "未记录",
        ].map((label, i) => {
          const bucket = list.filter((b) => {
            const t = b.duration ?? 0;
            return (
              i === (t <= 0 ? 4 : t < 120 ? 0 : t < 180 ? 1 : t < 300 ? 2 : 3)
            );
          });
          return (
            <Open rows={bucket} label={label} key={label}>
              {label} <b>{bucket.length} 局</b>
            </Open>
          );
        })}
      </div>
      <p className="muted">
        {turf
          ? "占比差为我方减对方，以百分点计。个人涂地量单独列出。"
          : "两队终局数值按来源原样显示，不从缺失比分推断 KO。"}
      </p>
      <div className="ia-scroll">
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>地图</th>
              <th>结果</th>
              <th>我方</th>
              <th>对方</th>
              <th>{turf ? "占比差" : "结束方式"}</th>
              <th>局时</th>
              <th>{turf ? "个人涂地" : "版本"}</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(page * 30, page * 30 + 30).map((r) => {
              const score = (v?: number) =>
                v == null ? "—" : v + (r.scoreUnit ?? "");
              return (
                <tr key={r.id}>
                  <td>
                    <button className="ia-link" onClick={() => detail(r.id)}>
                      {dateKey(r.time) || "未知日期"}{" "}
                      {r.time != null
                        ? new Date(r.time).toTimeString().slice(0, 5)
                        : ""}
                    </button>
                  </td>
                  <td>{r.stage || "未知"}</td>
                  <td>{r.result === "win" ? "胜" : "负"}</td>
                  <td>{score(r.ours)}</td>
                  <td>{score(r.theirs)}</td>
                  <td>
                    {turf
                      ? r.scoreUnit === "%" &&
                        r.ours != null &&
                        r.theirs != null
                        ? (r.ours - r.theirs).toFixed(1)
                        : "—"
                      : dimValue(r, "ko")}
                  </td>
                  <td>{duration(r.duration)}</td>
                  <td>{turf ? (r.ink ?? "—") : r.version || "未知"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <footer>
        <Pager page={page} max={maxPage} set={(n) => change({ page: n })} />
      </footer>
    </section>
  );
}

const dimLabels: Record<Dim, string> = {
  lobby: "模式",
  mode: "规则",
  version: "版本",
  stage: "地图",
  weapon: "武器",
  result: "胜负",
  ko: "结束方式",
};
function fieldName(field: Dim, value: string) {
  return field === "mode"
    ? modeName(value)
    : field === "lobby"
      ? lobbyName(value)
      : value;
}
function cloneScope(rows: Battle[]): Side {
  return { ids: rows.map((r) => r.id), scope: {} };
}
const compose = [
  "mode",
  "lobby",
  "version",
  "stage",
  "weapon",
  "result",
  "ko",
] as const;

function Compare() {
  const {
    s,
    props: { profile, rows },
    change,
  } = useUI();
  const pair = s.pair;
  const patch = (p: Partial<Pair>) => change({ pair: { ...pair, ...p } });
  const eligible = useMemo(
    () => profile.battles.filter(isValid),
    [profile.battles],
  );
  const read = (side: Side) => {
    if (side.ids === undefined) return rows;
    const set = new Set(side.ids);
    return eligible.filter((r) => set.has(r.id));
  };
  const bases = { a: read(pair.a), b: read(pair.b) };
  const allA = scoped(bases.a, pair.a.scope),
    allB = scoped(bases.b, pair.b.scope);
  const { both, onlyA, onlyB } = intersection(allA, allB);
  const a = pair.disjoint ? onlyA : allA,
    b = pair.disjoint ? onlyB : allB;
  function select(key: "a" | "b", field: keyof Scope, value: string) {
    const other = key === "a" ? "b" : "a";
    const updated = {
      ...pair,
      [key]: { ...pair[key], scope: { ...pair[key].scope, [field]: value } },
    };
    if (pair.locks.includes(field as Dim))
      updated[other] = {
        ...pair[other],
        scope: { ...pair[other].scope, [field]: value },
      };
    patch(updated);
  }
  function toggle(field: Dim) {
    if (pair.locks.includes(field))
      patch({ locks: pair.locks.filter((d) => d !== field) });
    else
      patch({
        locks: [...pair.locks, field],
        b: {
          ...pair.b,
          scope: { ...pair.b.scope, [field]: pair.a.scope[field] },
        },
      });
  }
  const timed = rows.filter((b) => dateKey(b.time)).sort(byTime);
  const count = Math.min(10, Math.floor(timed.length / 2));
  function byCount() {
    patch({
      ...freshPair(),
      a: cloneScope(timed.slice(-count)),
      b: cloneScope(timed.slice(-2 * count, -count)),
    });
  }
  function previousWeek() {
    const date = new Date(timed.at(-1)!.time!);
    const day = (n: number) =>
      dateKey(
        +new Date(date.getFullYear(), date.getMonth(), date.getDate() - n),
      );
    patch({
      ...freshPair(),
      a: { scope: { from: day(6), to: day(0) } },
      b: { scope: { from: day(13), to: day(7) } },
    });
  }
  const options = (field: Dim) =>
    filterOptions(
      field,
      [
        ...new Set(
          [...bases.a, ...bases.b]
            .map((b) => dimValue(b, field))
            .concat([pair.a.scope[field] || "", pair.b.scope[field] || ""]),
        ),
      ]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "zh")),
    );
  return (
    <>
      <section className="panel ia-panel">
        <header>
          <h3>对比范围</h3>
          <div className="ia-inline">
            <button className="btn" disabled={!count} onClick={byCount}>
              最近 {count || "N"} 局与前 {count || "N"} 局
            </button>
            <button
              className="btn"
              disabled={!timed.length}
              onClick={previousWeek}
            >
              最近 7 日与前 7 日
            </button>
            <button className="btn" onClick={() => patch({ b: pair.a })}>
              <Copy size={14} />
              复制 A 到 B
            </button>
            <button className="btn" onClick={() => patch(freshPair())}>
              重置
            </button>
          </div>
        </header>
        <p className="muted">
          时间快捷项从当前范围的最后一局回推。锁定时两侧筛选值同步，重新锁定按 A
          的值对齐。选择“不限”仍保留各自的原始范围。
        </p>
        <div className="ia-pair">
          <div>起点</div>
          {(["a", "b"] as const).map((k) => (
            <div key={k} className="ia-origin">
              <b>
                {k.toUpperCase()} · {pair[k].ids ? "已选记录" : "当前范围"}
              </b>
              <small>可用 {bases[k].length} 局</small>
              {pair[k].ids && (
                <button
                  className="ia-link"
                  onClick={() => patch({ [k]: { scope: pair[k].scope } })}
                >
                  改为当前范围
                </button>
              )}
            </div>
          ))}
          <div>日期</div>
          {(["a", "b"] as const).map((k) => (
            <div key={k} className="ia-dates">
              {(["from", "to"] as const).map((f) => (
                <input
                  type="date"
                  key={f}
                  aria-label={
                    k.toUpperCase() + (f === "from" ? "开始日期" : "结束日期")
                  }
                  value={pair[k].scope[f] ?? ""}
                  onChange={(e) => select(k, f, e.target.value)}
                />
              ))}
            </div>
          ))}
          {dimensions.map((field) => {
            const locked = pair.locks.includes(field);
            const opts = options(field);
            return (
              <div className="ia-field" key={field}>
                <button
                  className="ia-lock"
                  title={locked ? "解除同步" : "同步两边条件"}
                  aria-label={dimLabels[field] + "锁定"}
                  aria-pressed={locked}
                  onClick={() => toggle(field)}
                >
                  {locked ? (
                    <LockKeyhole size={14} />
                  ) : (
                    <LockKeyholeOpen size={14} />
                  )}
                  {dimLabels[field]}
                </button>
                {(["a", "b"] as const).map((k) => (
                  <select
                    key={k}
                    aria-label={k.toUpperCase() + dimLabels[field]}
                    value={pair[k].scope[field] ?? ""}
                    onChange={(e) => select(k, field, e.target.value)}
                  >
                    <option value="">不限</option>
                    {opts.map((opt) => (
                      <option key={opt} value={opt}>
                        {fieldName(field, opt)}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
            );
          })}
        </div>
        <footer>
          <Open rows={onlyA} label="仅 A">
            仅 A · {onlyA.length}
          </Open>
          <Open rows={onlyB} label="仅 B">
            仅 B · {onlyB.length}
          </Open>
          <Open rows={both} label="两组交集">
            重合 · {both.length}
          </Open>
          <label className="ia-inline">
            <input
              type="checkbox"
              checked={pair.disjoint}
              onChange={(e) => patch({ disjoint: e.target.checked })}
            />
            两侧同时排除重合局
          </label>
        </footer>
      </section>
      <section className="panel ia-panel">
        <header>
          <h3>指标差异</h3>
          <span className="muted">按未舍入值计算 A − B · 点击数字查看分母</span>
        </header>
        {!a.length || !b.length ? (
          <p role="status">
            {!a.length ? "A " : ""}
            {!b.length ? "B " : ""}
            组无样本。请核对日期、已选记录、同步条件及去重设置。
          </p>
        ) : Math.min(a.length, b.length) < 5 ? (
          <p className="muted">至少一组不足 5 局，请谨慎比较。</p>
        ) : null}
        <div className="ia-scroll">
          <table>
            <thead>
              <tr>
                <th>指标</th>
                <th>
                  <Open label="对照 A" rows={a}>
                    A · {a.length} 局
                  </Open>
                </th>
                <th>
                  <Open label="对照 B" rows={b}>
                    B · {b.length} 局
                  </Open>
                </th>
                <th>差值</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => {
                const left = measure(a, k, s.unit),
                  right = measure(b, k, s.unit);
                return (
                  <tr key={k}>
                    <td>{left.label}</td>
                    <td>
                      <Value m={left} showN />
                    </td>
                    <td>
                      <Value m={right} showN />
                    </td>
                    <td>{gap(left, right)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <details>
          <summary>检查两组构成</summary>
          <div className="ia-side-details">
            {[a, b].map((side, i) => (
              <div key={i}>
                <h4>
                  {i === 0 ? "A" : "B"} · {winLoss(side)}
                </h4>
                {compose.map((field) => (
                  <div key={field}>
                    <h4>{dimLabels[field]}</h4>
                    <Breakdown field={field} rows={side} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </details>
      </section>
    </>
  );
}

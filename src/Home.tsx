import {
  StageGallery,
  Moment,
  stageLabel,
  type StageView,
} from "./StageGallery";
import { RuleIcon } from "./RuleIcon";
import { InkArt } from "./InkArt";
import { BattleSeries, PerformancePlot } from "./HomeSeries";
import { pickRandomInks } from "./inkPool";
import { StatSticker, WeaponSticker } from "./Stickers";
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  X,
  Timer,
  ArrowRight,
  Star,
  ArrowUpRight,
  ChevronRight,
  ChartNoAxesCombined,
} from "lucide-react";
import { day, clock, duration, modeName } from "./labels";
import type { Actions, Battle } from "./model";
import {
  measure,
  grouped,
  wins,
  knowsKO,
  performanceKeys,
  names,
  wilson,
} from "./metrics";
import { mediaStatus } from "./mediaCore";
import { coopRuleName, coopSummary } from "./coopImport";
import {
  CoopBossIcon,
  CoopRuleIcon,
  CoopStageIcon,
  EggIcon,
  HazardMaxIcon,
  SalmometerIcon,
  ScaleIcon,
  TideIcon,
} from "./GameIcons";
import "./coop.css";
import "./home.css";

export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Close before detaching the dialog so the browser can restore its opener.
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    d.querySelector<HTMLInputElement>("[data-search-input]")?.select();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={"sheet " + (wide ? "wide" : "")}
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <div className="row between sheetTitle">
          <h2>{title}</h2>
          <button aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <div className="sheetBody">{children}</div>
      </div>
    </dialog>
  );
}
export function Result({ b }: { b: Battle }) {
  return (
    <span
      className={"outcome " + b.result}
      role="img"
      aria-label={
        b.result === "win" ? "胜" : b.result === "lose" ? "负" : "未定"
      }
    >
      {b.result === "win" ? "WIN!" : b.result === "lose" ? "LOSE..." : "—"}
    </span>
  );
}
export function Fav({
  a,
  b,
  context,
}: {
  a: Actions;
  b: Battle;
  context?: string;
}) {
  return (
    <button
      title={b.favorite ? "取消收藏" : "收藏"}
      aria-label={context ? "收藏 " + context : undefined}
      aria-pressed={context ? !!b.favorite : undefined}
      className={b.favorite ? "gold" : ""}
      onClick={() =>
        a.update((p) => {
          const t = p.battles.find((x) => x.id === b.id)!;
          t.favorite = !t.favorite;
        })
      }
    >
      <Star size={16} fill={b.favorite ? "currentColor" : "none"} />
    </button>
  );
}
const shortName = { ...names, specials: "特殊", ink: "涂地" };

function Recent({
  a,
  list,
  label,
}: {
  a: Actions;
  list: Battle[];
  label: string;
}) {
  return (
    <div className="homeTable">
      <table className="recent" aria-label={label}>
        <thead>
          <tr>
            {["结果", "时间", "规则 / 场地", "武器", "局时"].map((t) => (
              <th key={t} scope="col">
                {t}
              </th>
            ))}
            {performanceKeys.map((k, index) => (
              <th key={k} scope="col" className="recentValue" title={names[k]}>
                <StatSticker index={index} />
                <span>{shortName[k]}</span>
              </th>
            ))}
            <th scope="col">收藏</th>
          </tr>
        </thead>
        <tbody>
          {list.map((b) => {
            const time = b.time
              ? day(b.time).slice(5) + " " + clock(b.time)
              : "时间待补";
            const place = modeName(b.mode) + " · " + stageLabel(b);
            return (
              <tr key={b.id}>
                <td className="recentResult">
                  <Result b={b} />
                </td>
                <td className="recentTime">{time}</td>
                <td className="recentPlace">
                  <button
                    className="deepLink"
                    onClick={() => a.detail(b.id)}
                    aria-haspopup="dialog"
                    aria-label={place + "，" + time + "，查看对局"}
                  >
                    <RuleIcon mode={b.mode} />
                    <span>
                      {modeName(b.mode)}
                      <span className="stageSeparator"> · </span>
                      <span className="recentStage">{stageLabel(b)}</span>
                    </span>
                  </button>
                </td>
                <td className="recentWeapon">
                  <span className="weaponName">
                    <WeaponSticker name={b.weapon} inline />
                    <span>{b.weapon || "—"}</span>
                  </span>
                </td>
                <td className="recentLength">
                  <Timer size={12} aria-hidden="true" />
                  {duration(b.duration)}
                </td>
                {performanceKeys.map((k) => (
                  <td key={k} className="recentValue">
                    <span className="compactLabel" aria-hidden="true">
                      {shortName[k]}
                    </span>
                    {b[k] == null ? "—" : b[k] + (k === "ink" ? "p" : "")}
                  </td>
                ))}
                <td className="recentFav">
                  <Fav a={a} b={b} context={time + " · " + stageLabel(b)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const endings = [
  "全部",
  "KO 胜",
  "KO 负",
  "非 KO 胜",
  "非 KO 负",
  "未知 / 不适用",
];

function RuleSummary({ a: { rows, drill } }: { a: Actions }) {
  return (
    <section className="panel full ruleSummary">
      <div className="row between wrap">
        <h2>规则与结束方式</h2>
        <span className="muted">选择数字查看对局</span>
      </div>
      <div className="homeTable">
        <table aria-label="规则与结束方式">
          <thead>
            <tr>
              <th scope="col">规则</th>
              {endings.map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grouped(rows, (b) => b.mode).map(([key, list]) => (
              <tr key={key}>
                <th scope="row">
                  <span aria-hidden="true">
                    <RuleIcon mode={key} />
                  </span>
                  {modeName(key)}
                </th>
                {[
                  list,
                  ...[true, false].flatMap((ko) =>
                    ["win", "lose"].map((r) =>
                      list.filter(
                        (b) => knowsKO(b) && b.ko === ko && b.result === r,
                      ),
                    ),
                  ),
                  list.filter((b) => !knowsKO(b)),
                ].map((matches, i) => {
                  const label = modeName(key) + " · " + endings[i];
                  return (
                    <td key={label}>
                      <span className="compactLabel" aria-hidden="true">
                        {endings[i]}
                      </span>
                      {matches.length ? (
                        <button
                          className="deepLink"
                          aria-label={label + " · " + matches.length + " 局"}
                          onClick={() => drill(matches, label)}
                        >
                          {matches.length}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Home({
  a,
  masked,
  stageView,
  changeStage,
  openCoop,
}: {
  a: Actions;
  masked?: boolean;
  stageView: StageView;
  changeStage: (v: StageView) => void;
  openCoop?: () => void;
}) {
  const [hoverId, hoverMatch] = useState<string>();
  const [focusId, focusMatch] = useState<string>();
  const [ink] = useState(() => pickRandomInks(1)[0]);
  const { rows, drill, detail, profile } = a;
  const w = wins(rows),
    pct = ((w * 100) / rows.length).toFixed(1);
  const [select, setSelect] =
    useState<(typeof performanceKeys)[number]>("kills");
  const [inspect, setInspect] = useState(false);
  const chart = rows.slice(0, 30).reverse();
  // A pointer crossing the timeline must not page a focused bar out of the DOM.
  const peek = chart.find((b) => b.id === (focusId ?? hoverId));
  const series = { battles: chart, peek, focusMatch, hoverMatch, open: detail };
  const linked = profile.media.filter((m) => m.kind === "video");
  const links = linked.flatMap((m) => m.links.map((l) => ({ ...l, m })));
  const groups = [
    ["关联录像", links],
    [
      "本次可播放",
      links.filter((l) => mediaStatus(profile.id, l.m.id) === "ready"),
    ],
    ["已校时", links.filter((l) => l.offset != null)],
    [
      "含标记",
      links.filter((l) =>
        l.m.marks.some(
          (k) => k.time >= l.start && k.time < (l.end ?? Infinity),
        ),
      ),
    ],
  ] as const;
  const hidden = Array.isArray(profile.prefs.hidden)
    ? profile.prefs.hidden
    : [];
  const showChart = !hidden.includes("chart");
  const alltime = rows.reduce((s, b) => s + (b.duration || 0), 0);
  return (
    <div className="homeGrid">
      <section
        className="hero"
        aria-label="对战战绩"
        style={
          ink
            ? ({
                "--home-ink": ink.cssUrl,
                "--home-twist": ink.rot,
                "--home-flip": ink.flipX,
              } as CSSProperties)
            : undefined
        }
      >
        {peek ? <Moment b={peek} /> : <InkArt className="poster" />}
        <svg
          className="heroArt"
          viewBox="0 0 640 300"
          preserveAspectRatio="xMaxYMid slice"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id="dots"
              width="9"
              height="9"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="4" cy="4" r="1.7" fill="white" opacity=".23" />
            </pattern>
          </defs>
          <path
            fill="#4630b9"
            d="M180 340Q560 60 378 106T270 54L570 -80H700V340Z"
          />
          <path
            d="M420 -60Q330 10 470 23T458 90T520 134T574 210T700 200V-50"
            fill="#9987ff"
          />
          <path fill="url(#dots)" d="M290 0H650V300H160Z" />
          <path
            fill="#aff5e7"
            d="M620 -30C510 5 461 69 535 54S527 88 553 107S610 102 600 135S695 220 690 58V-30Z"
          />
          <circle cx="511" cy="81" r="7" fill="#aff5e7" />
          <circle cx="578" cy="144" r="11" fill="#aff5e7" />
        </svg>
        <div className="heroHead">
          <div>
            <h2 className="heroTag">
              <span>
                {masked ? "已筛选结果" : "胜率 · " + rows.length + " 局"}
              </span>
            </h2>
            <button
              className="winBig"
              onClick={() => setInspect(true)}
              aria-label={
                (masked
                  ? rows.length + " 局"
                  : "胜率 " + parseFloat(pct) + "%") + "，查看统计口径"
              }
              aria-haspopup="dialog"
              title="查看统计口径"
            >
              {masked ? rows.length : parseFloat(pct)}
              <small>{masked ? " 局" : "%"}</small>
            </button>
          </div>
          <div className="breakdown">
            <div>
              <button
                disabled={!w}
                onClick={() =>
                  drill(
                    rows.filter((b) => b.result === "win"),
                    "胜局",
                  )
                }
              >
                {w} 胜
              </button>
              <i>/</i>
              <button
                disabled={w === rows.length}
                onClick={() =>
                  drill(
                    rows.filter((b) => b.result === "lose"),
                    "败局",
                  )
                }
              >
                {rows.length - w} 负
              </button>
            </div>
            {!masked && (
              <span className="ratioTrack" aria-hidden="true">
                <i style={{ width: pct + "%" }} />
                {w > 0 && w < rows.length && <b style={{ left: pct + "%" }} />}
              </span>
            )}
            <button aria-haspopup="dialog" onClick={() => setInspect(true)}>
              <Timer size={15} /> 对战时长 {alltime ? duration(alltime) : "—"}
            </button>
          </div>
          <button
            className="sourceBtn"
            aria-haspopup="dialog"
            onClick={() => setInspect(true)}
          >
            统计口径 <ArrowUpRight size={14} />
          </button>
        </div>
        <BattleSeries {...series} />
        <div className="row between timelineCaption">
          <span className="timeRange">
            {rows.length > 30 ? "最近 30 局" : "逐局结果"}
            <span>
              {chart[0].time && chart.at(-1)?.time && chart.length > 1 ? (
                day(chart[0].time) === day(chart.at(-1)?.time) ? (
                  <>
                    {clock(chart[0].time)} <ArrowRight size={14} />{" "}
                    {clock(chart.at(-1)?.time)}
                  </>
                ) : (
                  <>
                    {day(chart[0].time).slice(5)} <ArrowRight size={14} />{" "}
                    {day(chart.at(-1)?.time).slice(5)}
                  </>
                )
              ) : (
                "从早到晚"
              )}
            </span>
          </span>
          <button onClick={() => drill(rows, "当前范围")}>
            查看 {rows.length} 局 <ChevronRight size={15} />
          </button>
        </div>
      </section>
      <div
        className="panel totals"
        role="group"
        aria-label={
          showChart
            ? "每分钟表现，选择逐局图表指标"
            : "每分钟表现，查看统计口径"
        }
      >
        {performanceKeys.map((k, index) => {
          const m = measure(rows, k);
          return (
            <button
              key={k}
              title={m.calculation + " · " + m.used.length + " 局"}
              aria-label={m.label + " " + m.text}
              aria-pressed={showChart ? select === k : undefined}
              aria-controls={showChart ? "home-performance" : undefined}
              aria-haspopup={showChart ? undefined : "dialog"}
              className={showChart && select === k ? "chosen" : ""}
              onClick={() => {
                setSelect(k);
                if (!showChart) setInspect(true);
              }}
            >
              <StatSticker index={index} />
              <span>
                {shortName[k]}
                <span className="perMinute">/分</span>
              </span>
              <strong>{m.text}</strong>
            </button>
          );
        })}
      </div>
      {showChart && (
        <section id="home-performance" className="panel chartPanel">
          <PerformancePlot
            key={chart[0].id + ":" + chart.at(-1)!.id}
            {...series}
            metric={select}
          />
          <div className="plotActions">
            <button className="textBtn" onClick={() => a.goto("analysis")}>
              专题分析 <ChartNoAxesCombined size={16} />
            </button>
            <details>
              <summary>逐局数据表</summary>
              <Recent a={a} list={chart} label="逐局数据表" />
            </details>
          </div>
        </section>
      )}
      {!hidden.includes("weapons") && (
        <section className="panel weaponPanel">
          <h2>常用武器</h2>
          {grouped(rows, (b) => b.weapon || "未知")
            .slice(0, 5)
            .map(([k, list]) => (
              <button
                key={k}
                className="weaponItem"
                onClick={() => drill(list, "武器 · " + k)}
              >
                <span className="row between">
                  <b>
                    <WeaponSticker name={k} />
                    {k}
                  </b>
                  <span>{list.length} 局</span>
                </span>
                <span className="gauge">
                  <i
                    style={{ width: (wins(list) * 100) / rows.length + "%" }}
                  />
                  <i
                    style={{
                      width:
                        ((list.length - wins(list)) * 100) / rows.length + "%",
                    }}
                  />
                </span>
                <span className="muted">
                  {wins(list)} 胜 {list.length - wins(list)} 负
                </span>
              </button>
            ))}
        </section>
      )}
      {!hidden.includes("maps") && (
        <StageGallery
          a={a}
          view={stageView}
          change={changeStage}
          peek={peek}
          masked={masked}
        />
      )}
      <section className="panel full recentPanel">
        <div className="row between">
          <h2>最近对局</h2>
          <button className="textBtn" onClick={() => drill(rows, "当前范围")}>
            全部对局 <ChevronRight size={16} />
          </button>
        </div>
        <Recent a={a} list={rows.slice(0, 5)} label="最近对局" />
      </section>
      <RuleSummary a={a} />
      {!hidden.includes("coverage") && (
        <section className="panel full recordingCoverage">
          <h2>录像覆盖</h2>
          <div className="row wrap">
            {groups.map(([label, g]) => {
              const ids = new Set(g.map((l) => l.battleId)),
                list = rows.filter((b) => ids.has(b.id));
              return (
                <button
                  key={label}
                  className="btn"
                  disabled={!list.length}
                  onClick={() => drill(list, label)}
                >
                  {label}{" "}
                  <b>
                    {list.length} / {rows.length}
                  </b>
                </button>
              );
            })}
            <button
              className="textBtn"
              onClick={() =>
                drill(
                  rows.filter((b) => !links.some((l) => l.battleId === b.id)),
                  "无录像",
                )
              }
            >
              查看未关联对局
            </button>
          </div>
        </section>
      )}
      {(profile.coops?.length ?? 0) > 0 && (() => {
        const coops = profile.coops!;
        const cs = coopSummary(coops);
        const latest = [...coops].sort(
          (x, y) => (y.time || 0) - (x.time || 0),
        )[0];
        const totalScales =
          cs.scales.gold + cs.scales.silver + cs.scales.bronze;
        return (
          <section className="panel full coopCard">
            <div className="row between wrap">
              <h2>
                <CoopRuleIcon rule="regular" size={18} />
                打工近况
              </h2>
              <button className="textBtn" onClick={() => openCoop?.()}>
                查看打工记录 <ChevronRight size={16} />
              </button>
            </div>
            <div className="coopCardStats">
              <div className="coopCardItem">
                <span className="coopCardLabel">
                  <CoopRuleIcon rule="regular" size={14} />
                  打工次数
                </span>
                <strong>{cs.total}</strong>
                <small>{cs.cleared} 场通关</small>
              </div>
              <div className="coopCardItem">
                <span className="coopCardLabel">
                  <TideIcon tide="normal" size={14} />
                  通关率
                </span>
                <strong>{(cs.clearRate * 100).toFixed(1)}%</strong>
                <small>
                  {cs.cleared} / {cs.total}
                </small>
              </div>
              <div className="coopCardItem">
                <span className="coopCardLabel">
                  <EggIcon kind="golden" size={14} />
                  平均金鲑鱼卵
                </span>
                <strong>{cs.avgGolden.toFixed(1)}</strong>
                <small>最高 {cs.maxGolden}</small>
              </div>
              <div className="coopCardItem">
                <span className="coopCardLabel">
                  <SalmometerIcon size={14} />
                  击退头目鲑鱼
                </span>
                <strong>
                  {cs.kingDefeated} / {cs.kingSeen}
                </strong>
                <small>
                  {cs.kingSeen ? `遇敌 ${cs.kingSeen} 次` : "暂无遇敌"}
                </small>
              </div>
              <div className="coopCardItem">
                <span className="coopCardLabel">
                  <ScaleIcon kind="gold" size={14} />
                  鳞片
                </span>
                <strong>
                  <span className="coopScales">
                    <span className="coopScaleItem" title="铜鳞片">
                      <ScaleIcon kind="bronze" size={15} />
                      {cs.scales.bronze}
                    </span>
                    <span className="coopScaleItem" title="银鳞片">
                      <ScaleIcon kind="silver" size={15} />
                      {cs.scales.silver}
                    </span>
                    <span className="coopScaleItem" title="金鳞片">
                      <ScaleIcon kind="gold" size={15} />
                      {cs.scales.gold}
                    </span>
                  </span>
                </strong>
                <small>共 {totalScales} 枚</small>
              </div>
            </div>
            <button
              type="button"
              className="coopLatestBar"
              onClick={() => openCoop?.()}
            >
              <span className="coopLatestLeft">
                <span className="coopLatestLabel">最近一场</span>
                <span
                  className={"coopStatus " + (latest.cleared ? "clear" : "fail")}
                >
                  {latest.cleared
                    ? "通关"
                    : latest.clearedWaves != null
                      ? `WAVE ${latest.clearedWaves + 1} 失败`
                      : "失败"}
                </span>
                <b className="coopStage">
                  <CoopStageIcon stage={latest.stage} size={18} />
                  {latest.stage}
                </b>
                <span className={"coopRuleTag " + latest.rule}>
                  <CoopRuleIcon rule={latest.rule} size={14} />
                  {coopRuleName(latest.rule)}
                </span>
              </span>
              <span className="coopLatestRight">
                {latest.hazardLevel != null && (
                  <span className="coopMetric">
                    危险度{" "}
                    <b>
                      {Number.isInteger(latest.hazardLevel)
                        ? latest.hazardLevel
                        : latest.hazardLevel.toFixed(1)}
                      %
                    </b>
                    {latest.hazardLevel >= 200 && <HazardMaxIcon size={15} />}
                  </span>
                )}
                {latest.goldenEggs != null && (
                  <span className="coopMetric">
                    <EggIcon kind="golden" size={15} />
                    <span className="sr-only">金鲑鱼卵 </span>
                    <b>{latest.goldenEggs}</b>
                  </span>
                )}
                {latest.king && (
                  <span
                    className={
                      "coopKing" + (latest.kingDefeated ? " defeated" : "")
                    }
                  >
                    <span aria-hidden="true">
                      <CoopBossIcon name={latest.king} size={18} />
                    </span>
                    {latest.king}
                    {latest.kingDefeated ? " · 成功击倒！" : ""}
                  </span>
                )}
                {latest.time && (
                  <span className="coopTime">
                    {day(latest.time).slice(5)} {clock(latest.time)}
                  </span>
                )}
              </span>
            </button>
          </section>
        );
      })()}
      {inspect && (
        <Modal title="当前范围 · 指标口径" close={() => setInspect(false)}>
          <p>
            胜率 95% Wilson 区间　{wilson(w, rows.length)}。缺失数据逐项排除。
          </p>
          {(["win", "duration", "ko", ...performanceKeys] as const).map((k) => {
            const m = measure(rows, k);
            return (
              <div className="statRow" key={k}>
                <b>
                  {m.label} <strong>{m.text}</strong>
                </b>
                <span>{m.calculation}</span>
                <div className="row">
                  {[m.used, m.excluded].map((v, i) => (
                    <button
                      key={i}
                      className="textBtn"
                      disabled={!v.length}
                      aria-label={
                        m.label + (i ? "排除" : "纳入") + v.length + " 局"
                      }
                      onClick={() =>
                        drill(v, m.label + (i ? " · 缺失" : " · 有效"))
                      }
                    >
                      {i ? "排除" : "纳入"} {v.length}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </Modal>
      )}
    </div>
  );
}

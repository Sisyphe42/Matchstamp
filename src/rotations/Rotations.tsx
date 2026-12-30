import { useRef, useState } from "react";
import { CalendarClock, Download, Upload } from "lucide-react";
import { download } from "../core";
import { CoopRuleIcon, LobbyIcon } from "../GameIcons";
import { fresh } from "./cache";
import { canReadSchedule, scheduleCache } from "./client";
import { groups, phase, type Slot } from "./schedule";
import { modes, timeline, type Filter, type Period } from "./timeline";
import { useSchedule } from "./useSchedule";
import { RotationHistory, type HistoryProps } from "./RotationHistory";
import { RotationSlot, type Selection } from "./RotationSlot";
import { StageCard } from "./StageCard";
import { EventSchedule } from "./EventSchedule";
import { localTime, range, remaining, timeParts } from "./time";

const reasons = {
  limit: "来源限流",
  timeout: "读取超时",
  network: "暂时无法连接排班来源",
  invalid: "来源排班已过期、内容不完整或格式异常",
};

function Source({ data }: { data: ReturnType<typeof useSchedule> }) {
  const input = useRef<HTMLInputElement>(null);
  const { now, snapshot, busy, offline, retry, error } = data;
  const stale = snapshot && !fresh(snapshot, now);
  const updated = snapshot && new Date(snapshot.updated);
  const resume = retry > now ? localTime(retry) : "";
  return (
    <div className="rotationSource">
      <div className="row">
        <div className="row wrap">
          <span>Splatoon3.ink</span>
          {updated && (
            <span>
              更新于{" "}
              <time dateTime={updated.toISOString()}>
                {localTime(
                  updated.getTime(),
                  updated.getFullYear() !== new Date(now).getFullYear(),
                )}
              </time>{" "}
              · {stale ? "已过期" : "缓存有效"}
            </span>
          )}
          {canReadSchedule && resume && !error && !offline && (
            <span className="rotationNext">{resume} 后自动更新</span>
          )}
        </div>
        {canReadSchedule && snapshot && (
          <button
            className="rotationExport"
            aria-label="导出排班"
            title="保存为离线版可读取的排班文件"
            onClick={() =>
              download(
                "Matchstamp-schedules.json",
                JSON.stringify({ format: "Matchstamp-schedules-v1", snapshot }),
              )
            }
          >
            <Download size={15} />
            <span>导出排班</span>
          </button>
        )}
        {!canReadSchedule && (
          <>
            <input
              hidden
              ref={input}
              type="file"
              accept=".json,application/json"
              aria-label="排班文件"
              onChange={(event) => {
                const f = event.target.files?.[0];
                if (f) void data.restore(f);
                event.target.value = "";
              }}
            />
            <button className="btn" onClick={() => input.current?.click()}>
              <Upload size={15} />
              读取排班文件
            </button>
          </>
        )}
      </div>
      <div role="status">
        {busy && <p>正在匿名读取公开排班…</p>}
        {!canReadSchedule && (
          <p>
            此入口不联网。可在 Matchstamp 本机版或 HTTPS
            网页版的「日程」页导出排班，再在此读取。
          </p>
        )}
        {canReadSchedule && !busy && (error || offline) && (
          <p className="rotationWarning">
            {offline
              ? "当前离线，联网后自动检查。"
              : error && reasons[error] + "。"}
            {error && resume && resume + " 后自动重试。"}
          </p>
        )}
        {stale && (
          <p className="rotationWarning">仅供查阅，无法确认当前日程。</p>
        )}
        {data.fileError && <p className="rotationWarning">{data.fileError}</p>}
        {snapshot && !scheduleCache.persistent() && (
          <p>浏览器无法保存排班，关闭页面后缓存会丢失。</p>
        )}
      </div>
    </div>
  );
}

function PeriodHeader({
  period,
  now,
  stale,
}: {
  period: Period;
  now: number;
  stale: boolean;
}) {
  const active = !stale && phase(period, now) === "now";
  return (
    <header className="rotationWhen">
      <h2 tabIndex={-1}>
        {timeParts(period, now).map(({ date, time, zone }, i) => (
          <span key={i}>
            {i === 1 && <span className="rotationDash"> – </span>}
            <time
              dateTime={new Date(i ? period.end : period.start).toISOString()}
            >
              {date && <span>{date} </span>}
              <b>{time}</b>
              {zone}
            </time>
          </span>
        ))}
      </h2>
      {stale ? (
        <strong>缓存已过期</strong>
      ) : active ? (
        <>
          <strong>进行中</strong>
          <span className="rotationLeft">{remaining(period.end, now)}</span>
          <span className="rotationProgress" aria-hidden="true">
            <span
              style={{
                width:
                  ((now - period.start) / (period.end - period.start)) * 100 +
                  "%",
              }}
            />
          </span>
        </>
      ) : null}
    </header>
  );
}

export function Rotations(props: HistoryProps) {
  const data = useSchedule();
  const { snapshot, now } = data;
  const [kind, change] = useState<Slot["kind"]>("battle");
  const [filter, choose] = useState<Filter>("all");
  const tab = filter === "event" ? "event" : kind;
  const jump = tab === "event" ? "跳到活动" : "跳到时段";
  const [selected, open] = useState<Selection>();
  const page = useRef<HTMLDivElement>(null);
  const stale = !!snapshot && !fresh(snapshot, now);
  const result =
    snapshot && timeline(snapshot, modes(kind, filter), now, stale);
  const periods = result?.periods ?? [];
  const close = () => open(undefined);
  function selectMode(next: Filter) {
    choose(next);
    const root = page.current;
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView();
  }
  return (
    <div className="rotations" data-kind={kind} data-tab={tab} ref={page}>
      <div className="rotationTools">
        <div className="rotationFilters" role="group" aria-label="日程类型">
          {(["battle", "event", "coop"] as const).map((k) => (
            <button
              key={k}
              aria-label={
                k === "battle"
                  ? "对战"
                  : k === "event"
                    ? groups.event.label
                    : "打工"
              }
              aria-pressed={tab === k}
              onClick={() => {
                change(k === "coop" ? "coop" : "battle");
                selectMode(k === "event" ? k : "all");
              }}
            >
              {k === "battle" ? (
                <>
                  <LobbyIcon lobby="regular" size={21} />
                  对战
                </>
              ) : k === "event" ? (
                <>
                  <LobbyIcon lobby="event" size={22} />
                  {groups.event.title}
                </>
              ) : (
                <>
                  <CoopRuleIcon rule="regular" size={22} />
                  打工
                </>
              )}
            </button>
          ))}
        </div>
        {tab !== "event" && (
          <select
            aria-label="日程模式"
            value={filter}
            onChange={(event) => selectMode(event.target.value as Filter)}
          >
            <option value="all">全部模式</option>
            {kind === "battle" && (
              <>
                <option value="bankara">蛮颓比赛（全部）</option>
                <option value="festival">祭典（全部）</option>
              </>
            )}
            {modes(kind, "all").map((g) => (
              <option key={g} value={g}>
                {groups[g].label}
              </option>
            ))}
          </select>
        )}
        {periods.length > 1 && (
          <select
            aria-label={jump}
            className="rotationJump"
            value=""
            onChange={(event) => {
              const heading =
                page.current?.querySelectorAll<HTMLElement>(".rotationWhen h2")[
                  Number(event.target.value)
                ];
              heading?.focus({ preventScroll: true });
              heading?.scrollIntoView({ block: "start" });
            }}
          >
            <option disabled value="">
              {jump}
            </option>
            {periods.map((period, i) => (
              <option key={i} value={i}>
                {period.sessions &&
                  (period.slots[0].event ?? groups.event.title) + " · "}
                {range(period, now)}
              </option>
            ))}
          </select>
        )}
        <span className="rotationZone" title="本地时间">
          <CalendarClock size={16} />
          <span>本地时间 · </span>
          {Intl.DateTimeFormat().resolvedOptions().timeZone}
        </span>
      </div>
      <Source data={data} />
      {snapshot && result ? (
        <>
          {periods.length > 0 && (
            <>
              {!stale && periods[0].start > now && (
                <p className="rotationGap">
                  当前没有排期，以下为已公布的时段。
                </p>
              )}
              <ol className="rotationTimeline" aria-label="日程时间轴">
                {periods.map((period, i) => (
                  <li
                    key={
                      period.start +
                      "-" +
                      period.end +
                      (period.sessions ? "-event-" + i : "")
                    }
                    data-phase={stale ? "stale" : phase(period, now)}
                  >
                    {period.sessions ? (
                      <EventSchedule
                        period={period}
                        now={now}
                        stale={stale}
                        open={open}
                      />
                    ) : (
                      <>
                        <PeriodHeader period={period} now={now} stale={stale} />
                        <div className="rotationPeriod">
                          {period.slots.map((slot, i) => (
                            <RotationSlot
                              key={slot.group + i}
                              slot={slot}
                              open={open}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ol>
              {!stale && <p className="rotationEnd">后续日程尚未公布</p>}
            </>
          )}
          {!!result.empty.size && (
            <div
              className={!periods.length ? "rotationBlank" : undefined}
              role="status"
            >
              {!periods.length && <CalendarClock size={44} />}
              {[...result.empty].map(([status, names]) => (
                <div className="rotationMissing" key={status}>
                  <b>{names.map((g) => groups[g].label).join("、")}</b>
                  <span>
                    {status === "cached"
                      ? "缓存中没有可查阅的时段"
                      : status === "festival" && snapshot.festival
                        ? "祭典 " +
                          range(snapshot.festival, now) +
                          " · 具体日程尚未公布"
                        : status === "none"
                          ? "当前没有排期"
                          : "后续日程尚未公布"}
                  </span>
                </div>
              ))}
              {!periods.length && filter !== "all" && (
                <button className="btn" onClick={() => selectMode("all")}>
                  查看全部{kind === "battle" ? "对战" : "打工"}日程
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        !data.busy && (
          <div className="rotationBlank">
            <CalendarClock size={40} />
            <h2>没有可用的排班缓存</h2>
            <p>公开排班仅供查询，不会添加个人战绩。</p>
          </div>
        )
      )}
      {selected?.view === "stage" && (
        <StageCard
          {...props}
          slot={selected.slot}
          index={selected.stage}
          close={close}
          showHistory={() => open({ ...selected, view: "history" })}
        />
      )}
      {selected?.view === "history" && (
        <RotationHistory
          {...props}
          slot={selected.slot}
          stage={selected.stage}
          close={close}
        />
      )}
    </div>
  );
}

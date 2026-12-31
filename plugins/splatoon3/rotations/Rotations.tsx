import { term } from "../i18n/game";
import { msg, uiLabel } from "../i18n";
import { useRef, useState } from "react";
import { CalendarClock, Download, Upload } from "lucide-react";
import { download } from "../../../sdk/compat";
import { CoopRuleIcon, LobbyIcon } from "../ui/GameIcons";
import { fresh, type Snapshot } from "./cache";
import { canReadSchedule, scheduleCache } from "./client";
import { groups, phase, type Slot } from "./schedule";
import { modes, timeline, type Filter, type Period } from "./timeline";
import { useSchedule } from "./useSchedule";
import { RotationSlot, type Selection } from "./RotationSlot";
import { StageCard, type StageActions } from "./StageCard";
import { EventSchedule } from "./EventSchedule";
import { localTime, range, timeParts, utcOffset } from "./time";
import { PeriodProgress } from "./PeriodProgress";

const reasons = {
  limit: "请求过于频繁",
  timeout: "读取超时",
  network: "暂时无法获取排班",
  invalid: "排班已过期、内容不完整或格式异常",
};

function Zone({ now }: { now: number }) {
  return (
    <span
      className="rotationZone"
      title={Intl.DateTimeFormat().resolvedOptions().timeZone}
    >
      {utcOffset(now)}
    </span>
  );
}

function Source({
  data,
  practice,
}: {
  data: ReturnType<typeof useSchedule>;
  practice?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  if (practice) {
    return (
      <div className="rotationSource">
        <div className="row">
          <div className="row wrap">
            <span>{msg("示例排班 · 练习模式")}</span>
            <Zone now={data.now} />
          </div>
        </div>
        <div role="status">
          <p>{msg("练习使用内置示例排班，不会联网或改动排班缓存。")}</p>
        </div>
      </div>
    );
  }
  const { now, snapshot, busy, offline, retry, error } = data;
  const stale = snapshot && !fresh(snapshot, now);
  const updated = snapshot && new Date(snapshot.updated);
  const resume = retry > now ? localTime(retry) : "";
  return (
    <div className="rotationSource">
      <div className="row">
        <div className="row wrap">
          {updated && (
            <span>
              {msg("更新于")}{" "}
              <time dateTime={updated.toISOString()}>
                {localTime(
                  updated.getTime(),
                  updated.getFullYear() !== new Date(now).getFullYear(),
                )}
              </time>
              {stale ? (
                " " + msg("· 已过期")
              ) : (
                <span className="rotationFresh"> {msg("· 缓存有效")}</span>
              )}
            </span>
          )}
          {busy && !updated && (
            <span role="status">{msg("正在匿名读取公开排班…")}</span>
          )}
          <Zone now={now} />
          {canReadSchedule && resume && !error && !offline && (
            <span className="rotationNext">
              {msg("{0} 后自动更新", resume)}
            </span>
          )}
        </div>
        {canReadSchedule && snapshot && (
          <button
            className="rotationExport"
            aria-label={msg("导出排班")}
            title={msg("保存为离线版可读取的排班文件")}
            onClick={() =>
              download(
                "Matchstamp-schedules.json",
                JSON.stringify({ format: "Matchstamp-schedules-v1", snapshot }),
              )
            }
          >
            <Download size={15} />
            <span>{msg("导出排班")}</span>
          </button>
        )}
        {!canReadSchedule && (
          <>
            <input
              hidden
              ref={input}
              type="file"
              accept=".json,application/json"
              aria-label={msg("排班文件")}
              onChange={(event) => {
                const f = event.target.files?.[0];
                if (f) void data.restore(f);
                event.target.value = "";
              }}
            />
            <button
              className="btn rotationImport"
              aria-label={msg("读取排班文件")}
              title={msg("读取排班文件")}
              onClick={() => input.current?.click()}
            >
              <Upload size={15} />
              <span>{msg("读取排班文件")}</span>
            </button>
          </>
        )}
      </div>
      <div role="status">
        {!canReadSchedule && (
          <p>
            {msg(
              "此入口不联网。可在 Matchstamp 本机版或 HTTPS 网页版的「日程」页导出排班，再在此读取。",
            )}
          </p>
        )}
        {canReadSchedule && !busy && (error || offline) && (
          <p className="rotationWarning">
            {offline
              ? msg("当前离线，联网后自动检查。")
              : error && uiLabel(reasons[error])}
            {error && resume && msg("{0} 后自动重试。", resume)}
          </p>
        )}
        {stale && (
          <p className="rotationWarning">
            {msg("仅供查阅，无法确认当前日程。")}
          </p>
        )}
        {data.fileError && <p className="rotationWarning">{data.fileError}</p>}
        {snapshot && !scheduleCache.persistent() && (
          <p>{msg("浏览器无法保存排班，关闭页面后缓存会丢失。")}</p>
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
        <strong>{msg("缓存已过期")}</strong>
      ) : active ? (
        <>
          <strong>{msg("进行中")}</strong>
          <PeriodProgress period={period} now={now} />
        </>
      ) : null}
    </header>
  );
}

export function Rotations(props: StageActions & { practice?: Snapshot }) {
  const data = useSchedule(props.practice);
  const { snapshot, now } = data;
  const [kind, change] = useState<Slot["kind"]>("battle");
  const [filter, choose] = useState<Filter>("all");
  const jump = filter === "event" ? msg("跳到活动") : msg("跳到时段");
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
    <div className="rotations" data-kind={kind} ref={page}>
      <div className="rotationTools">
        <div
          className="rotationFilters"
          role="group"
          aria-label={msg("日程类型")}
        >
          {(["battle", "coop"] as const).map((k) => (
            <button
              key={k}
              data-guide={k === "coop" ? "rotation-coop" : undefined}
              aria-label={k === "battle" ? msg("对战") : msg("打工")}
              aria-pressed={kind === k}
              onClick={() => {
                change(k);
                selectMode("all");
              }}
            >
              {k === "battle" ? (
                <>
                  <LobbyIcon lobby="regular" size={21} />
                  {msg("对战")}
                </>
              ) : (
                <>
                  <CoopRuleIcon rule="regular" size={22} />
                  {msg("打工")}
                </>
              )}
            </button>
          ))}
        </div>
        <select
          aria-label={msg("日程模式")}
          data-guide="rotation-mode"
          value={filter}
          onChange={(event) => selectMode(event.target.value as Filter)}
        >
          <option value="all">{msg("全部模式")}</option>
          {kind === "battle" && (
            <>
              <option value="bankara">{msg("蛮颓比赛（全部）")}</option>
              <option value="festival">{msg("祭典（全部）")}</option>
            </>
          )}
          {modes(kind, "all").map((g) => (
            <option key={g} value={g}>
              {term(groups[g].label)}
            </option>
          ))}
        </select>
        <select
          disabled={periods.length <= 1}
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
                term(period.slots[0].event ?? groups.event.title) + " · "}
              {range(period, now)}
            </option>
          ))}
        </select>
        <Zone now={now} />
      </div>
      <Source data={data} practice={!!props.practice} />
      {snapshot && result ? (
        <>
          {periods.length > 0 && (
            <>
              {!stale && periods[0].start > now && filter !== "event" && (
                <p className="rotationGap">
                  {msg("当前没有排期，以下为已公布的时段。")}
                </p>
              )}
              <ol className="rotationTimeline" aria-label={msg("日程时间轴")}>
                {periods.map((period) => (
                  <li
                    key={
                      period.sessions
                        ? period.eventKey
                        : period.start + "-" + period.end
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
              {!stale && (
                <p className="rotationEnd">{msg("后续日程尚未公布")}</p>
              )}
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
                  <b>{names.map((g) => term(groups[g].label)).join("、")}</b>
                  <span>
                    {status === "cached"
                      ? msg("缓存中没有可查阅的时段")
                      : status === "festival" && snapshot.festival
                        ? msg(
                            "祭典 {0} · 具体日程尚未公布",
                            range(snapshot.festival, now),
                          )
                        : status === "none"
                          ? msg("当前没有排期")
                          : msg("后续日程尚未公布")}
                  </span>
                </div>
              ))}
              {!periods.length && filter !== "all" && (
                <button className="btn" onClick={() => selectMode("all")}>
                  {msg(
                    kind === "battle" ? "查看全部对战日程" : "查看全部打工日程",
                  )}
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        !data.busy && (
          <div className="rotationBlank">
            <CalendarClock size={40} />
            <h2>{msg("没有可用的排班缓存")}</h2>
            <p>{msg("公开排班仅供查询，不会添加个人战绩。")}</p>
          </div>
        )
      )}
      {selected && (
        <StageCard
          {...props}
          slot={selected.slot}
          index={selected.stage}
          close={close}
        />
      )}
    </div>
  );
}

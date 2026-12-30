import { LobbyIcon } from "../GameIcons";
import { RuleIcon } from "../RuleIcon";
import { clock, day } from "../labels";
import { PeriodProgress } from "./PeriodProgress";
import { HistoryButton, Stages, type Selection } from "./RotationSlot";
import { groups, phase, rules } from "./schedule";
import type { EventPeriod } from "./timeline";
import { remaining, timeParts } from "./time";

export function EventSchedule({
  period,
  now,
  stale,
  open,
}: {
  period: EventPeriod;
  now: number;
  stale: boolean;
  open: (selection: Selection) => void;
}) {
  const {
    sessions,
    slots: [slot],
  } = period;
  const next = !stale && sessions.find((s) => s.start > now);
  const between = !stale && slot !== sessions[0] && slot.start > now;
  const title = slot.event ?? groups.event.title;
  return (
    <section className="eventSchedule" aria-label={groups.event.label}>
      <header className="rotationWhen">
        <h2 tabIndex={-1}>
          <LobbyIcon lobby="event" size={30} />
          {title}
        </h2>
        <span className="rotationRule">
          <RuleIcon mode={slot.rule} decorative />
          {rules[slot.rule]}
        </span>
        {stale && <strong>缓存已过期</strong>}
        <HistoryButton slot={slot} open={open} />
      </header>
      <div className="eventBody">
        <Stages slot={slot} open={open} />
        <ol className="eventTimes" aria-label={title + "的比赛时段"}>
          {sessions.map((session, i) => {
            const { start, end } = session;
            const state = stale ? "stale" : phase(session, now);
            const [from, to] = timeParts(session, now);
            const weekday = new Date(start).toLocaleDateString("zh-CN", {
              weekday: "short",
            });
            const first = !i || day(start) !== day(sessions[i - 1].start);
            return (
              <li
                key={start + "-" + end}
                data-session={state}
                aria-current={state === "now" ? "time" : undefined}
              >
                {between && slot === session && (
                  <div className="eventBreak">
                    <span>现在 {clock(now)}</span>
                    <span>{remaining(start, now, "距下一场")}</span>
                  </div>
                )}
                <div className="eventSession">
                  <span
                    className={
                      first || state === "now" ? "eventStamp" : "sr-only"
                    }
                  >
                    <span className={first ? "eventDate" : "sr-only"}>
                      <span>{from.date}</span> {weekday}
                    </span>
                    {state === "now" && <span> 现在 {clock(now)}</span>}
                  </span>
                  <span className="eventRange">
                    <time dateTime={new Date(start).toISOString()}>
                      <span className="eventClock">{from.time}</span>
                      {from.zone}
                    </time>
                    {" – "}
                    <time dateTime={new Date(end).toISOString()}>
                      {to.date && (
                        <span className="eventEndDate">{to.date} </span>
                      )}
                      <span className="eventClock">{to.time}</span>
                      {to.zone}
                    </time>
                  </span>
                  {state === "now" ? (
                    <>
                      <b>进行中</b>
                      <span className="eventProgress">
                        <PeriodProgress period={session} now={now} />
                      </span>
                    </>
                  ) : next === session ? (
                    <b>下一场</b>
                  ) : state === "past" ? (
                    <small>已结束</small>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

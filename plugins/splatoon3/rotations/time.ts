import { msg } from "../i18n";
import { clock, day } from "../../../sdk/compat";

export function utcOffset(ms: number) {
  const offset = -new Date(ms).getTimezoneOffset();
  const minutes = Math.abs(offset);
  const remainder = minutes % 60;
  return (
    "UTC" +
    (offset < 0 ? "-" : "+") +
    Math.floor(minutes / 60) +
    (remainder ? ":" + String(remainder).padStart(2, "0") : "")
  );
}

export function localTime(ms: number, year = false) {
  return (
    (year ? day(ms) : day(ms).slice(5).replace("-", "/")) + " " + clock(ms)
  );
}
export function timeParts(slot: { start: number; end: number }, now: number) {
  const year = [slot.start, slot.end].some(
    (t) => new Date(t).getFullYear() !== new Date(now).getFullYear(),
  );
  const offset =
    new Date(slot.start).getTimezoneOffset() !==
    new Date(slot.end).getTimezoneOffset();
  const zone = (ms: number) => (offset ? " " + utcOffset(ms) : "");
  return [slot.start, slot.end].map((ms, i) => ({
    date:
      i && day(slot.start) === day(slot.end)
        ? ""
        : year
          ? day(ms)
          : day(ms).slice(5).replace("-", "/"),
    time: clock(ms),
    zone: zone(ms),
  }));
}

export function range(slot: { start: number; end: number }, now: number) {
  return timeParts(slot, now)
    .map(({ date, time, zone }) => (date ? date + " " : "") + time + zone)
    .join(" – ");
}

export function remaining(end: number, now: number, prefix = msg("剩余")) {
  const minutes = Math.ceil((end - now) / 60_000);
  const hours = Math.floor(minutes / 60);
  return [
    prefix,
    hours ? msg("{0} 小时", hours) : "",
    minutes % 60 || !hours ? msg("{0} 分钟", minutes % 60) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

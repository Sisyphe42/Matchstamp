import { clock, day } from "../labels";

export function localTime(ms: number, year = false) {
  return (
    (year ? day(ms) : day(ms).slice(5).replace("-", "/")) + " " + clock(ms)
  );
}
export function range(slot: { start: number; end: number }, now: number) {
  const year = [slot.start, slot.end].some(
    (t) => new Date(t).getFullYear() !== new Date(now).getFullYear(),
  );
  const offset =
    new Date(slot.start).getTimezoneOffset() !==
    new Date(slot.end).getTimezoneOffset();
  const zone = (ms: number) =>
    offset
      ? " " +
        new Intl.DateTimeFormat("zh-CN", { timeZoneName: "shortOffset" })
          .formatToParts(ms)
          .find((p) => p.type === "timeZoneName")?.value
      : "";
  const end =
    day(slot.start) === day(slot.end)
      ? clock(slot.end)
      : localTime(slot.end, year);
  return (
    localTime(slot.start, year) +
    zone(slot.start) +
    " – " +
    end +
    zone(slot.end)
  );
}

export function remaining(end: number, now: number) {
  const minutes = Math.ceil((end - now) / 60_000);
  const hours = Math.floor(minutes / 60);
  return (
    "剩余 " +
    (hours ? hours + " 小时 " : "") +
    (minutes % 60 || !hours ? (minutes % 60) + " 分钟" : "")
  );
}

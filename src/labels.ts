export function duration(sec?: number) {
  if (sec == null) return "—";
  const n = Math.floor(sec);
  return [
    n >= 3600 ? Math.floor(n / 3600) : "",
    Math.floor(n / 60) % 60,
    n % 60,
  ]
    .filter((x) => x !== "")
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
export function day(t?: number) {
  if (!t) return "";
  const d = new Date(t);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function clock(t?: number) {
  return t ? new Date(t).toTimeString().slice(0, 5) : "—";
}

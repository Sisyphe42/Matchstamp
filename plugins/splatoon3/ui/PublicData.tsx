import { useEffect, useRef, useState } from "react";
import { readCommunity } from "../import/communitySync";
import { gearName, weaponName } from "../model/splatTerms";

const resources = {
  coop: "本月打工奖励",
  festivals: "近期祭典",
  "xrank/xrank.tentatek": "X 排名 · Tentatek",
  "xrank/xrank.takoroka": "X 排名 · Takoroka",
};
type Resource = keyof typeof resources;
type Fields = Record<string, unknown>;
const obj = (v: unknown): Fields =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Fields) : {};
const list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : []);
const nodes = (v: unknown) => list(obj(v).nodes);
const label = (v: unknown) => (typeof v === "string" ? v : "");
const name = (v: unknown) => label(obj(v).name);
function start(v: unknown) {
  const time = Date.parse(label(v));
  return Number.isFinite(time)
    ? new Date(time).toLocaleString("zh-CN", {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
}

export function publicLines(key: Resource, input: unknown) {
  const d = obj(obj(input).data);
  const lines: string[] = [];
  if (key === "coop") {
    const gear = name(obj(d.coopResult).monthlyGear);
    if (gear) lines.push(gearName(gear));
  } else if (key === "festivals") {
    for (const region of ["AP", "JP", "US", "EU"]) {
      const records = nodes(obj(obj(obj(input)[region]).data).festRecords);
      for (const fest of records.slice(0, 3)) {
        if (label(fest.title))
          lines.push(
            [region, start(fest.startTime), label(fest.title)].join(" · "),
          );
      }
    }
  } else {
    const season = obj(obj(d.xRanking).currentSeason);
    for (const [rule, title] of [
      ["Ar", "区域"],
      ["Lf", "塔楼"],
      ["Gl", "鱼虎"],
      ["Cl", "蛤蜊"],
    ]) {
      for (const [i, row] of nodes(season["xRanking" + rule])
        .slice(0, 5)
        .entries()) {
        if (name(row))
          lines.push(
            [
              title + " #" + (typeof row.rank === "number" ? row.rank : i + 1),
              name(row),
              weaponName(name(row.weapon)),
              typeof row.xPower === "number" ? row.xPower : "",
            ]
              .filter(Boolean)
              .join(" · "),
          );
      }
    }
    if (lines.length && name(season)) lines.unshift(name(season));
  }
  if (!lines.length) throw Error("没有可显示的公开资料。");
  return lines;
}

export function PublicData({ openRotations }: { openRotations: () => void }) {
  const [key, choose] = useState<Resource>("coop");
  const [lines, show] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function run() {
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    show([]);
    try {
      const response = await readCommunity(
        "splatoon3.ink",
        "/data/" + key + ".json",
        "",
        controller.signal,
      );
      show(publicLines(key, response));
    } catch {
      if (!controller.signal.aborted) show(["公开资料暂不可用，请稍后再试。"]);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <details className="publicLookup">
      <summary>Splatoon3.ink 公开资料</summary>
      <button className="btn" type="button" onClick={openRotations}>
        查看比赛与打工日程
      </button>
      <div className="dt-fields">
        <label>
          查询内容
          <select
            value={key}
            disabled={busy}
            onChange={(e) => {
              choose(e.target.value as Resource);
              show([]);
            }}
          >
            {Object.entries(resources).map(([value, title]) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="button" disabled={busy} onClick={run}>
          {busy ? "读取中…" : "查询资料"}
        </button>
      </div>
      <p className="muted">
        本机缓存一小时，按本地时间显示。查询结果不写入个人战绩。
      </p>
      <div role="status">
        {lines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
    </details>
  );
}

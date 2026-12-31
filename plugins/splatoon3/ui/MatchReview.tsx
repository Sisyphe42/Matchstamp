import { term } from "../i18n/game";
import { msg } from "../i18n";
import { useId } from "react";
import { GitCompareArrows } from "lucide-react";
import type { Choice, PlanItem } from "../import/importer";
import { clock, day, duration, type Battle } from "../../../sdk/compat";
import { lobbyName, modeName } from "../model/labels";
import "./matchReview.css";

function start(b: Battle, includeDate: boolean) {
  if (!b.time) return msg("未记录");
  return (
    (includeDate ? day(b.time) + " " : "") +
    clock(b.time) +
    ":" +
    String(new Date(b.time).getSeconds()).padStart(2, "0")
  );
}

function outcome(b: Battle) {
  const label =
    b.result === "win"
      ? msg("胜")
      : b.result === "lose"
        ? msg("负")
        : msg("其他");
  return label + (b.ko == null ? "" : b.ko ? " · KO" : " " + msg("· 非 KO"));
}

function score(b: Battle) {
  const suffix = b.scoreUnit === "%" ? "%" : "";
  const value = (n?: number) => (n == null ? "—" : n + suffix);
  return value(b.ours) + " ∶ " + value(b.theirs);
}

function comparison(old: Battle, row: Battle) {
  const includeDate = day(old.time) !== day(row.time);
  const fields: [string, (b: Battle) => string | number | undefined][] = [
    [msg("开局"), (b) => start(b, includeDate)],
    [msg("赛果"), outcome],
    [msg("局时"), (b) => duration(b.duration)],
    [msg("比分"), score],
    [msg("规则"), (b) => term(modeName(b.mode))],
    [msg("场地"), (b) => term(b.stage) || undefined],
    [msg("武器"), (b) => term(b.weapon) || undefined],
    [msg("模式"), (b) => term(lobbyName(b.lobby))],
    [msg("纯击倒"), (b) => b.kills],
    [msg("助攻"), (b) => b.assists],
    [msg("击倒合计"), (b) => b.totalKills],
    [msg("阵亡"), (b) => b.deaths],
    [msg("特武"), (b) => b.specials],
    [msg("涂地量"), (b) => b.ink],
    [msg("版本"), (b) => b.version || undefined],
  ];
  return fields
    .map(([label, read]) => ({
      label,
      before: read(old),
      incoming: read(row),
    }))
    .filter(({ before, incoming }, index) => index < 2 || before !== incoming);
}

function reason({ row, target }: PlanItem) {
  if (!target) return msg("多条档案记录相近，暂时无法确定合并对象。");
  const upload = row.extra?.["上传编号"];
  if (upload && upload === target.extra?.["上传编号"])
    return msg("两条记录的上传编号相同");
  const seconds = Math.abs((row.time ?? 0) - (target.time ?? 0)) / 1000;
  return seconds
    ? msg("规则、场地和武器相同，开局相差 {0} 秒", seconds)
    : msg("规则、场地和武器相同，开局时间一致");
}

export function MatchReview({
  item,
  choice,
  summary,
  onChange,
}: {
  item: PlanItem;
  choice?: Choice;
  summary: string;
  onChange: (choice: Choice | undefined) => void;
}) {
  const { row, target, fields } = item;
  const messageId = useId();
  return (
    <div className="match-review">
      <div className="match-reason">
        <GitCompareArrows size={16} aria-hidden="true" />
        {reason(item)}
      </div>
      {target && (
        <>
          <table aria-label={msg("对局对比")}>
            <thead>
              <tr>
                <th scope="col">{msg("对比项")}</th>
                <th scope="col">
                  {msg("档案 · {0}", target.source)}
                  {target.title && <div>{target.title}</div>}
                </th>
                <th scope="col">
                  {msg("本次 · {0}", row.source)}
                  {row.title && <div>{row.title}</div>}
                </th>
              </tr>
            </thead>
            <tbody>
              {comparison(target, row).map(({ label, before, incoming }) => (
                <tr
                  key={label}
                  className={before !== incoming ? "different" : undefined}
                >
                  <th scope="row">{label}</th>
                  <td>{before ?? "—"}</td>
                  <td>{incoming ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {fields?.includes("players") && (
            <p>{msg("两份队伍资料有差异，合并时保留档案中的阵容。")}</p>
          )}
        </>
      )}
      <div className="match-decision">
        <select
          aria-label={msg("处理相近对局")}
          aria-describedby={messageId}
          value={choice ?? ""}
          onChange={(e) =>
            onChange((e.target.value || undefined) as Choice | undefined)
          }
        >
          <option value="">{msg("本次跳过")}</option>
          {target && (
            <option value="merge">{msg("确认同局 · 合并来源")}</option>
          )}
          <option value="separate">{msg("确认不同 · 单独入库")}</option>
        </select>
        <span id={messageId} role="status">
          {choice === "merge" ? (
            summary ? (
              <>
                {msg("关联新来源，保留已有值。")}
                <strong>{summary}</strong>
              </>
            ) : (
              msg("仅关联新来源，战绩字段保持不变。")
            )
          ) : choice === "separate" ? (
            msg("将新增一局，保留原有记录。")
          ) : (
            msg("本次不写入这条记录。")
          )}
        </span>
      </div>
    </div>
  );
}

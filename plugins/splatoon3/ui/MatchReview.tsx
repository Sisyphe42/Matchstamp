import { useId } from "react";
import { GitCompareArrows } from "lucide-react";
import type { Choice, PlanItem } from "../import/importer";
import { clock, day, duration } from "../../../src/labels";
import { lobbyName, modeName } from "../model/labels";
import type { Battle } from "../../../src/model";
import "./matchReview.css";

function start(b: Battle, includeDate: boolean) {
  if (!b.time) return "未记录";
  return (
    (includeDate ? day(b.time) + " " : "") +
    clock(b.time) +
    ":" +
    String(new Date(b.time).getSeconds()).padStart(2, "0")
  );
}

function outcome(b: Battle) {
  const label = b.result === "win" ? "胜" : b.result === "lose" ? "负" : "其他";
  return label + (b.ko == null ? "" : b.ko ? " · KO" : " · 非 KO");
}

function score(b: Battle) {
  const suffix = b.scoreUnit === "%" ? "%" : "";
  const value = (n?: number) => (n == null ? "—" : n + suffix);
  return value(b.ours) + " ∶ " + value(b.theirs);
}

function comparison(old: Battle, row: Battle) {
  const includeDate = day(old.time) !== day(row.time);
  const fields: [string, (b: Battle) => string | number | undefined][] = [
    ["开局", (b) => start(b, includeDate)],
    ["赛果", outcome],
    ["局时", (b) => duration(b.duration)],
    ["比分", score],
    ["规则", (b) => modeName(b.mode)],
    ["场地", (b) => b.stage || undefined],
    ["武器", (b) => b.weapon || undefined],
    ["模式", (b) => lobbyName(b.lobby)],
    ["纯击倒", (b) => b.kills],
    ["助攻", (b) => b.assists],
    ["击倒合计", (b) => b.totalKills],
    ["阵亡", (b) => b.deaths],
    ["特武", (b) => b.specials],
    ["涂地量", (b) => b.ink],
    ["版本", (b) => b.version || undefined],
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
  if (!target) return "多条档案记录相近，暂时无法确定合并对象。";
  const upload = row.extra?.["上传编号"];
  if (upload && upload === target.extra?.["上传编号"])
    return "两条记录的上传编号相同";
  const seconds = Math.abs((row.time ?? 0) - (target.time ?? 0)) / 1000;
  return (
    "规则、场地和武器相同，" +
    (seconds ? "开局相差 " + seconds + " 秒" : "开局时间一致")
  );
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
          <table aria-label="对局对比">
            <thead>
              <tr>
                <th scope="col">对比项</th>
                <th scope="col">
                  档案 · {target.source}
                  {target.title && <div>{target.title}</div>}
                </th>
                <th scope="col">
                  本次 · {row.source}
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
            <p>两份队伍资料有差异，合并时保留档案中的阵容。</p>
          )}
        </>
      )}
      <div className="match-decision">
        <select
          aria-label="处理相近对局"
          aria-describedby={messageId}
          value={choice ?? ""}
          onChange={(e) =>
            onChange((e.target.value || undefined) as Choice | undefined)
          }
        >
          <option value="">本次跳过</option>
          {target && <option value="merge">确认同局 · 合并来源</option>}
          <option value="separate">确认不同 · 单独入库</option>
        </select>
        <span id={messageId} role="status">
          {choice === "merge" ? (
            summary ? (
              <>
                关联新来源，保留已有值。<strong>{summary}</strong>
              </>
            ) : (
              "仅关联新来源，战绩字段保持不变。"
            )
          ) : choice === "separate" ? (
            "将新增一局，保留原有记录。"
          ) : (
            "本次不写入这条记录。"
          )}
        </span>
      </div>
    </div>
  );
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CloudDownload,
  Download,
  FileJson,
  FolderOpen,
  LoaderCircle,
  Search,
  Undo2,
  Video,
  X,
} from "lucide-react";
import {
  commitImport,
  parseInput,
  planImport,
  restoreRevision,
  template,
  undoBatch,
  updateBattle,
  validity,
} from "./importer";
import { CommunityPanel, type Site } from "./CommunityPanel";
import { isLoopback } from "./communityHost";
import { isSplatNet, parseSplatNet } from "./splatnetExport";
import type { Choice, PlanItem, Parsed } from "./importer";
import { clock, day, lobbies, modes, modeName } from "./labels";
import type { Actions, Battle } from "./model";
import { RuleIcon } from "./RuleIcon";
import { stageName } from "./stageArt";
import leap from "./art/index-pc-battle-img_2.png";
import "./data.css";

type Props = Actions & {
  mode: "import" | "edit" | "history";
  battle?: Battle;
  close: () => void;
  onImported: (batch: string, count: number) => void;
  openBatch: (batch: string) => void;
};
const marker = "ink-import-pending";
const fieldNames: Record<string, string> = {
  time: "开局时间",
  stage: "地图",
  weapon: "武器",
  mode: "规则",
  lobby: "队列",
  duration: "局时",
  version: "版本",
  result: "结果",
  ko: "KO",
  kills: "纯击倒",
  totalKills: "合计",
  assists: "助攻",
  deaths: "阵亡",
  specials: "特殊武器",
  ink: "涂地量",
  ours: "己方分数",
  theirs: "对方分数",
  scoreUnit: "计分单位",
  players: "队伍成员",
  issue: "有效性",
  title: "标题",
  notes: "笔记",
  tags: "标签",
  favorite: "收藏",
  session: "场次",
};
function title(b: Battle) {
  return [
    day(b.time),
    b.time ? clock(b.time) : "",
    b.title || modeName(b.mode),
    b.stage,
  ]
    .filter(Boolean)
    .join(" · ");
}
function summary(v: unknown) {
  if (v === undefined || v === null || v === "") return "未填";
  if (typeof v === "object")
    return Array.isArray(v) && v.length && Array.isArray(v[0])
      ? "成员资料"
      : String(v);
  return String(v);
}
function diff(a: Battle, b: Battle, keys = Object.keys(fieldNames)) {
  return keys
    .filter(
      (k) =>
        JSON.stringify(a[k as keyof Battle]) !==
        JSON.stringify(b[k as keyof Battle]),
    )
    .map(
      (k) =>
        fieldNames[k] +
        " " +
        (k === "issue" && !a.issue
          ? "可计入双队统计"
          : summary(a[k as keyof Battle])) +
        " → " +
        (k === "issue" && !b.issue
          ? "可计入双队统计"
          : summary(b[k as keyof Battle])),
    )
    .join("，");
}
function downloadTemplate() {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(template, null, 2)], { type: "application/json" }),
  );
  link.download = "手录模板.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}
function ImportPanel(props: Props) {
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [blocked, setBlocked] = useState("");
  const [busy, setBusy] = useState(false);
  const [readStatus, setReadStatus] = useState("");
  const [drag, setDrag] = useState(false);
  const [fileProgress, setFileProgress] = useState("");
  const body = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [interrupted, setInterrupted] = useState(
    () => !!sessionStorage.getItem(marker),
  );
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [limit, setLimit] = useState(40);
  const [filter, setFilter] = useState("all");
  const generation = useRef(0);
  const pendingWrite = useRef(false);
  useEffect(
    () => () => {
      generation.current++;
      if (!pendingWrite.current) sessionStorage.removeItem(marker);
    },
    [],
  );
  const [site, setSite] = useState<"file" | Site>("file");
  const reviewing = plan.length > 0;
  const lastReview = useRef(false);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    if (lastReview.current !== reviewing) {
      lastReview.current = reviewing;
      if (reviewing) heading.current?.focus({ preventScroll: true });
      else
        body.current
          ?.querySelector<HTMLElement>(".dt-drop, .dt-sync input")
          ?.focus({ preventScroll: true });
    }
  }, [reviewing, site]);
  const online =
    import.meta.env.LOCAL_SYNC &&
    location.protocol === "http:" &&
    isLoopback(location.host);
  function reset() {
    generation.current++;
    setInterrupted(false);
    setReadStatus("");
    setFileProgress("");
    setDrag(false);
    sessionStorage.removeItem(marker);
    setBusy(false);
    setPlan([]);
    setErrors([]);
    setBlocked("");
    setName("");
    setFilter("all");
    setLimit(40);
    setChoices({});
  }
  function preview(name: string, { rows, errors }: Parsed, status = "") {
    setReadStatus(status);
    setName(name);
    setErrors(errors);
    try {
      const result = planImport(props.profile.battles, rows);
      setPlan(result);
      if (result.length) sessionStorage.setItem(marker, "1");
      else sessionStorage.removeItem(marker);
    } catch (error) {
      sessionStorage.removeItem(marker);
      setBlocked(
        error instanceof Error ? error.message : "无法校验账号，请检查来源。",
      );
    }
  }
  async function load(list: FileList | null) {
    if (!list?.length) return;
    const files = Array.from(list);
    reset();
    const request = generation.current;
    setBusy(true);
    const parsed: Parsed = { rows: [], errors: [] };
    sessionStorage.setItem(marker, "1");
    try {
      if (files.reduce((n, f) => n + f.size, 0) > 128 * 1024 * 1024) {
        setBlocked("文件合计超过 128 MB，请分批导入。");
        sessionStorage.removeItem(marker);
        return;
      }
      for (const [i, file] of files.entries()) {
        setFileProgress(
          files.length > 1
            ? "正在检查 " + (i + 1) + " / " + files.length + " 个文件"
            : "正在检查文件…",
        );
        try {
          if (!/[.]json$/i.test(file.name))
            throw Error("请选择 JSON 战绩文件。");
          const raw = await file.text();
          if (request !== generation.current) return;
          const input: unknown = JSON.parse(raw.replace(/^\uFEFF/, ""));
          const vs = isSplatNet(input);
          if (files.length > 1 && !vs)
            throw Error("多选仅支持 s3si.ts 对战文件，其他格式请单独导入。");
          const result = vs ? await parseSplatNet(input) : parseInput(input);
          if (request !== generation.current) return;
          for (const row of result.rows) parsed.rows.push(row);
          for (const issue of result.errors)
            parsed.errors.push(file.name + " · " + issue);
        } catch (e) {
          if (request !== generation.current) return;
          const reason =
            e instanceof SyntaxError
              ? "JSON 语法错误，请检查括号、逗号与编码。"
              : e instanceof Error
                ? e.message
                : "无法打开文件";
          parsed.errors.push(file.name + " · " + reason);
        }
      }
      preview(
        files.length === 1
          ? files[0].name
          : "s3si.ts · " + files.length + " 个文件",
        parsed,
      );
    } finally {
      if (request === generation.current) setBusy(false);
    }
  }
  const labels = {
    new: "新增",
    update: "补充",
    repeat: "重复",
    conflict: "冲突",
    candidate: "疑似同局",
  };
  const counts = Object.entries(labels).map(([key, label]) => ({
    key,
    label,
    n: plan.filter((i) => i.type === key).length,
  }));
  const report = [
    ...counts.map((c) => c.label + " " + c.n),
    "拒收 " + errors.length,
  ].join(" · ");
  const selected = plan.filter(
    (i) =>
      i.type === "new" ||
      i.type === "update" ||
      (i.type === "candidate" && !!choices[i.line]),
  );
  const filtered =
    filter === "all"
      ? plan
      : filter === "archive"
        ? plan.filter((i) => i.row.issue)
        : plan.filter((i) => i.type === filter);
  const excluded = plan.filter((i) => i.row.issue).length;
  const pending = plan.filter(
    (i) => i.type === "candidate" && !choices[i.line],
  ).length;
  const repeatOnly =
    reviewing && plan.every((i) => i.type === "repeat") && !errors.length;
  const fileInput = useRef<HTMLInputElement>(null);
  function save() {
    if (!selected.length || blocked || busy) return;
    let batch = "";
    const message = report + " · 跳过待确认 " + pending;
    try {
      props.update(
        (p) => {
          batch = commitImport(p, plan, name, choices, message);
        },
        () => {
          sessionStorage.removeItem(marker);
          props.onImported(batch, selected.length);
        },
      );
    } catch (error) {
      setBlocked(error instanceof Error ? error.message : "无法导入，请重试。");
      return;
    }
    pendingWrite.current = true;
    props.close();
  }
  function chooseFilter(key: string) {
    setFilter(key);
    setLimit(40);
    if (body.current) body.current.scrollTop = 0;
  }
  const tabs = [
    ["file", "本地文件", FolderOpen],
    ["stat.ink", "stat.ink 同步", CloudDownload],
    ["sendou.ink", "Sendou 查询", Search],
  ] as const;
  return (
    <>
      <header className="dt-heading">
        {reviewing && (
          <button
            aria-label={site === "file" ? "返回选文件" : "调整同步"}
            onClick={reset}
          >
            <ArrowLeft size={19} />
          </button>
        )}
        <h2 id="dt-title" ref={heading} tabIndex={-1}>
          {reviewing
            ? "核对战绩"
            : site === "sendou.ink"
              ? "查询选手与比赛"
              : "导入战绩"}
        </h2>
        {site !== "sendou.ink" && (
          <span className="dt-destination" title={props.profile.name}>
            至 {props.profile.name}
          </span>
        )}
        <button aria-label="关闭" onClick={props.close}>
          <X size={19} />
        </button>
      </header>
      {online && !reviewing && (
        <div className="dt-sources" role="group" aria-label="导入来源">
          {tabs.map(([value, label, Icon]) => (
            <button
              key={value}
              aria-pressed={site === value}
              onClick={() => {
                if (site !== value) {
                  reset();
                  setSite(value);
                }
              }}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>
      )}
      {reviewing && (
        <div className="dt-summary">
          <div className="dt-origin">
            {site === "file" ? (
              <FileJson size={17} />
            ) : (
              <CloudDownload size={17} />
            )}
            <div>
              <strong>{name}</strong>
              <small>
                {readStatus || plan[0].row.source}
                {plan[0].row.account && " · 账号 " + plan[0].row.account}
              </small>
            </div>
            <button
              type="button"
              onClick={() =>
                site === "file" ? fileInput.current?.click() : reset()
              }
            >
              {site === "file" ? "更换文件" : "修改范围"}
            </button>
          </div>
          {repeatOnly && (
            <div role="status" className="dt-repeat">
              <CheckCircle2 size={17} />
              这批战绩都已导入，无需重复写入。
            </div>
          )}
          <div className="dt-chips" role="group" aria-label="筛选预览">
            {[
              { key: "all", label: "全部", n: plan.length },
              ...counts,
              { key: "archive", label: "仅归档", n: excluded },
            ]
              .filter((c) => c.n > 0)
              .map((c) => (
                <button
                  key={c.key}
                  aria-pressed={filter === c.key}
                  onClick={() => chooseFilter(c.key)}
                >
                  {c.label} {c.n}
                </button>
              ))}
          </div>
        </div>
      )}
      <section
        ref={body}
        className={"dt-body dt-import" + (reviewing ? " dt-review" : "")}
      >
        {interrupted && (
          <p className="dt-warning">上次导入可能中断。请先检查已保存的批次。</p>
        )}
        {site === "file" ? (
          <>
            <input
              type="file"
              multiple
              ref={fileInput}
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                void load(e.currentTarget.files);
                e.currentTarget.value = "";
              }}
            />
            {!reviewing && (
              <>
                <button
                  className={"dt-drop" + (drag ? " dragging" : "")}
                  type="button"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!busy) setDrag(true);
                  }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDrag(false);
                    if (!busy) void load(e.dataTransfer.files);
                  }}
                >
                  <img alt="" draggable={false} src={leap} />
                  <strong>
                    {busy
                      ? fileProgress
                      : drag
                        ? "松开以预览战绩"
                        : "选择或拖入战绩文件"}
                  </strong>
                  <span>
                    stat.ink 个人列表、手录模板
                    <br />或 s3si.ts 对战 JSON（可多选）
                  </span>
                  <b>
                    {busy ? (
                      <LoaderCircle className="dt-spin" size={16} />
                    ) : (
                      <FolderOpen size={16} />
                    )}
                    {busy ? "检查中" : "选择文件"}
                  </b>
                </button>
                <div className="dt-between dt-file-tools">
                  <button onClick={downloadTemplate}>
                    <Download size={16} />
                    下载手录模板
                  </button>
                  {busy ? (
                    <button className="btn" onClick={reset}>
                      取消读取
                    </button>
                  ) : (
                    <button onClick={() => props.goto("media")}>
                      <Video size={17} />
                      去媒体库导入录像或截图
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        ) : (
          <div hidden={reviewing}>
            <CommunityPanel
              site={site}
              key={site}
              batches={props.profile.batches}
              reset={reset}
              preview={preview}
            />
          </div>
        )}
        {blocked && (
          <p role="alert" className="dt-warning">
            {blocked}
          </p>
        )}
        {!!errors.length && (
          <details open className="dt-warning">
            <summary>
              未导入 {errors.length} 项{reviewing ? "，其余战绩可继续核对" : ""}
            </summary>
            <div className="dt-errors">
              {errors.slice(0, limit).map((error, i) => (
                <div key={i}>{error}</div>
              ))}
              {errors.length > limit && (
                <button className="btn" onClick={() => setLimit(limit + 100)}>
                  显示更多
                </button>
              )}
            </div>
          </details>
        )}
        {site === "file" && !reviewing && (
          <details className="dt-manual">
            <summary>怎样准备手录文件？</summary>
            <p>
              复制模板中的比赛对象，每局使用不同 id。time
              填带时区的开局时间，duration 为秒。kills
              填纯击倒，无法确认的数字请删除。确认双队完整且无掉线后，才将
              confirmed 填为 true。
            </p>
            <p>
              规则　
              {Object.entries(modes)
                .map(([k, v]) => k + " " + v)
                .join(" / ")}
            </p>
            <p>
              队列　
              {Object.entries(lobbies)
                .map(([k, v]) => k + " " + v)
                .join(" / ")}
            </p>
          </details>
        )}
        {reviewing && (
          <>
            {!!excluded && (
              <p className="muted">
                {site === "file" ? "文件中有" : "本次有"} {excluded}{" "}
                条仅归档，不计入双队统计。
              </p>
            )}
            {plan.some((i) => i.type === "conflict") && (
              <p className="muted">冲突记录会跳过，保留档案中的数据。</p>
            )}
            {filtered.slice(0, limit).map((i) => (
              <div key={i.line} className={"dt-record " + i.type}>
                <span className="dt-kind">{labels[i.type]}</span>
                <div className="dt-game">
                  <RuleIcon mode={i.row.mode} />
                  <div>
                    <strong>{i.row.title || modeName(i.row.mode)}</strong>
                    <span>
                      {stageName(i.row.stage, i.row.extra?.["地图键"]) ||
                        "场地未记录"}
                    </span>
                  </div>
                </div>
                <span className="dt-weapon">
                  {i.row.weapon || "武器未记录"}
                </span>
                <span className={"dt-outcome " + i.row.result}>
                  {i.row.result === "win"
                    ? "胜"
                    : i.row.result === "lose"
                      ? "负"
                      : "其他"}
                </span>
                <span className="dt-when">
                  {i.row.time
                    ? day(i.row.time) + " " + clock(i.row.time)
                    : "时间未记录"}
                </span>
                {i.row.issue && (
                  <div className="dt-risk">仅归档 · {i.row.issue}</div>
                )}
                {!!i.fields?.length && i.target && (
                  <div className="dt-diff">
                    {diff(i.target, i.row, i.fields)}
                  </div>
                )}
                {i.type === "candidate" && (
                  <div className="dt-match">
                    <span>
                      {i.target
                        ? "档案中已有相近记录「" +
                          title(i.target) +
                          "」，合并只补空值。"
                        : "找到多个相近记录，请跳过后手动核对。"}
                    </span>
                    <select
                      aria-label="处理相近对局"
                      value={choices[i.line] || ""}
                      onChange={(e) =>
                        setChoices({
                          ...choices,
                          [i.line]: e.target.value as Choice,
                        })
                      }
                    >
                      <option value="">本次跳过</option>
                      {i.target && (
                        <option value="merge">确认同局 · 合并来源</option>
                      )}
                      <option value="separate">确认不同 · 单独入库</option>
                    </select>
                  </div>
                )}
              </div>
            ))}
            {filtered.length > limit && (
              <button
                className="btn dt-more"
                onClick={() => setLimit(limit + 100)}
              >
                再显示 {Math.min(100, filtered.length - limit)} 条
              </button>
            )}
          </>
        )}
      </section>
      {reviewing && (
        <footer className="dt-save">
          <div role="status">
            <strong>
              {blocked
                ? "无法导入"
                : selected.length
                  ? "将写入 " + selected.length + " 条"
                  : "没有待写入的战绩"}
            </strong>
            {!!pending && (
              <button onClick={() => chooseFilter("candidate")}>
                {pending} 条疑似同局默认跳过
              </button>
            )}
          </div>
          <button className="btn" onClick={props.close}>
            取消
          </button>
          <button
            className="btn primary"
            onClick={save}
            disabled={busy || !selected.length || !!blocked}
          >
            确认导入
          </button>
        </footer>
      )}
    </>
  );
}
function newBattle(): Battle {
  return {
    id: crypto.randomUUID(),
    mode: "",
    lobby: "",
    result: "other",
    weapon: "",
    stage: "",
    version: "",
    source: "手录",
  };
}
function EditPanel(props: Props) {
  const [item, setItem] = useState<Battle>(() => props.battle || newBattle());
  const [confirmed, setConfirmed] = useState(
    !!props.battle && (!props.battle.issue || !!props.battle.players),
  );
  const [error, setError] = useState("");
  const patch = (values: Partial<Battle>) => {
    setItem({ ...item, ...values });
    setError("");
  };
  const issue = validity(item, confirmed);
  const turf = item.mode === "nawabari" || item.mode === "tricolor";
  function select(k: "lobby" | "mode", options: Record<string, string>) {
    return (
      <label>
        {fieldNames[k]}
        <select
          value={item[k]}
          onChange={(e) => patch({ [k]: e.target.value })}
        >
          <option value="">未知</option>
          {item[k] && !Object.hasOwn(options, item[k]) && (
            <option value={item[k]}>{item[k]}</option>
          )}
          {Object.entries(options).map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const lists = useMemo(
    () =>
      Object.fromEntries(
        ["stage", "weapon", "version"].map((k) => [
          k,
          Array.from(
            new Set(
              props.profile.battles
                .map((b) => b[k as "stage" | "weapon" | "version"])
                .filter(Boolean),
            ),
          ),
        ]),
      ),
    [props.profile.battles],
  );
  function string(k: "stage" | "weapon" | "version") {
    return (
      <label>
        {fieldNames[k]}
        <input
          value={item[k]}
          list={"dt-" + k}
          onChange={(e) => patch({ [k]: e.target.value })}
        />
        <datalist id={"dt-" + k}>
          {lists[k].map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </label>
    );
  }
  function numeric(
    k:
      | "duration"
      | "kills"
      | "assists"
      | "deaths"
      | "specials"
      | "ink"
      | "ours"
      | "theirs",
  ) {
    const score = k === "ours" || k === "theirs";
    return (
      <label>
        {fieldNames[k]}
        {score && turf ? " (%)" : k === "duration" ? " (秒)" : ""}
        <input
          type="number"
          min={k === "duration" ? 1 : 0}
          max={score ? 100 : undefined}
          step={score && turf ? "any" : 1}
          value={item[k] ?? ""}
          placeholder="未知"
          onChange={(e) =>
            patch({
              [k]: e.target.value === "" ? undefined : e.target.valueAsNumber,
            })
          }
        />
      </label>
    );
  }
  function save() {
    if (
      !item.title?.trim() &&
      !item.time &&
      !item.stage &&
      !item.weapon &&
      !item.notes?.trim() &&
      !item.mode
    )
      return setError("请先填写标题、开局时间或比赛信息。");
    const b = {
      ...item,
      issue,
      ko: turf ? undefined : item.ko,
      scoreUnit: turf ? "%" : "分",
    };
    if (b.kills != null && b.assists != null)
      b.totalKills = b.kills + b.assists;
    else if (
      props.battle &&
      (b.kills !== props.battle.kills || b.assists !== props.battle.assists)
    )
      b.totalKills = undefined;
    if (b.players)
      b.players = b.players.map((t) =>
        t.map((p) =>
          p.me
            ? {
                ...p,
                weapon: b.weapon,
                kills: b.kills,
                assists: b.assists,
                deaths: b.deaths,
                specials: b.specials,
                ink: b.ink,
              }
            : p,
        ),
      );
    if (props.battle) {
      const changed = Object.keys(fieldNames).filter(
        (k) =>
          JSON.stringify(b[k as keyof Battle]) !==
          JSON.stringify(props.battle![k as keyof Battle]),
      );
      b.extra = {
        ...b.extra,
        手改字段: Array.from(
          new Set([...(b.extra?.["手改字段"]?.split(",") || []), ...changed]),
        ).join(","),
      };
    }
    props.update((p) => updateBattle(p, b));
    props.notify(issue ? "已归档 · " + issue : "对局已保存");
    props.close();
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <section className="dt-body">
        <div className="dt-fields">
          <label className="dt-wide">
            标题
            <input
              value={item.title ?? ""}
              placeholder="只填标题也能先记下来"
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <label>
            开局时间
            <input
              type="datetime-local"
              step="1"
              value={
                item.time != null
                  ? new Date(
                      item.time -
                        new Date(item.time).getTimezoneOffset() * 60000,
                    )
                      .toISOString()
                      .slice(0, 19)
                  : ""
              }
              onChange={(e) =>
                patch({
                  time: e.target.value ? Date.parse(e.target.value) : undefined,
                })
              }
            />
          </label>
          {numeric("duration")}
          {select("lobby", lobbies)}
          {select("mode", modes)}
          {string("stage")}
          {string("weapon")}
          {string("version")}
          <label>
            结果
            <select
              value={item.result}
              onChange={(e) =>
                patch({ result: e.target.value as Battle["result"] })
              }
            >
              <option value="other">其他 / 未知</option>
              <option value="win">胜</option>
              <option value="lose">负</option>
            </select>
          </label>
          {!turf && (
            <label>
              KO
              <select
                value={String(item.ko)}
                onChange={(e) =>
                  patch({
                    ko:
                      e.target.value === "undefined"
                        ? undefined
                        : e.target.value === "true",
                  })
                }
              >
                <option value="undefined">未知</option>
                <option value="true">KO</option>
                <option value="false">非 KO</option>
              </select>
            </label>
          )}
          {numeric("ours")}
          {numeric("theirs")}
          {numeric("kills")}
          {numeric("assists")}
          {numeric("deaths")}
          {numeric("specials")}
          {numeric("ink")}
        </div>
        {item.players && (
          <details>
            <summary>成员与掉线状态</summary>
            {item.players.map((t, i) => (
              <div key={i}>
                <p>
                  {["己方", "对方", "第三队"][i]} · {t.length} 人
                </p>
                {t.map((p, j) => {
                  function change(x: Partial<typeof p>) {
                    patch({
                      players: item.players?.map((team, ti) =>
                        ti === i
                          ? team.map((player, pi) =>
                              pi === j ? { ...player, ...x } : player,
                            )
                          : team,
                      ),
                    });
                  }
                  return (
                    <div className="dt-player" key={j}>
                      <input
                        aria-label="昵称"
                        placeholder="昵称"
                        value={p.name}
                        onChange={(e) => change({ name: e.target.value })}
                      />
                      <input
                        aria-label="成员武器"
                        value={p.me ? item.weapon : p.weapon}
                        placeholder="武器"
                        disabled={p.me}
                        onChange={(e) => change({ weapon: e.target.value })}
                      />
                      <select
                        aria-label="连接状态"
                        value={String(p.disconnected)}
                        onChange={(e) =>
                          change({
                            disconnected:
                              e.target.value === "undefined"
                                ? undefined
                                : e.target.value === "true",
                          })
                        }
                      >
                        <option value="undefined">未知</option>
                        <option value="false">正常</option>
                        <option value="true">掉线</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            ))}
          </details>
        )}
        <div className="dt-fields">
          <label className="dt-wide">
            标签
            <input
              defaultValue={item.tags?.join(" ")}
              placeholder="用空格或逗号分隔"
              onChange={(e) =>
                patch({
                  tags: e.target.value.split(/[\s,，]+/).filter(Boolean),
                })
              }
            />
          </label>
          <label className="dt-wide">
            笔记
            <textarea
              rows={2}
              value={item.notes || ""}
              onChange={(e) => patch({ notes: e.target.value })}
            />
          </label>
        </div>
        {!item.players && (
          <label className="dt-confirm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{" "}
            已确认双队完整、无人掉线
          </label>
        )}
        <p className={issue ? "dt-warning" : "muted"}>
          {issue ? "仅归档 · " + issue : "可计入双队统计"}
          {!item.duration ? " · 缺时长，不计每分钟指标" : ""}
        </p>
        {props.battle && (
          <p className="muted">
            修订后重新计算相关统计。{diff(props.battle, item)}
          </p>
        )}
        {error && (
          <div role="alert" className="dt-risk">
            {error}
          </div>
        )}
      </section>
      <footer>
        <button className="btn" type="button" onClick={props.close}>
          取消
        </button>
        <button className="btn primary" type="submit">
          <Check size={16} />
          保存对局
        </button>
      </footer>
    </form>
  );
}

function HistoryPanel(props: Props) {
  const { profile } = props;
  const [limit, setLimit] = useState(30);
  const [scope, setScope] = useState("");
  const revisions = profile.history
    .filter((r) => (scope ? r.id.startsWith(scope + ":") : r.before && r.after))
    .reverse();
  return (
    <section className="dt-body">
      <h3>导入批次</h3>
      {!profile.batches.length && <p className="muted">暂时没有导入记录。</p>}
      {profile.batches.map((b) => (
        <div key={b.id} className="dt-preview">
          <div>
            {day(b.time)}
            <br />
            {clock(b.time)}
          </div>
          <div>
            <strong>{b.name}</strong>
            <p className="muted">{b.message}</p>
            {!b.message?.startsWith("已撤销") && (
              <div className="row">
                <button className="btn" onClick={() => props.openBatch(b.id)}>
                  查看本批对局
                </button>
                <button className="btn" onClick={() => setScope(b.id)}>
                  查看修订 · {b.count}
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    if (
                      confirm(
                        "撤销此批次？未修改的新增记录将移除。后续修订、笔记与媒体关联会保留，需重新确认有效性。",
                      )
                    ) {
                      props.update((p) => undoBatch(p, b.id));
                      props.notify("已撤销导入");
                      setScope("");
                    }
                  }}
                >
                  <Undo2 size={14} />
                  撤销批次
                </button>
              </div>
            )}
          </div>
        </div>
      ))}
      <div className="dt-between">
        <h3>
          {scope ? "本批记录" : "字段修订"} · {revisions.length}
        </h3>
        {scope && (
          <button className="btn" onClick={() => setScope("")}>
            全部修订
          </button>
        )}
      </div>
      {revisions.slice(0, limit).map((r) => {
        const b = r.after || r.before;
        if (!b) return null;
        const current = profile.battles.find((x) => x.id === b.id);
        return (
          <div className="dt-preview" key={r.id}>
            <div>
              {day(r.time)}
              <br />
              {clock(r.time)}
            </div>
            <div>
              <strong>
                {r.label} · {title(b)}
              </strong>
              {r.before && r.after && (
                <p className="muted">
                  {diff(r.before, r.after) || "来源关联变更"}
                </p>
              )}
              {current && (
                <div className="row">
                  <button
                    className="btn"
                    onClick={() => {
                      props.close();
                      props.detail(b.id);
                    }}
                  >
                    打开对局
                  </button>
                  {r.before && (
                    <button
                      className="btn"
                      onClick={() => {
                        if (
                          confirm(
                            "恢复到此修订前的战绩和来源？保留当前笔记、收藏与标签。恢复操作也将记入历史。",
                          )
                        ) {
                          const restored = restoreRevision(current, r);
                          props.update((p) =>
                            updateBattle(p, restored, "恢复修订"),
                          );
                          props.notify("已恢复战绩");
                        }
                      }}
                    >
                      恢复修订前
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
      {revisions.length > limit && (
        <button className="btn" onClick={() => setLimit(limit + 50)}>
          显示更多
        </button>
      )}
    </section>
  );
}
export function DataTools(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={props.mode === "import" ? "dt-modal dt-importer" : "dt-modal"}
      ref={ref}
      aria-labelledby="dt-title"
      onCancel={props.close}
    >
      {props.mode !== "import" && (
        <header>
          <h2 id="dt-title">
            {props.mode === "edit"
              ? props.battle
                ? "修订对局"
                : "手记一局"
              : "批次与修订"}
          </h2>
          <button className="btn" aria-label="关闭" onClick={props.close}>
            <X size={18} />
          </button>
        </header>
      )}
      {props.mode === "edit" ? (
        <EditPanel {...props} />
      ) : props.mode === "import" ? (
        <ImportPanel {...props} />
      ) : (
        <HistoryPanel {...props} />
      )}
    </dialog>
  );
}

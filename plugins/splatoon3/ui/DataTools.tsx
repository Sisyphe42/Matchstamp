import { term } from "../i18n/game";
import { batchName } from "../i18n/history";
import { getLanguage, msg, uiLabel } from "../i18n";
import { leap } from "../assets/previewImages";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CloudDownload,
  Download,
  FileJson,
  FolderOpen,
  LoaderCircle,
  Search,
  Video,
  X,
} from "lucide-react";
import {
  commitImport,
  parseInput,
  planImport,
  planWrites,
  template,
  updateBattle,
  validity,
} from "../import/importer";
import {
  mergeCursor,
  CommunityPanel,
  type BackfillMeta,
  type Site,
} from "./CommunityPanel";
import { PublicData } from "./PublicData";
import { importLimit, readImportFile } from "../import/importFile";
import { isLoopback, webSyncAvailable } from "../network";
import { loadBackfill, saveBackfill } from "../import/communitySync";
import {
  commitCoopImport,
  coopRuleName,
  isSplatNetCoop,
  isStatInkCoop,
  parseSplatNetCoop,
  parseStatInkCoop,
  planCoopImport,
  type CoopPlanItem,
  type ParsedCoop,
} from "../import/coopImport";
import type { AutoSyncPrefs } from "../import/autoSync";
import { isSplatNet, parseSplatNet } from "../import/splatnetExport";
import type { Choice, PlanItem, Parsed } from "../import/importer";
import { clock, day, type Actions, type Battle } from "../../../sdk/compat";
import { lobbies, modes, modeName } from "../model/labels";
import { RuleIcon } from "./RuleIcon";
import { battleStageName } from "./stageArt";
import "./data.css";
import { diff, fieldNames, coopChangeLabels } from "../model/battleChanges";
import { HistoryPanel } from "./HistoryPanel";
import {
  SplashcatPanel,
  saveSplashProgress,
  type SplashProgress,
} from "./SplashcatPanel";
import { MatchReview } from "./MatchReview";
import { reviewImport, type ImportReview } from "../import/importIdentity";
import { practiceImport } from "../onboarding/practice";

export type ImportSite = "file" | "splashcat.ink" | Site;

type Props = Actions & {
  mode: "import" | "edit" | "history";
  battle?: Battle;
  initialKind?: "vs" | "coop";
  initialSite?: ImportSite;
  close: () => void;
  onImported: (batch: string, count: number, note?: string) => void;
  onCoopImported?: (batch: string, count: number) => void;
  openBatch: (batch: string) => void;
  openRotations: () => void;
  autoSyncPrefs?: AutoSyncPrefs;
  onAutoSyncPrefsChange?: (next: AutoSyncPrefs) => void;
  onCheckAutoSync?: () => void;
};
const marker = "ink-import-pending";
function downloadTemplate() {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(template, null, 2)], { type: "application/json" }),
  );
  link.download = msg("手录模板.json");
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}
function IdentityAlert({
  warning,
  cancel,
  review,
}: {
  warning: NonNullable<ImportReview["warning"]>;
  cancel: () => void;
  review: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="dt-identity-alert"
      role="alertdialog"
      ref={dialog}
      aria-labelledby="identity-title"
      aria-describedby="identity-detail"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }}
    >
      <h3 id="identity-title">
        <AlertTriangle size={22} aria-hidden />
        {warning.title}
      </h3>
      <div id="identity-detail">
        <dl>
          <dt>{msg("档案中")}</dt>
          <dd>
            <bdi>{warning.previous}</bdi>
          </dd>
          <dt>{msg("本次导入")}</dt>
          <dd>
            <bdi>{warning.incoming}</bdi>
          </dd>
        </dl>
        <p>
          {warning.kind === "tag" &&
            msg("跨平台无法核对账号，改名也可能导致名牌不同。")}
          {msg(
            "不同玩家的记录会合并统计。建议切换档案，或继续核对后选择「强行导入」。",
          )}
        </p>
      </div>
      <div className="dt-identity-actions">
        <button className="btn primary" onClick={cancel}>
          {msg("取消导入")}
        </button>
        <button className="btn" onClick={review}>
          {msg("继续核对")}
        </button>
      </div>
    </dialog>
  );
}

function ImportPanel(props: Props) {
  const [identity, setIdentity] = useState<ImportReview>({});
  const [reviewed, setReviewed] = useState(false);
  const [rename, setRename] = useState(false);
  const { warning, suggestedName } = identity;
  const decision = {
    approvedMismatch: reviewed ? warning?.key : undefined,
    renameTo: rename ? suggestedName : undefined,
  };
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [coopPlan, setCoopPlan] = useState<CoopPlanItem[]>([]);
  const [coopFilter, setCoopFilter] = useState<"all" | CoopPlanItem["type"]>(
    "all",
  );
  const [splash, setSplash] = useState<SplashProgress>();
  const [backfillMeta, setBackfillMeta] = useState<BackfillMeta | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [blocked, setBlocked] = useState("");
  const [busy, setBusy] = useState(false);
  const [readStatus, setReadStatus] = useState("");
  const [drag, setDrag] = useState(false);
  const [fileProgress, setFileProgress] = useState("");
  const body = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [interrupted, setInterrupted] = useState(
    () => !props.practice && !!sessionStorage.getItem(marker),
  );
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [limit, setLimit] = useState(40);
  const [filter, setFilter] = useState("all");
  const generation = useRef(0);
  const pendingWrite = useRef(false);
  useEffect(
    () => () => {
      generation.current++;
      if (!props.practice && !pendingWrite.current)
        sessionStorage.removeItem(marker);
    },
    [],
  );
  const local =
    !props.practice &&
    Boolean(import.meta.env.LOCAL_SYNC) &&
    location.protocol === "http:" &&
    isLoopback(location.host);
  const online = local || (!props.practice && webSyncAvailable());
  const [site, setSite] = useState<ImportSite>(() =>
    online && props.initialSite ? props.initialSite : "file",
  );
  const reviewingCoop = coopPlan.length > 0;
  const reviewing = plan.length > 0 || reviewingCoop;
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
  function reset() {
    generation.current++;
    setIdentity({});
    setReviewed(false);
    setRename(false);
    setInterrupted(false);
    setReadStatus("");
    setFileProgress("");
    setDrag(false);
    if (!props.practice) sessionStorage.removeItem(marker);
    setBusy(false);
    setPlan([]);
    setCoopPlan([]);
    setCoopFilter("all");
    setBackfillMeta(null);
    setSplash(undefined);
    setErrors([]);
    setBlocked("");
    setName("");
    setFilter("all");
    setLimit(40);
    setChoices({});
  }
  function preview(name: string, { rows, errors }: Parsed, status = "") {
    setCoopPlan([]);
    setReadStatus(status);
    setName(name);
    setErrors(errors);
    try {
      const result = planImport(props.profile.battles, rows, "preview");
      setIdentity(props.practice ? {} : reviewImport(props.profile, rows));
      setReviewed(false);
      setRename(false);
      setPlan(result);
      if (
        result.some((i) => i.type === "repeat") &&
        result.some((i) => i.type !== "repeat")
      )
        setFilter("changes");
      if (props.practice) return;
      if (result.length) sessionStorage.setItem(marker, "1");
      else sessionStorage.removeItem(marker);
    } catch (error) {
      if (!props.practice) sessionStorage.removeItem(marker);
      setBlocked(
        error instanceof Error
          ? error.message
          : msg("无法校验账号，请检查来源。"),
      );
    }
  }
  function previewCoop(
    nextName: string,
    { rows, errors: nextErrors }: ParsedCoop,
    status = "",
  ) {
    setPlan([]);
    setBackfillMeta(null);
    setReadStatus(status);
    setName(nextName);
    setErrors(nextErrors);
    let result: CoopPlanItem[];
    try {
      result = planCoopImport(props.profile.coops ?? [], rows, "preview");
      setIdentity(props.practice ? {} : reviewImport(props.profile, rows));
      setReviewed(false);
      setRename(false);
    } catch (error) {
      setCoopPlan([]);
      sessionStorage.removeItem(marker);
      setBlocked(
        error instanceof Error ? error.message : msg("无法校验账号。"),
      );
      return;
    }
    setCoopPlan(result);
    if (
      result.some((i) => i.type === "repeat") &&
      result.some((i) => i.type === "new") &&
      result.every((i) => i.type === "repeat" || i.type === "new")
    )
      setCoopFilter("new");
    else setCoopFilter("all");
    if (result.length) sessionStorage.setItem(marker, "1");
    else sessionStorage.removeItem(marker);
  }
  async function load(list: FileList | null) {
    if (!list?.length) return;
    const files = Array.from(list);
    reset();
    const request = generation.current;
    setBusy(true);
    const parsed: Parsed = { rows: [], errors: [] };
    const coopParsed: ParsedCoop = { rows: [], errors: [] };
    const fileErrors: string[] = [];
    let detectedKind: "vs" | "coop" | null = null;
    let mixed = false;
    let remaining = importLimit;
    sessionStorage.setItem(marker, "1");
    try {
      if (files.reduce((n, f) => n + f.size, 0) > importLimit) {
        setBlocked(msg("文件合计超过 128 MB，请分批导入。"));
        sessionStorage.removeItem(marker);
        return;
      }
      for (const [i, file] of files.entries()) {
        setFileProgress(
          files.length > 1
            ? msg("正在检查 {0} / {1} 个文件", i + 1, files.length)
            : msg("正在检查文件…"),
        );
        try {
          if (!/[.](?:json|jsonl|ndjson|gz|gzip)$/i.test(file.name))
            throw Error(msg("请选择 JSON 战绩文件。"));
          const raw = new Uint8Array(await file.arrayBuffer());
          if (request !== generation.current) return;
          const { input, size, errors } = readImportFile(raw, remaining);
          remaining -= size;
          for (const error of errors)
            fileErrors.push(file.name + " · " + error);
          const splatCoop = isSplatNetCoop(input);
          const statCoop = !splatCoop && isStatInkCoop(input);
          const splatVs = !splatCoop && !statCoop && isSplatNet(input);
          if (files.length > 1) {
            if (!splatCoop && !splatVs)
              throw Error(
                msg(
                  "多选支持 s3si.ts、s3s 和 nxapi 的同类逐局文件，其他格式请单独导入。",
                ),
              );
            const fileKind = splatCoop ? "coop" : "vs";
            if (detectedKind && detectedKind !== fileKind) {
              mixed = true;
              break;
            }
            detectedKind = fileKind;
            if (splatCoop) {
              const result = await parseSplatNetCoop(input);
              if (request !== generation.current) return;
              for (const row of result.rows) coopParsed.rows.push(row);
              for (const issue of result.errors)
                coopParsed.errors.push(file.name + " · " + issue);
            } else {
              const result = await parseSplatNet(input);
              if (request !== generation.current) return;
              for (const row of result.rows) parsed.rows.push(row);
              for (const issue of result.errors)
                parsed.errors.push(file.name + " · " + issue);
            }
          } else if (splatCoop || statCoop) {
            detectedKind = "coop";
            const result = splatCoop
              ? await parseSplatNetCoop(input)
              : parseStatInkCoop(input);
            if (request !== generation.current) return;
            for (const row of result.rows) coopParsed.rows.push(row);
            for (const issue of result.errors)
              coopParsed.errors.push(file.name + " · " + issue);
          } else {
            detectedKind = "vs";
            const result = splatVs
              ? await parseSplatNet(input)
              : parseInput(input);
            if (request !== generation.current) return;
            for (const row of result.rows) parsed.rows.push(row);
            for (const issue of result.errors)
              parsed.errors.push(file.name + " · " + issue);
          }
        } catch (e) {
          if (request !== generation.current) return;
          const reason =
            e instanceof SyntaxError
              ? msg("JSON 语法错误，请检查括号、逗号与编码。")
              : e instanceof Error
                ? e.message
                : msg("无法打开文件");
          fileErrors.push(file.name + " · " + uiLabel(reason));
        }
      }
      if (mixed) {
        setBlocked(
          msg("不能同时多选对战（VS）和打工（COOP）文件，请分开导入。"),
        );
        sessionStorage.removeItem(marker);
        return;
      }
      if (detectedKind === "coop") {
        previewCoop(
          files.length === 1
            ? files[0].name
            : "SplatNet 3 打工 · " + files.length + " 个文件",
          {
            rows: coopParsed.rows,
            errors: [...coopParsed.errors, ...fileErrors],
          },
        );
      } else {
        preview(
          files.length === 1
            ? files[0].name
            : "SplatNet 3 · " + files.length + " 个文件",
          {
            rows: parsed.rows,
            errors: [...parsed.errors, ...fileErrors],
          },
        );
      }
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
  const writes = useMemo(() => planWrites(plan, choices), [plan, choices]);
  function writeSummary(i: PlanItem) {
    const write = writes.get(i);
    return write?.before ? diff(write.before, write.after) : "";
  }
  const archiveReasons = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { row } of plan) {
      if (row.issue) counts.set(row.issue, (counts.get(row.issue) ?? 0) + 1);
    }
    return Array.from(counts).sort((a, b) => b[1] - a[1]);
  }, [plan]);
  const filtered =
    filter === "all"
      ? plan
      : filter === "changes"
        ? plan.filter((i) => i.type !== "repeat")
        : filter === "archive"
          ? plan.filter((i) => i.row.issue)
          : filter.startsWith("issue:")
            ? plan.filter((i) => i.row.issue === filter.slice(6))
            : plan.filter((i) => i.type === filter);
  const repeats = plan.filter((i) => i.type === "repeat").length;
  const excluded = plan.filter((i) => i.row.issue).length;
  const pending = plan.filter(
    (i) => i.type === "candidate" && !choices[i.line],
  ).length;
  const repeatOnly =
    !reviewingCoop &&
    reviewing &&
    plan.every((i) => i.type === "repeat") &&
    !errors.length;
  const coopNewCount = coopPlan.filter((i) => i.type === "new").length;
  const coopRepeatCount = coopPlan.filter((i) => i.type === "repeat").length;
  const coopUpdateCount = coopPlan.filter((i) => i.type === "update").length;
  const coopConflictCount = coopPlan.filter(
    (i) => i.type === "conflict",
  ).length;
  const coopWrites = coopNewCount + coopUpdateCount;
  const coopRepeatOnly =
    reviewingCoop && !coopWrites && !coopConflictCount && !errors.length;
  const coopFiltered =
    coopFilter === "all"
      ? coopPlan
      : coopPlan.filter((i) => i.type === coopFilter);
  const fileInput = useRef<HTMLInputElement>(null);
  function saveProgress(meta: BackfillMeta, coop: boolean) {
    const id = (coop ? "coop:" : "") + props.profile.id;
    saveBackfill(id, mergeCursor(loadBackfill(id), meta));
  }
  function save() {
    if (!writes.size || blocked || busy) return;
    let batch = "";
    const message = report + " · 跳过待确认 " + pending;
    const activeBackfill = backfillMeta;
    try {
      props.update(
        (p) => {
          batch = commitImport(p, plan, name, choices, message, decision);
        },
        () => {
          sessionStorage.removeItem(marker);
          let note: string | undefined;
          if (activeBackfill) {
            saveProgress(activeBackfill, false);
            note = activeBackfill.reachedEnd
              ? msg("已完成公开历史补录")
              : msg("可在导入中继续第 {0} 页补录", activeBackfill.nextPage);
          }
          if (splash) note = saveSplashProgress(props.profile.id, splash);
          props.onImported(batch, writes.size, note);
        },
      );
    } catch (error) {
      setBlocked(
        error instanceof Error ? error.message : msg("无法导入，请重试。"),
      );
      return;
    }
    pendingWrite.current = true;
    props.close();
  }
  function saveCoop() {
    if (!coopWrites || blocked || busy) return;
    let result = { batch: "", added: 0, updated: 0 };
    try {
      props.update(
        (p) => {
          result = commitCoopImport(p, coopPlan, name, decision);
        },
        () => {
          sessionStorage.removeItem(marker);
          if (backfillMeta) saveProgress(backfillMeta, true);
          const written = result.added + result.updated;
          if (written > 0) {
            if (props.onCoopImported) {
              props.onCoopImported(result.batch, written);
            } else {
              props.notify(msg("已导入 {0} 条打工记录", written));
            }
          }
        },
      );
    } catch (error) {
      setBlocked(
        error instanceof Error ? error.message : msg("无法导入，请重试。"),
      );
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
  function chooseCoopFilter(key: "all" | CoopPlanItem["type"]) {
    setCoopFilter(key);
    setLimit(40);
    if (body.current) body.current.scrollTop = 0;
  }
  const tabs = [
    ["file", msg("本地文件"), FolderOpen],
    ["stat.ink", msg("stat.ink 同步"), CloudDownload],
    ["splashcat.ink", msg("Splashcat 同步"), CloudDownload],
    ["sendou.ink", msg("Sendou 查询"), Search],
  ] as const;
  return (
    <>
      <header className="dt-heading">
        {reviewing && (
          <button
            aria-label={site === "file" ? msg("返回选文件") : msg("调整同步")}
            onClick={reset}
          >
            <ArrowLeft size={19} />
          </button>
        )}
        <h2 id="dt-title" ref={heading} tabIndex={-1}>
          {reviewingCoop
            ? msg("核对打工记录")
            : reviewing
              ? msg("核对战绩")
              : site === "sendou.ink"
                ? msg("查询选手与比赛")
                : msg("导入战绩")}
        </h2>
        {site !== "sendou.ink" && (
          <span className="dt-destination" title={props.profile.name}>
            {msg("至 {0}", props.profile.name)}
          </span>
        )}
        <button aria-label={msg("关闭")} onClick={props.close}>
          <X size={19} />
        </button>
      </header>
      {online && !reviewing && (
        <div className="dt-sources" role="group" aria-label={msg("导入来源")}>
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
              <strong>{batchName(name)}</strong>
              <small>
                {reviewingCoop ? (
                  <>
                    {uiLabel(readStatus || coopPlan[0].row.source || "")}
                    {coopPlan[0].row.account &&
                      " " + msg("· 账号 {0}", coopPlan[0].row.account)}
                  </>
                ) : (
                  <>
                    {uiLabel(readStatus || plan[0].row.source || "")}
                    {plan[0].row.account &&
                      " " + msg("· 账号 {0}", plan[0].row.account)}
                  </>
                )}
              </small>
            </div>
            <button
              type="button"
              onClick={() =>
                site === "file" ? fileInput.current?.click() : reset()
              }
            >
              {site === "file" ? msg("更换文件") : msg("修改范围")}
            </button>
          </div>
          {backfillMeta?.partialError && (
            <div role="status" className="dt-partial-banner">
              {msg(
                "第 {0} 页读取失败（ {1}），已保留前 {2}",
                backfillMeta.failedPage,
                backfillMeta.partialError,
                backfillMeta.pagesRead,
              )}{" "}
              {msg(
                "页记录，导入后下次可从第 {0} 页继续。",
                backfillMeta.failedPage,
              )}
            </div>
          )}
          {splash && !writes.size && !blocked && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                props.notify(saveSplashProgress(props.profile.id, splash));
                props.close();
              }}
            >
              {repeatOnly ? msg("保存本批核对进度") : msg("跳过本批并保存进度")}
            </button>
          )}
          {backfillMeta && (repeatOnly || coopRepeatOnly) && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                saveProgress(backfillMeta, reviewingCoop);
                props.notify(msg("已保存补录进度"));
                props.close();
              }}
            >
              {msg("保存本批核对进度")}
            </button>
          )}
          {repeatOnly && (
            <div role="status" className="dt-repeat">
              <CheckCircle2 size={17} />
              {msg("这批战绩都已导入，无需重复写入。")}
            </div>
          )}
          {coopRepeatOnly && (
            <div role="status" className="dt-repeat">
              <CheckCircle2 size={17} />
              {msg("这批打工记录都已导入，无需重复写入。")}
            </div>
          )}
          {reviewingCoop ? (
            <div
              className="dt-chips"
              role="group"
              aria-label={msg("筛选打工预览")}
            >
              {(
                [
                  { key: "all", label: msg("全部"), n: coopPlan.length },
                  { key: "new", label: msg("新增"), n: coopNewCount },
                  { key: "update", label: msg("补全"), n: coopUpdateCount },
                  { key: "conflict", label: msg("冲突"), n: coopConflictCount },
                  { key: "repeat", label: msg("重复"), n: coopRepeatCount },
                ] as const
              )
                .filter((c) => c.n > 0)
                .map((c) => (
                  <button
                    key={c.key}
                    aria-pressed={coopFilter === c.key}
                    onClick={() => chooseCoopFilter(c.key)}
                  >
                    {uiLabel(c.label)} {c.n}
                  </button>
                ))}
            </div>
          ) : (
            <div className="dt-chips" role="group" aria-label={msg("筛选预览")}>
              {[
                { key: "all", label: msg("全部"), n: plan.length },
                {
                  key: "changes",
                  label: msg("非重复"),
                  n: repeats ? plan.length - repeats : 0,
                },
                ...counts,
                { key: "archive", label: msg("仅归档"), n: excluded },
              ]
                .filter((c) => c.n > 0)
                .map((c) => (
                  <button
                    key={c.key}
                    aria-pressed={
                      filter === c.key ||
                      (c.key === "archive" && filter.startsWith("issue:"))
                    }
                    onClick={() => chooseFilter(c.key)}
                    data-guide={c.key === "repeat" ? "repeat" : undefined}
                  >
                    {uiLabel(c.label)} {c.n}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
      <section
        ref={body}
        className={"dt-body dt-import" + (reviewing ? " dt-review" : "")}
      >
        {reviewing && warning && (
          <div className="dt-identity-warning">
            <AlertTriangle size={18} aria-hidden />
            <div>
              <strong>{warning.title}</strong>
              <div>
                {msg("档案中为")} <bdi>{warning.previous}</bdi>
                {msg("，本次为")} <bdi>{warning.incoming}</bdi>
                {msg("。强行导入会合并统计。")}
              </div>
            </div>
          </div>
        )}
        {reviewing && suggestedName && (
          <label className="dt-rename">
            <input
              type="checkbox"
              checked={rename}
              onChange={(e) => setRename(e.target.checked)}
            />
            <span>
              {msg("导入时将「我的档案」改为「")}
              <bdi>{suggestedName}</bdi>」
            </span>
          </label>
        )}
        {interrupted && (
          <p className="dt-warning">
            {msg("上次导入可能中断。请先检查已保存的批次。")}
          </p>
        )}
        {site === "file" ? (
          <>
            <input
              type="file"
              multiple
              ref={fileInput}
              accept=".json,.jsonl,.ndjson,.gz,.gzip,application/json"
              hidden
              onChange={(e) => {
                void load(e.currentTarget.files);
                e.currentTarget.value = "";
              }}
            />
            {!reviewing && (
              <>
                <button
                  lang={getLanguage()}
                  className={"dt-drop" + (drag ? " dragging" : "")}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (props.practice)
                      preview(msg("练习战绩.json"), {
                        rows: practiceImport(props.profile),
                        errors: [],
                      });
                    else fileInput.current?.click();
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!busy) setDrag(true);
                  }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDrag(false);
                    if (!busy && !props.practice)
                      void load(e.dataTransfer.files);
                  }}
                >
                  <img alt="" draggable={false} src={leap} />
                  <strong>
                    {props.practice
                      ? msg("练习战绩.json · 2 局对战")
                      : busy
                        ? fileProgress
                        : drag
                          ? msg("松开以预览战绩")
                          : msg("选择或拖入战绩文件")}
                  </strong>
                  <span>
                    {msg("stat.ink JSON / JSONL / Gzip、手录模板")}
                    <br />
                    {msg("s3si.ts、s3s、nxapi 对战或打工详情（可多选）")}
                  </span>
                  <b>
                    {busy ? (
                      <LoaderCircle className="dt-spin" size={16} />
                    ) : (
                      <FolderOpen size={16} />
                    )}
                    {props.practice
                      ? msg("预览练习记录")
                      : busy
                        ? msg("检查中")
                        : msg("选择文件")}
                  </b>
                </button>
                {local && <PublicData openRotations={props.openRotations} />}
                <div className="dt-between dt-file-tools">
                  <button onClick={downloadTemplate}>
                    <Download size={16} />
                    {msg("下载手录模板")}
                  </button>
                  {busy ? (
                    <button className="btn" onClick={reset}>
                      {msg("取消读取")}
                    </button>
                  ) : (
                    <button onClick={() => props.goto("media")}>
                      <Video size={17} />
                      {msg("去媒体库导入录像或截图")}
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        ) : (
          <div hidden={reviewing}>
            {site === "splashcat.ink" ? (
              <SplashcatPanel
                profile={props.profile}
                reset={reset}
                preview={({ name, parsed, status }, progress) => {
                  setSplash(progress);
                  preview(name, parsed, status);
                }}
              />
            ) : (
              <CommunityPanel
                site={site}
                initialKind={props.initialKind}
                key={JSON.stringify([props.profile.id, site])}
                profileId={props.profile.id}
                batches={props.profile.batches}
                battles={props.profile.battles}
                coops={props.profile.coops ?? []}
                reset={reset}
                preview={preview}
                previewCoop={previewCoop}
                onBackfillResult={(meta) => setBackfillMeta(meta)}
                autoSyncPrefs={props.autoSyncPrefs}
                onAutoSyncPrefsChange={props.onAutoSyncPrefsChange}
                onCheckAutoSync={props.onCheckAutoSync}
              />
            )}
          </div>
        )}
        {blocked && (
          <p role="alert" className="dt-warning">
            {uiLabel(blocked)}
          </p>
        )}
        {!!errors.length && (
          <details open className="dt-warning">
            <summary>
              {msg("未导入 {0} 项", errors.length)}
              {reviewing ? msg("，其余记录可继续核对") : ""}
            </summary>
            <div className="dt-errors">
              {errors.slice(0, limit).map((error, i) => (
                <div key={i}>{uiLabel(error)}</div>
              ))}
              {errors.length > limit && (
                <button className="btn" onClick={() => setLimit(limit + 100)}>
                  {msg("显示更多")}
                </button>
              )}
            </div>
          </details>
        )}
        {site === "file" && !reviewing && (
          <details className="dt-manual">
            <summary>{msg("怎样准备手录文件？")}</summary>
            <p>
              {msg(
                "复制模板中的比赛对象，每局使用不同 id。time 填带时区的开局时间，duration 为秒。kills 填纯击倒，无法确认的数字请删除。确认双队完整且无掉线后，才将 confirmed 填为 true。",
              )}
            </p>
            <p>
              {msg("规则")}
              {Object.entries(modes)
                .map(([k, v]) => k + " " + term(v))
                .join(" / ")}
            </p>
            <p>
              {msg("模式")}
              {Object.entries(lobbies)
                .map(([k, v]) => k + " " + term(v))
                .join(" / ")}
            </p>
          </details>
        )}
        {reviewingCoop && (
          <>
            {coopFiltered.slice(0, limit).map((item, idx) => {
              const shift = item.row;
              const outcomeText =
                shift.cleared == null
                  ? msg("结果未知")
                  : shift.cleared
                    ? msg("通关")
                    : shift.clearedWaves !== undefined
                      ? msg("W{0} 失败", shift.clearedWaves + 1)
                      : msg("失败");
              return (
                <div
                  key={shift.id + "-" + idx}
                  className={"dt-record dt-coop-record " + item.type}
                >
                  <span className="dt-kind">
                    {
                      {
                        new: msg("新增"),
                        repeat: msg("重复"),
                        update: msg("补全"),
                        conflict: msg("冲突"),
                      }[item.type]
                    }
                  </span>
                  <div className="dt-game">
                    <div>
                      <strong>
                        {shift.private && msg("私人 ·") + " "}
                        {term(shift.stage)}
                      </strong>
                      {item.next && item.match && (
                        <div>
                          {msg("补全 ·")}{" "}
                          {coopChangeLabels(item.match, item.next)}
                        </div>
                      )}
                      {item.reason && <span>{uiLabel(item.reason)}</span>}
                      <span>
                        {term(coopRuleName(shift))}
                        {shift.hazardLevel !== undefined
                          ? " " + msg("· 危险度 {0}%", shift.hazardLevel)
                          : ""}
                        {shift.king
                          ? " · " +
                            shift.king +
                            (shift.kingDefeated === true
                              ? msg("（击倒）")
                              : shift.kingDefeated === false
                                ? msg("（未击倒）")
                                : "")
                          : ""}
                      </span>
                    </div>
                  </div>
                  <span className="dt-weapon">
                    {msg("金鲑鱼卵")} {shift.goldenEggs ?? "—"}
                  </span>
                  <span
                    className={
                      "dt-outcome " +
                      (shift.cleared == null
                        ? ""
                        : shift.cleared
                          ? "win"
                          : "lose")
                    }
                  >
                    {outcomeText}
                  </span>
                  <span className="dt-when">
                    {shift.time
                      ? day(shift.time) + " " + clock(shift.time)
                      : msg("时间未记录")}
                  </span>
                </div>
              );
            })}
            {coopFiltered.length > limit && (
              <button
                className="btn dt-more"
                onClick={() => setLimit(limit + 100)}
              >
                {msg("再显示")} {Math.min(100, coopFiltered.length - limit)}{" "}
                {msg("条")}
              </button>
            )}
          </>
        )}
        {reviewing && !reviewingCoop && (
          <>
            {!!excluded && (
              <div className="dt-reasons muted">
                {site === "file" ? msg("文件中有") : msg("本次有")} {excluded}{" "}
                {msg("条仅归档，不计入双队统计。")}
                <div role="group" aria-label={msg("按仅归档原因筛选")}>
                  {archiveReasons.map(([reason, count]) => (
                    <button
                      key={reason}
                      aria-pressed={filter === "issue:" + reason}
                      onClick={() =>
                        chooseFilter(
                          filter === "issue:" + reason
                            ? "archive"
                            : "issue:" + reason,
                        )
                      }
                    >
                      {uiLabel(reason)} {count}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {plan.some((i) => i.type === "conflict") && (
              <p className="muted">
                {msg("冲突记录会跳过，保留档案中的数据。")}
              </p>
            )}
            {filtered.slice(0, limit).map((i) => (
              <div key={i.line} className={"dt-record " + i.type}>
                <span className="dt-kind">{uiLabel(labels[i.type])}</span>
                <div className="dt-game">
                  <RuleIcon mode={i.row.mode} />
                  <div>
                    <strong>{i.row.title || term(modeName(i.row.mode))}</strong>
                    <span>
                      {term(battleStageName(i.row)) || msg("场地未记录")}
                    </span>
                  </div>
                </div>
                <span className="dt-weapon">
                  {term(i.row.weapon) || msg("武器未记录")}
                </span>
                <span className={"dt-outcome " + i.row.result}>
                  {i.row.result === "win"
                    ? msg("胜")
                    : i.row.result === "lose"
                      ? msg("负")
                      : msg("其他")}
                </span>
                <span className="dt-when">
                  {i.row.time
                    ? day(i.row.time) + " " + clock(i.row.time)
                    : msg("时间未记录")}
                </span>
                {i.row.issue && (
                  <div className="dt-risk">
                    {msg("仅归档 · {0}", uiLabel(i.row.issue))}
                  </div>
                )}
                {i.type !== "candidate" && !!i.fields?.length && i.target && (
                  <div className="dt-diff">
                    {i.type === "update"
                      ? writeSummary(i) || msg("已由本批其他记录补全")
                      : diff(i.target, i.row, i.fields) ||
                        msg("来源数据有差异")}
                  </div>
                )}
                {i.type === "candidate" && (
                  <MatchReview
                    item={i}
                    choice={choices[i.line]}
                    summary={writeSummary(i)}
                    onChange={(choice) => {
                      setChoices((current) => {
                        const next = { ...current };
                        if (choice) next[i.line] = choice;
                        else delete next[i.line];
                        return next;
                      });
                    }}
                  />
                )}
              </div>
            ))}
            {filtered.length > limit && (
              <button
                className="btn dt-more"
                onClick={() => setLimit(limit + 100)}
              >
                {msg("再显示")} {Math.min(100, filtered.length - limit)}{" "}
                {msg("条")}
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
                ? msg("无法导入")
                : reviewingCoop
                  ? coopWrites
                    ? msg("将写入 {0} 条打工记录", coopWrites)
                    : msg("没有待写入的打工记录")
                  : writes.size
                    ? msg("将写入 {0} 条", writes.size)
                    : msg("没有待写入的战绩")}
            </strong>
            {!reviewingCoop && !!pending && (
              <button onClick={() => chooseFilter("candidate")}>
                {msg("{0} 条疑似同局默认跳过", pending)}
              </button>
            )}
          </div>
          <button className="btn" onClick={props.close}>
            {msg("取消")}
          </button>
          <button
            className={warning ? "btn dt-force" : "btn primary"}
            onClick={reviewingCoop ? saveCoop : save}
            disabled={
              busy ||
              (!!warning && !reviewed) ||
              (reviewingCoop ? !coopWrites : !writes.size) ||
              !!blocked
            }
          >
            {warning ? msg("强行导入") : msg("确认导入")}
          </button>
        </footer>
      )}
      {reviewing && warning && !reviewed && (
        <IdentityAlert
          warning={warning}
          cancel={reset}
          review={() => {
            setReviewed(true);
            requestAnimationFrame(() => heading.current?.focus());
          }}
        />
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
        {uiLabel(fieldNames[k])}
        <select
          value={item[k]}
          onChange={(e) => patch({ [k]: e.target.value })}
        >
          <option value="">{msg("未知")}</option>
          {item[k] && !Object.hasOwn(options, item[k]) && (
            <option value={item[k]}>{item[k]}</option>
          )}
          {Object.entries(options).map(([v, name]) => (
            <option key={v} value={v}>
              {term(name)}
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
        {uiLabel(fieldNames[k])}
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
        {uiLabel(fieldNames[k])}
        {score && turf ? " (%)" : k === "duration" ? " " + msg("(秒)") : ""}
        <input
          type="number"
          min={k === "duration" ? 1 : 0}
          max={score ? 100 : undefined}
          step={score && turf ? "any" : 1}
          value={item[k] ?? ""}
          placeholder={msg("未知")}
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
      return setError(msg("请先填写标题、开局时间或比赛信息。"));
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
    props.notify(
      issue ? msg("已归档 · {0}", uiLabel(issue)) : msg("对局已保存"),
    );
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
            {msg("标题")}
            <input
              value={item.title ?? ""}
              placeholder={msg("只填标题也能先记下来")}
              data-guide="match-title"
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <label>
            {msg("开局时间")}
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
            {msg("结果")}
            <select
              value={item.result}
              onChange={(e) =>
                patch({ result: e.target.value as Battle["result"] })
              }
            >
              <option value="other">{msg("其他 / 未知")}</option>
              <option value="win">{msg("胜")}</option>
              <option value="lose">{msg("负")}</option>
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
                <option value="undefined">{msg("未知")}</option>
                <option value="true">KO</option>
                <option value="false">{msg("非 KO")}</option>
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
            <summary>{msg("成员与掉线状态")}</summary>
            {item.players.map((t, i) => (
              <div key={i}>
                <p>
                  {[msg("己方"), msg("对方"), msg("第三队")][i]}{" "}
                  {msg("· {0} 人", t.length)}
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
                        aria-label={msg("昵称")}
                        placeholder={msg("昵称")}
                        value={p.name}
                        onChange={(e) => change({ name: e.target.value })}
                      />
                      <input
                        aria-label={msg("成员武器")}
                        value={p.me ? item.weapon : p.weapon}
                        placeholder={msg("武器")}
                        disabled={p.me}
                        onChange={(e) => change({ weapon: e.target.value })}
                      />
                      <select
                        aria-label={msg("连接状态")}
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
                        <option value="undefined">{msg("未知")}</option>
                        <option value="false">{msg("正常")}</option>
                        <option value="true">{msg("掉线")}</option>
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
            {msg("标签")}
            <input
              defaultValue={item.tags?.join(" ")}
              placeholder={msg("用空格或逗号分隔")}
              onChange={(e) =>
                patch({
                  tags: e.target.value.split(/[\s,，]+/).filter(Boolean),
                })
              }
            />
          </label>
          <label className="dt-wide">
            {msg("笔记")}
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
            {msg("已确认双队完整、无人掉线")}
          </label>
        )}
        <p className={issue ? "dt-warning" : "muted"}>
          {issue ? msg("仅归档 · {0}", uiLabel(issue)) : msg("可计入双队统计")}
          {!item.duration ? " " + msg("· 缺时长，不计每分钟指标") : ""}
        </p>
        {props.battle && (
          <p className="muted">
            {msg("修订后重新计算相关统计。")}
            {diff(props.battle, item)}
          </p>
        )}
        {error && (
          <div role="alert" className="dt-risk">
            {uiLabel(error)}
          </div>
        )}
      </section>
      <footer>
        <button className="btn" type="button" onClick={props.close}>
          {msg("取消")}
        </button>
        <button className="btn primary" type="submit">
          <Check size={16} />
          {msg("保存对局")}
        </button>
      </footer>
    </form>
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
      lang={getLanguage()}
      className={props.mode === "edit" ? "dt-modal" : "dt-modal dt-importer"}
      ref={ref}
      aria-labelledby="dt-title"
      onCancel={props.close}
    >
      {props.mode === "edit" && (
        <header>
          <h2 id="dt-title">
            {props.battle ? msg("修订对局") : msg("手记一局")}
          </h2>
          <button
            className="btn"
            aria-label={msg("关闭")}
            onClick={props.close}
          >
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

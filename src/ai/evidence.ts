import { coopTideName } from "../coopImport";
import { gameId } from "../games";
import { clock, localFiles, mediaKey, segmentAt } from "../mediaCore";
import type { Profile } from "../model";
import { Access, requireAccess } from "../runtime/access";
import { frames } from "../runtime/media";
import { inputs, noGrants } from "../runtime/protocol";
import { analyze, getRecord } from "../runtime/records";
import { writeReview } from "../runtime/write";
import { analysisFor, type VideoResult } from "../videoAnalysis";
import type { Subject } from "./context";
import { evidence, type Evidence } from "./protocol";

type RecordKind = "battle" | "coop";
export type Options = {
  recent: boolean;
  notes: boolean;
  scan: boolean;
  pictures: boolean;
  linked: boolean;
};

function numbers(text: string) {
  return (
    text
      .normalize("NFKC")
      .replace(/^\s*\d+[.、)](?!\d)\s*/gm, "")
      .match(/\d+:\d\d(?:\.\d+)?|[-+]?\d+(?:,\d{3})*(?:\.\d+)?%?/g) ?? []
  );
}

export function unmatchedNumbers(
  text: string,
  data: Pick<Evidence, "facts" | "notes">,
) {
  const normalize = (value: string) =>
    value
      .replaceAll(",", "")
      .replace(/^\+/, "")
      .replace(/(\.\d*?)0+(?=%?$)/, "$1")
      .replace(/\.(?=%?$)/, "");
  const supplied = new Set(
    numbers([...data.facts, data.notes].join("\n")).map(normalize),
  );
  return [
    ...new Set(
      numbers(text).filter((value) => !supplied.has(normalize(value))),
    ),
  ];
}

function recordFacts(p: Profile, kind: RecordKind, id: string) {
  const access = new Access(noGrants);
  const row = getRecord(
    p,
    { handle: access.handle(kind, id), offset: 0, limit: 1 },
    access,
  );
  const facts: string[] = [];
  function add(name: string, value?: number | string) {
    if (value != null && value !== "") facts.push(name + " " + value);
  }
  add("模式", row.modeLabel);
  add("场地", row.stage);
  add(
    "结果",
    { win: "胜", lose: "负", other: "未定", clear: "通关", fail: "未通关" }[
      row.outcome
    ],
  );
  if ("kills" in row && "weapon" in row) {
    add(p.game ? "角色或装备" : "武器", row.weapon);
    add("时长（秒）", row.duration);
    add("我方成绩", row.ours);
    add("对手成绩", row.theirs);
    add("纯击倒", row.kills);
    add("助攻", row.assists);
    add("阵亡", row.deaths);
    add("特殊武器使用次数", row.specials);
    add("涂地量", row.ink);
    if (row.ko != null) add("KO", row.ko ? "是" : "否");
  } else if ("waves" in row && "goldenEggs" in row) {
    if (row.hazardLevel != null) add("危险度", row.hazardLevel + "%");
    add("通关波数", row.clearedWaves);
    add("团队金鲑鱼卵", row.goldenEggs);
    add("团队鲑鱼卵", row.powerEggs);
    const me = row.players?.find((x) => x.me);
    add("个人交付", me?.golden);
    add("个人救援", me?.rescues);
    add("个人被救", me?.rescued);
    add("个人击倒头目", me?.bosses);
    for (const wave of row.waves ?? []) {
      const progress = wave.delivered != null ? "交付 " + wave.delivered : "";
      const quota = wave.quota != null ? "配额 " + wave.quota : "";
      const met =
        wave.delivered != null && wave.quota != null
          ? wave.delivered >= wave.quota
            ? "已达配额"
            : "未达配额"
          : "";
      add(
        "第 " + wave.num + " 波",
        [coopTideName(wave.tide), wave.event, progress, quota, met]
          .filter(Boolean)
          .join(" ")
          .slice(0, 250),
      );
    }
  }
  return facts;
}

function recentFacts(p: Profile, kind: RecordKind) {
  const { totals } = analyze(p, { kind, recent: 10, offset: 0, limit: 10 });
  const facts = [
    "本档案最近 " + totals.count + (kind === "coop" ? " 次打工" : " 场对局"),
  ];
  if ("cleared" in totals) {
    facts.push(
      "已结算 " + totals.settled + " 次，其中通关 " + totals.cleared + " 次",
    );
    if (totals.goldenEggs?.mean != null)
      facts.push(
        "平均金鲑鱼卵 " +
          totals.goldenEggs.mean.toFixed(1) +
          "（" +
          totals.goldenEggs.samples +
          " 次）",
      );
  } else {
    facts.push("有效胜负 " + totals.wins + " 胜 " + totals.losses + " 负");
    if ("metrics" in totals) {
      for (const name of ["kills", "deaths", "assists", "specials"]) {
        const metric = totals.metrics[name];
        if (metric?.value != null)
          facts.push(
            metric.label +
              " " +
              metric.value.toFixed(1) +
              "（" +
              metric.samples +
              " 局）",
          );
      }
    }
  }
  return facts;
}

export function scanFacts(scan: VideoResult, time: number) {
  const facts = [
    "本机解析线索，需核实。整段录像有 " +
      scan.events.length +
      " 个候选事件、" +
      scan.cuts.length +
      " 次画面变化。",
  ];
  const events = scan.events
    .filter((e) => Math.abs(e.time - time) <= 15)
    .sort((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time))
    .slice(0, 10)
    .sort((a, b) => a.time - b.time);
  for (const e of events)
    facts.push([clock(e.time), e.title, e.evidence].join(" ").slice(0, 300));
  const segment = scan.segments.find((s) => s.start <= time && s.end > time);
  if (segment)
    facts.push("候选片段 " + clock(segment.start) + " – " + clock(segment.end));
  return facts;
}

// Keep the preview and the actual request on the same snapshot.
export function prepare(p: Profile, subject: Subject) {
  const { kind, id } = subject;
  const game = gameId(p);
  const media = kind === "media";
  const access = new Access({ ...noGrants, media });
  const handle = access.handle(kind, id);
  const item = access.lookup(p, handle);
  const m = item.kind === "media" ? item.row : undefined;
  requireAccess(m?.kind !== "code", "请在关联的对局中复盘。");
  const video = m?.kind === "video";
  const file = m && localFiles.get(mediaKey(p.id, id));
  const time =
    video && m.duration
      ? Math.max(
          0,
          Math.min(subject.time ?? m.position ?? 0, m.duration - 0.01),
        )
      : undefined;
  const analysis =
    video && file && time != null
      ? analysisFor(file, !p.game).snapshot().result
      : undefined;
  const link = time != null ? segmentAt(m!.links, time) : m?.links[0];
  const linked =
    link && p.battles.some((b) => b.id === link.battleId)
      ? link.battleId
      : undefined;
  const base =
    kind !== "media"
      ? recordFacts(p, kind, id)
      : video
        ? [
            "录像" + (m?.duration ? "时长 " + clock(m.duration) : ""),
            ...(time == null ? [] : ["播放位置 " + clock(time)]),
          ]
        : ["图片"];
  const times =
    time != null
      ? [time - 3, time, time + 3].filter((v) => v >= 0 && v < m!.duration!)
      : undefined;
  const scope = (current?: Profile) => {
    requireAccess(
      current?.id === p.id && gameId(current) === game,
      "档案已切换，请重新打开复盘。",
    );
    const target = access.lookup(current, handle);
    requireAccess(
      target.kind === item.kind &&
        (target.kind !== "media" ||
          (target.row.kind === m?.kind &&
            target.row.fingerprint === m.fingerprint &&
            file === localFiles.get(mediaKey(p.id, id)))),
      "素材已更换，请重新打开复盘。",
    );
  };
  function preview(opt: Options) {
    const facts = [...base];
    if (opt.recent && kind !== "media") facts.push(...recentFacts(p, kind));
    if (opt.linked && linked)
      facts.push("关联对局", ...recordFacts(p, "battle", linked));
    if (opt.scan && analysis) facts.push(...scanFacts(analysis, time!));
    if (opt.pictures && times)
      facts.push("静帧位置 " + times.map(clock).join("、"));
    return {
      game: (p.game?.name || "斯普拉遁 3").slice(0, 100),
      kind: (m?.kind ?? kind) as Evidence["kind"],
      facts,
      notes: opt.notes
        ? item.row.notes?.trim().slice(0, 2000) || undefined
        : undefined,
    };
  }
  async function capture(signal: AbortSignal) {
    requireAccess(m && file, "请先在媒体库载入原文件。");
    const reader = new Access({
      ...noGrants,
      media: true,
      frames: video,
      images: !video,
    });
    const args = inputs.read_frames.parse({
      handle: reader.handle("media", id),
      times,
    });
    const result = await frames(p, args, reader, signal);
    signal.throwIfAborted();
    return result.images!;
  }
  function collect(opt: Options, focus: string, images: string[]) {
    requireAccess(
      images.length === (opt.pictures ? (times?.length ?? 1) : 0),
      "请核对要发送的画面。",
    );
    const parsed = evidence.safeParse({ ...preview(opt), focus, images });
    requireAccess(parsed.success, "请检查复盘问题和画面大小。");
    return parsed.data;
  }
  function save(
    current: Profile,
    key: string,
    model: string,
    title: string,
    text: string,
  ) {
    scope(current);
    const writer = new Access({ ...noGrants, media, write: true });
    const args = inputs.write_review.safeParse({
      handle: writer.handle(kind, id),
      key,
      title,
      text,
      time,
    });
    requireAccess(args.success, "请填写标题和建议，正文不超过 4000 字。");
    writeReview(current, args.data, writer, { source: "builtin", model });
  }
  return {
    scope,
    preview,
    capture,
    collect,
    save,
    time,
    times,
    media,
    video,
    linked: !!linked,
    scan: !!analysis,
    notes: !!item.row.notes?.trim(),
    pictures: !!file && (!video || time != null),
  };
}

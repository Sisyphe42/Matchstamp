import "./bootstrapCore";
import { test } from "node:test";
import assert from "node:assert/strict";
import { backup, restore } from "../src/core";
import { setLanguage } from "../src/i18n";
import { example } from "../plugins/splatoon3/model/workspaceCore";
import { localFiles, mediaKey } from "../src/mediaCore";
import {
  prepare,
  scanFacts,
  unmatchedNumbers,
  type Options,
} from "../src/ai/evidence";
import { parseRequest } from "../src/runtime/protocol";
import { addReview } from "../src/reviews";
import type { VideoResult } from "../src/videoAnalysis";

const minimal: Options = {
  recent: false,
  notes: false,
  linked: false,
  scan: false,
  pictures: false,
};

test("draft checks flag unmatched numbers and keep notes, percentages and timestamps distinct", () => {
  const data = {
    facts: ["金鲑鱼卵 124", "危险度 224%", "场均阵亡 5.4", "位置 00:12"],
  };
  assert.deepEqual(
    unmatchedNumbers("交付超过 200，平均 25。再看 ２００", data),
    ["200", "25"],
  );
  assert.deepEqual(
    unmatchedNumbers(
      "1. 交付１２４，危险度 224％，阵亡 5.40，回看 00:12",
      data,
    ),
    [],
  );
  assert.deepEqual(unmatchedNumbers("交付 224，位置 00:15，胜率 12%", data), [
    "224",
    "00:15",
    "12%",
  ]);
  assert.deepEqual(
    unmatchedNumbers("试试 25", { ...data, notes: "目标 25" }),
    [],
  );
});

test("AI inputs contain only selected fields and use the existing summary rules", () => {
  const p = example();
  p.name = "private profile";
  const b = p.battles[0];
  Object.assign(b, {
    title: "private title",
    notes: "private note",
    replayCode: "private code",
    account: "private account",
    sourceLink: "private link",
    tags: ["private tag"],
  });
  b.players = [
    [{ name: "private player", me: true, weapon: "private weapon" }],
  ];
  const old = {
    id: crypto.randomUUID(),
    target: "battle" as const,
    targetId: b.id,
    source: "external" as const,
    title: "private analysis",
    text: "private suggestion",
    createdAt: 1,
  };
  addReview(p, old);
  const subject = prepare(p, { kind: "battle", id: b.id });
  const output = subject.collect(minimal, "训练重点", []);
  assert.doesNotMatch(JSON.stringify(output), /private|最近|handle|targetId/);
  assert.equal(output.kind, "battle");
  assert.deepEqual(output.images, []);
  const more = subject.collect(
    { ...minimal, recent: true, notes: true },
    "分析",
    [],
  );
  assert.equal(more.notes, "private note");
  assert.match(more.facts.join(" "), /最近 10 场对局/);
  assert.doesNotMatch(JSON.stringify(more.facts), /private/);
  const key = crypto.randomUUID();
  subject.save(p, key, "local", "第一局", "下一局");
  subject.save(p, key, "local", "第一局", "下一局");
  assert.equal(p.aiReviews?.length, 2);
  assert.throws(
    () => subject.save(p, key, "other", "第一局", "下一局"),
    /其他建议/,
  );
  assert.throws(
    () => subject.save(p, old.id, "local", old.title, old.text),
    /其他建议/,
  );
  assert.equal(b.notes, "private note");
  assert.throws(() =>
    parseRequest({
      id: 1,
      action: "write_review",
      args: {
        key,
        handle: crypto.randomUUID(),
        source: "builtin",
        title: "a",
        text: "b",
      },
    }),
  );
  assert.throws(() => subject.scope({ ...p, id: "other" }), /档案已切换/);
  assert.throws(() => subject.scope({ ...p, battles: [] }), /失效/);
});

test("review scope, temporal bounds and backup compatibility cover both sources", () => {
  const p = example();
  const coop = p.coops![0];
  const shift = prepare(p, { kind: "coop", id: coop.id });
  assert.match(
    shift.preview({ ...minimal, recent: true }).facts.join(" "),
    /次打工/,
  );
  shift.save(p, crypto.randomUUID(), "local", "交付", "配额");
  const film = {
    id: "film",
    kind: "video" as const,
    name: "private file",
    duration: 10,
    links: [],
    marks: [],
  };
  p.media.push(film);
  const key = mediaKey(p.id, film.id);
  const source = prepare(p, { kind: "media", id: film.id, time: 5 });
  assert.deepEqual(source.times, [2, 5, 8]);
  assert.doesNotMatch(JSON.stringify(source.preview(minimal)), /private/);
  assert.throws(() => source.collect(minimal, "录像", ["/9j/2Q=="]), /画面/);
  assert.throws(
    () => source.save(p, crypto.randomUUID(), "local", "测试", " "),
    /填写/,
  );
  source.save(p, crypto.randomUUID(), "local", "观察", "避免孤立");
  const out = restore(backup(p));
  assert.deepEqual(
    out.aiReviews?.map((r) => [r.target, r.source, r.model, r.time]),
    [
      ["media", "builtin", "local", 5],
      ["coop", "builtin", "local", undefined],
    ],
  );
  film.duration = 3;
  assert.throws(
    () => source.save(p, crypto.randomUUID(), "local", "测试", "变短"),
    /超出/,
  );
  localFiles.set(key, new File(["test"], "changed"));
  try {
    assert.throws(() => source.scope(p), /更换/);
  } finally {
    localFiles.delete(key);
  }
  p.media.push({ ...film, id: "code", kind: "code" });
  assert.throws(() => prepare(p, { kind: "media", id: "code" }), /关联/);
});

test("review preview and submitted facts share the current language and keep user text", (t) => {
  t.after(() => setLanguage("zh-CN"));
  const profile = example();
  const id = "video-language";
  profile.media.push({
    id,
    kind: "video",
    name: "录像",
    duration: 20,
    notes: "画面切换",
    marks: [],
    links: [],
  });
  const source = prepare(profile, { kind: "media", id, time: 10 });
  const options = { ...minimal, notes: true };
  const original = source.preview(options);
  assert.match(original.facts[0], /^录像时长/);
  setLanguage("en");
  const preview = source.preview(options);
  assert.match(preview.facts[0], /^Video duration/);
  assert.match(preview.facts[1], /^Playback position/);
  assert.equal(preview.notes, "画面切换");
  assert.deepEqual(source.collect(options, "Focus", []).facts, preview.facts);
  setLanguage("zh-CN");
  assert.deepEqual(source.preview(options), original);
});

test("AI reports bounded nearby events without raw HUD, distant events or samples", () => {
  const scan: VideoResult = {
    width: 640,
    height: 360,
    duration: 60,
    step: 0.5,
    sampleCount: 120,
    hud: [],
    cuts: [],
    graphs: [],
    events: Array.from({ length: 60 }, (_, time) => ({
      kind: "cut",
      time,
      title: time === 30 ? "附近" : time === 1 ? "远处" : "切镜",
      evidence: "需要核实",
    })),
    segments: [{ start: 22, end: 36 }],
  };
  const facts = scanFacts(scan, 30);
  assert.equal(facts.length, 12);
  assert.match(facts.join(" "), /附近/);
  assert.match(facts.join(" "), /候选片段/);
  assert.doesNotMatch(facts.join(" "), /远处|hud|sample/);
});

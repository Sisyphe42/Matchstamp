import "../src/bootstrapCore";
import test from "node:test";
import assert from "node:assert/strict";
import { produce } from "immer";
import { blank, backup, restore } from "../src/core";
import { example } from "../plugins/splatoon3/model/workspaceCore";
import { removeRecord } from "../src/genericCore";
import { isValid } from "../plugins/splatoon3/model/metrics";
import { localFiles, mediaKey } from "../src/mediaCore";
import { reviewTimeAvailable } from "../src/reviews";
import {
  analysisFor,
  libraryCache,
  publishLibraryCache,
} from "../src/videoAnalysis";
import type { Profile } from "../src/model";
import { RuntimeSession, type Destination } from "../src/runtime/session";
import {
  parseRequest,
  type Action,
  type Grants,
} from "../src/runtime/protocol";

const readOnly: Grants = {
  analysis: false,
  highlights: false,
  editMarkers: false,
  privateText: false,
  media: false,
  images: false,
  frames: false,
  originals: false,
  upload: false,
  scan: false,
  write: false,
  navigate: false,
};
const all: Grants = {
  analysis: true,
  highlights: true,
  editMarkers: true,
  privateText: true,
  media: true,
  images: true,
  frames: true,
  originals: true,
  upload: true,
  scan: true,
  write: true,
  navigate: true,
};
function setup(grants = readOnly, seed = example(), ttl = 60000) {
  let profile: Profile | undefined = seed;
  let saves = 0;
  const visits: Destination[] = [];
  const runtime = new RuntimeSession(
    {
      current: () => profile,
      tabs: () => [{ id: "breakdown", label: "分组" }],
      open: (to) => {
        visits.push(to);
      },
      save: async (edit) => {
        profile = produce(profile!, edit);
        saves++;
      },
    },
    grants,
    Date.now() + ttl,
  );
  async function call(action: Action, args: object = {}) {
    return (await runtime.invoke(parseRequest({ id: 1, action, args }).command))
      .data;
  }
  async function first(action: "list_records" | "list_media", kind: string) {
    const { items } = await call(action, { kind, limit: 1 });
    assert.ok(Array.isArray(items) && items[0]?.handle);
    return items[0].handle as string;
  }
  return {
    runtime,
    call,
    first,
    visits,
    profile: () => profile!,
    change: (p?: Profile) => {
      profile = p;
    },
    saves: () => saves,
  };
}
function samples() {
  const p = example();
  p.media.unshift(
    {
      id: "film",
      kind: "video",
      name: "private recording",
      duration: 90,
      links: [],
      marks: [],
    },
    { id: "photo", kind: "image", name: "private photo", links: [], marks: [] },
  );
  return p;
}
test("only a media grant keeps the last analysis when returning to the library", () => {
  const file = new File(["video"], "test.mp4");
  const page = libraryCache();
  publishLibraryCache(page);
  const previous = page(file, "splatoon3");
  const basic = setup();
  assert.notEqual(libraryCache()(file, "splatoon3"), previous);
  basic.runtime.close();
  const grant = setup({ ...readOnly, media: true, analysis: true });
  assert.equal(analysisFor(file, "splatoon3"), previous);
  assert.equal(libraryCache()(file, "splatoon3"), previous);
  assert.notEqual(libraryCache()(file, "generic"), previous);
  grant.runtime.close();
  assert.notEqual(libraryCache()(file, "splatoon3"), previous);
});

test("strict request validation, scope, revocation and field-level minimization", async () => {
  const p = samples();
  p.name = "private archive";
  for (const row of p.battles) {
    row.account = "sensitive account";
    row.sourceId = "sensitive id";
    row.notes = "private note";
    row.replayCode = "private code";
    row.title = "private title";
    row.tags = ["private tag"];
    row.extra = { token: "private config" };
    row.players = [[{ me: true, name: "private name", weapon: "roller" }]];
  }
  const { call, first, runtime, change, saves } = setup(readOnly, p);
  const handle = await first("list_records", "battle");
  for (const data of [
    await call("get_context"),
    await call("list_records"),
    await call("get_record", { handle }),
  ]) {
    const json = JSON.stringify(data);
    assert.doesNotMatch(
      json,
      /sensitive|private (archive|note|code|title|tag|config|name)/,
    );
    assert.ok(!json.includes(p.id));
    assert.ok(!json.includes(p.battles[0].id));
  }
  await assert.rejects(
    call("get_record", { handle: p.battles[0].id }),
    /句柄|UUID/,
  );
  await assert.rejects(call("list_records", { profileId: p.id }));
  await assert.rejects(call("list_records", { from: "2025-02-29" }));
  await assert.rejects(call("list_records", { limit: 51 }));
  await assert.rejects(
    call("update_record", { handle, favorite: true }),
    /未授权/,
  );
  await assert.rejects(call("list_media"), /未授权/);
  await assert.rejects(call("open", { target: "home" }), /未授权/);
  await assert.rejects(setup(all, p).call("get_record", { handle }), /句柄/);
  assert.equal(saves(), 0);
  change(blank("other"));
  await assert.rejects(call("get_context"), /切换/);
  change();
  await assert.rejects(call("list_records"), /切换/);
  change(p);
  runtime.close();
  await assert.rejects(call("get_context"), /结束/);
  await assert.rejects(setup(all, p, -1).call("get_context"), /结束/);
});
test("filter before recent, page groups independently, preserve metric denominators", async () => {
  const p = example();
  p.battles[0].issue = "pending";
  const { call, first } = setup(all, p);
  const { totals, groups } = await call("analyze", {
    groupBy: "stage",
    limit: 1,
  });
  assert.equal(
    (totals as { known: number }).known,
    p.battles.filter(isValid).length,
  );
  assert.equal((groups as { nextOffset: number }).nextOffset, 1);
  const result = await call("list_records", {
    mode: "真格区域",
    outcome: "win",
    recent: 3,
    offset: 1,
    limit: 1,
  });
  assert.equal(result.total, 3);
  assert.equal(result.nextOffset, 2);
  const handle = await first("list_records", "coop");
  const row = await call("get_record", { handle });
  assert.equal(row.kind, "coop");
  assert.equal(
    (await call("list_records", { kind: "coop" })).total,
    p.coops!.length,
  );
  const coop = await call("analyze", { kind: "coop" });
  assert.equal((coop.totals as { count: number }).count, p.coops!.length);
  await assert.rejects(
    call("list_records", { from: "2025-11-10", to: "2025-11-08" }),
    /起始日/,
  );
  await assert.rejects(
    call("analyze", { kind: "coop", groupBy: "weapon" }),
    /武器/,
  );
});
test("write through the host, retry safely and keep imported data and handwritten notes", async () => {
  const { call, first, profile } = setup(all, samples());
  const input = {
    key: crypto.randomUUID(),
    time: Date.now(),
    mode: "真格区域",
    stage: "海女美术大学",
    result: "win",
  };
  const created = await call("create_match", input);
  const { handle } = created;
  assert.equal(created.created, true);
  assert.equal((await call("create_match", input)).created, false);
  await assert.rejects(
    call("create_match", { ...input, result: "lose" }),
    /key/,
  );
  assert.equal(profile().history.at(-1)?.label, "外部 AI 新增");
  await call("update_record", {
    handle,
    addTags: ["练习", "练习"],
    favorite: true,
  });
  assert.deepEqual(profile().battles[0].tags, ["练习"]);
  assert.equal(profile().battles[0].mode, "area");
  assert.equal(profile().battles[0].favorite, true);
  const coop = await first("list_records", "coop");
  const photo = await first("list_media", "image");
  const film = await first("list_media", "video");
  const before = profile().coops?.map((c) => [c.notes, c.tags]);
  for (const target of [handle, coop, photo, film]) {
    const payload = {
      key: crypto.randomUUID(),
      handle: target,
      title: "转角",
      text: "等队友到位。",
      ...(target === film ? { time: 12, end: 14 } : {}),
    };
    assert.equal((await call("write_review", payload)).created, true);
    assert.equal((await call("write_review", payload)).created, false);
    await assert.rejects(
      call("write_review", { ...payload, text: "改写" }),
      /key/,
    );
    const data = await call(
      target === film || target === photo ? "get_media" : "get_record",
      { handle: target },
    );
    assert.equal((data.reviews as { total: number }).total, 1);
  }
  assert.deepEqual(
    profile().coops?.map((c) => [c.notes, c.tags]),
    before,
  );
  const restored = restore(backup(profile()));
  assert.equal(restored.aiReviews?.length, 4);
  removeRecord(restored, restored.battles[0].id);
  assert.equal(restore(backup(restored)).aiReviews?.length, 3);
  const shortened = restored.media.find((m) => m.kind === "video")!;
  shortened.duration = 5;
  const review = restore(backup(restored)).aiReviews!.find(
    (r) => r.targetId === shortened.id,
  )!;
  assert.ok(!reviewTimeAvailable(restored, review));
  restored.aiReviews![0].targetId = "missing";
  assert.throws(() => restore(backup(restored)), /备份/);
});
test("media writes respect time bounds, existing clips and separate visual grants", async () => {
  const { call, first, profile } = setup(
    { ...all, frames: false, images: false, scan: false, privateText: false },
    samples(),
  );
  const handle = await first("list_media", "video");
  const image = await first("list_media", "image");
  const record = await first("list_records", "battle");
  const input = {
    key: crypto.randomUUID(),
    handle,
    time: 9,
    end: 13,
    title: "切入",
  };
  await assert.rejects(call("read_frames", { handle, times: [10] }), /未授权/);
  await assert.rejects(call("read_frames", { handle: image }), /未授权/);
  await assert.rejects(
    call("write_review", { ...input, text: "补充", end: 91 }),
    /超出/,
  );
  await assert.rejects(
    call("write_review", { ...input, handle: image, text: "补充" }),
    /录像/,
  );
  await assert.rejects(call("create_bookmark", { ...input, end: 9 }), /有效/);
  assert.equal((await call("create_bookmark", input)).created, true);
  assert.equal((await call("create_bookmark", input)).created, false);
  await assert.rejects(
    call("link_media", { handle, record, start: 10, end: 40 }),
    /截断/,
  );
  assert.equal(
    (await call("link_media", { handle, record, start: 4, end: 40 })).created,
    true,
  );
  assert.equal(
    (await call("link_media", { handle, record, start: 4, end: 40 })).created,
    false,
  );
  await assert.rejects(
    call("link_media", { handle, record, start: 39 }),
    /重叠/,
  );
  await call("link_media", { handle: image, record });
  assert.equal((await call("list_media", { record, kind: "image" })).total, 1);
  const json = JSON.stringify(await call("get_media", { handle }));
  assert.doesNotMatch(json, /private recording|切入|fingerprint/);
  assert.equal(restore(backup(profile())).media[0].marks.length, 1);
});
test("custom games use generic analysis and current plugin routes only", async () => {
  const seed = blank("other");
  seed.game = { id: crypto.randomUUID(), name: "我的游戏", style: "racing" };
  const { call, visits } = setup(all, seed);
  await assert.rejects(call("list_records", { kind: "coop" }), /当前游戏不支持该记录类型/);
  await assert.rejects(call("open", { target: "coop" }), /当前游戏不支持该记录页面/);
  await assert.rejects(
    call("open", { target: "plugin", tab: "unknown" }),
    /插件/,
  );
  await call("open", { target: "plugin", tab: "breakdown" });
  const { handle } = await call("create_match", {
    key: crypto.randomUUID(),
    time: Date.now(),
    mode: "area",
    stage: "练习",
    result: "lose",
  });
  await call("open", { target: "record", handle });
  assert.equal(visits[0].id, "breakdown");
  assert.equal(visits[1].target, "record");
  assert.equal((await call("get_record", { handle })).modeLabel, "area");
  assert.deepEqual((await call("analyze")).totals, {
    count: 1,
    wins: 0,
    losses: 1,
    known: 1,
    unsettled: 0,
    timed: 0,
    seconds: 0,
    rate: 0,
  });
});

test("original reads and uploads need extra grants, bounded ordered chunks and valid names", async () => {
  const state = setup({ ...all, originals: false, upload: false }, samples());
  const handle = await state.first("list_media", "image");
  await assert.rejects(state.call("read_media_bytes", { handle }), /原文件/);
  const key = crypto.randomUUID();
  const first = {
    key,
    name: "note.png",
    mimeType: "image/png",
    size: 16,
    offset: 0,
    data: "QUJDRA==",
  };
  await assert.rejects(state.call("write_media_chunk", first), /授权/);
  const { call, profile, saves } = setup(all, samples());
  const count = profile().media.length;
  for (const patch of [
    { name: "../file.png" },
    { name: "movie.mp4" },
    { data: "not base64" },
    { size: 500 * 1024 * 1024 },
    { offset: 3 },
  ]) {
    await assert.rejects(call("write_media_chunk", { ...first, ...patch }));
  }
  assert.equal((await call("write_media_chunk", first)).nextOffset, 4);
  assert.equal((await call("write_media_chunk", first)).nextOffset, 4);
  await assert.rejects(
    call("write_media_chunk", { ...first, offset: 8 }),
    /顺序/,
  );
  await assert.rejects(
    call("write_media_chunk", { ...first, data: "QUJDQQ==" }),
    /变化/,
  );
  await assert.rejects(
    call("cancel_media_upload", { key: crypto.randomUUID() }),
    /不匹配/,
  );
  assert.equal((await call("cancel_media_upload", { key })).cancelled, true);
  await assert.rejects(
    call("write_media_chunk", { ...first, offset: 4 }),
    /第一个/,
  );
  assert.equal(profile().media.length, count);
  assert.equal(saves(), 0);
});

test("a caller cannot cancel the browser's scan or consume another file's results", async (t) => {
  const profile = samples();
  const { call, first, runtime } = setup(all, profile);
  const handle = await first("list_media", "video");
  const file = new File([], "video.mp4", { type: "video/mp4" });
  const key = mediaKey(profile.id, "film");
  localFiles.set(key, file);
  t.after(() => localFiles.delete(key));
  const job = analysisFor(file, "splatoon3");
  const owner = {};
  const running = job.start(
    owner,
    (_, signal) =>
      new Promise((resolve) => {
        signal.addEventListener("abort", () => resolve(undefined), {
          once: true,
        });
      }),
  );
  assert.equal(
    (await call("start_video_analysis", { handle })).status,
    "running",
  );
  await assert.rejects(call("cancel_video_analysis", { handle }), /只能取消/);
  assert.equal(job.ownedBy(owner), true);
  localFiles.set(key, new File([], "replacement.mp4", { type: "video/mp4" }));
  assert.equal((await call("get_video_analysis", { handle })).status, "idle");
  runtime.close();
  assert.equal(job.ownedBy(owner), true);
  job.cancel(owner);
  await running;
  assert.equal(job.snapshot().status, "cancelled");
});

test("discover capabilities without leaking names, high points or analysis", async () => {
  const seed = samples();
  const m = seed.media[0];
  m.marks.push({
    id: "secret-id",
    time: 2,
    title: "private mark",
    notes: "private notes",
  });
  m.highlightSignals = [
    {
      kind: "kill",
      time: 1,
      title: "private title",
      evidence: "private evidence",
    },
  ];
  const minimal = setup({ ...readOnly, media: true }, seed);
  const handle = await minimal.first("list_media", "video");
  const caps = (await minimal.call("get_context")).mediaCapabilities as Record<
    string,
    { missing: string[]; available: boolean; tool: string }
  >;
  assert.deepEqual(caps.image_preview.missing, ["images"]);
  assert.deepEqual(caps.video_frames.missing, ["frames"]);
  assert.deepEqual(caps.write_media_chunk.missing, ["write", "upload"]);
  assert.deepEqual(caps.start_video_analysis.missing, ["analysis", "scan"]);
  assert.equal(caps.get_media.available, true);
  assert.equal(caps.image_preview.tool, "matchstamp_read_frames");
  const meta = await minimal.call("get_media", { handle });
  assert.doesNotMatch(JSON.stringify(meta), /private|secret-|kill|evidence/);
  await assert.rejects(
    minimal.call("get_video_analysis", { handle }),
    /analysis/,
  );
  await assert.rejects(
    minimal.call("get_video_analysis", { handle, section: "saved" }),
    /analysis/,
  );
  await assert.rejects(minimal.call("list_highlights"), /highlights/);
  await assert.rejects(minimal.call("list_highlights", { gameId: "other" }));
  const limited = setup(
    { ...all, privateText: false, editMarkers: false },
    seed,
  );
  const film = await limited.first("list_media", "video");
  const data = await limited.call("list_highlights", { media: film });
  const items = data.items as { handle: string }[];
  assert.equal(items.length, 1);
  const result = await limited.call("get_highlight", {
    handle: items[0].handle,
    limit: 1,
  });
  assert.equal((result.triggers as { total: number }).total, 2);
  assert.doesNotMatch(JSON.stringify(result), /private|secret-|fingerprint/);
  assert.equal(
    (await limited.call("get_video_analysis", { handle: film })).status,
    "unavailable",
  );
  const saved = await limited.call("get_video_analysis", {
    handle: film,
    section: "saved",
  });
  assert.equal(saved.savedSignalCount, 1);
  assert.equal(saved.total, 1);
  assert.equal(saved.hasResult, false);
  assert.doesNotMatch(JSON.stringify(saved), /secret|private|fingerprint/);
  await assert.rejects(
    limited.call("list_highlights", { query: "private" }),
    /授权/,
  );
  await assert.rejects(
    limited.call("get_video_analysis", { handle: film, from: 8, to: 4 }),
    /起始/,
  );
  await assert.rejects(
    limited.call("get_video_analysis", {
      handle: film,
      eventKind: "kill",
      section: "graphs",
    }),
    /事件类型/,
  );
  await assert.rejects(
    limited.call("update_bookmark", {
      handle: film,
      version: crypto.randomUUID(),
      time: 1,
    }),
    /editMarkers/,
  );
  await assert.rejects(
    limited.call("list_highlights", { tag: "secret" }),
    /授权/,
  );
  await assert.rejects(
    minimal.call("get_highlight", { handle: items[0].handle }),
    /授权/,
  );
  assert.equal(minimal.saves() + limited.saves(), 0);
  minimal.runtime.close();
  limited.runtime.close();
});

test("locate saved detector signals without media bytes or access to personal highlights", async () => {
  const seed = samples();
  const media = seed.media[0];
  media.links = [{ battleId: seed.battles[0].id, start: 3, end: 6, offset: 8 }];
  media.highlightSignals = [6, 4, 3, 1].map((time) => ({
    time,
    kind: "kill",
    title: "击倒",
    evidence: "连续提示行",
  }));
  const { call, first, runtime } = setup(
    { ...readOnly, media: true, analysis: true, privateText: true },
    seed,
  );
  const handle = await first("list_media", "video");
  const data = await call("get_media", { handle });
  const record = (data.links as { items: { record: string }[] }).items[0]
    .record;
  const query = { handle, section: "saved", record, from: 3, to: 6, limit: 1 };
  const firstPage = await call("get_video_analysis", query);
  assert.equal(firstPage.savedSignalCount, 4);
  assert.equal(firstPage.total, 2);
  assert.equal(firstPage.nextOffset, 1);
  assert.equal(firstPage.status, "unavailable");
  assert.deepEqual(firstPage.items, [
    {
      time: 3,
      record,
      matchTime: 8,
      kind: "kill",
      title: "击倒",
      evidence: "连续提示行",
    },
  ]);
  const lastPage = await call("get_video_analysis", { ...query, offset: 1 });
  assert.equal(lastPage.nextOffset, null);
  assert.equal((lastPage.items as { time: number }[])[0].time, 4);
  await assert.rejects(call("list_highlights"), /highlights/);
  await assert.rejects(call("read_media_bytes", { handle }), /原文件/);
  runtime.close();
});

test("external suggestions stay pending, enforce bounds and cannot promote or edit private data", async () => {
  const { call, first, profile, runtime } = setup(
    { ...all, privateText: false },
    samples(),
  );
  const video = await first("list_media", "video");
  const record = await first("list_records", "battle");
  await call("link_media", {
    handle: video,
    record,
    start: 3,
    end: 10,
    offset: 20,
  });
  const proposal = {
    handle: video,
    key: crypto.randomUUID(),
    start: 4,
    end: 8,
    time: 5,
    title: "private title",
    reason: "private reason",
  };
  for (const patch of [
    { start: 1 },
    { time: 8 },
    { end: 91 },
    { start: -1 },
    { state: "accepted" },
    { source: "local" },
    { reason: "" },
  ])
    await assert.rejects(call("suggest_highlight", { ...proposal, ...patch }));
  const response = await call("suggest_highlight", proposal);
  assert.equal(response.state, "pending");
  assert.equal((await call("suggest_highlight", proposal)).created, false);
  await assert.rejects(
    call("suggest_highlight", { ...proposal, reason: "different" }),
    /key/,
  );
  const clip = { handle: response.handle };
  const only = await call("get_highlight", clip);
  assert.equal(only.matchTime, 21);
  assert.equal(only.record, record);
  assert.doesNotMatch(JSON.stringify(only), /private|external:|secret/);
  assert.equal(
    (await call("list_highlights", { record, state: "accepted" })).total,
    0,
  );
  await assert.rejects(
    call("update_highlight", {
      ...clip,
      favorite: true,
      version: crypto.randomUUID(),
    }),
    /已收录/,
  );
  const { version } = await call("get_highlight_reel");
  await assert.rejects(
    call("set_highlight_reel", { handles: [response.handle], version }),
    /已收录/,
  );
  const saved = restore(backup(profile()));
  assert.equal(saved.media[0].highlights?.[0].source, "external");
  await assert.rejects(setup(all, saved).call("get_highlight", clip), /句柄/);
  runtime.close();
});

test("versioned updates preserve notes and evidence, reject stale handles and bound reel writes", async () => {
  const seed = samples();
  const m = seed.media[0];
  m.marks.push({
    id: "secret",
    title: "private",
    time: 2,
    end: 5,
    notes: "untouched",
  });
  m.highlights = [
    {
      id: "accepted",
      title: "accepted",
      start: 0,
      end: 5,
      source: "local",
      state: "accepted",
      notes: "untouched",
      triggers: [{ kind: "kill", time: 3, title: "kill", evidence: "signal" }],
    },
  ];
  const { call, profile, first, change, runtime } = setup(all, seed);
  const film = await first("list_media", "video");
  const meta = await call("get_media", { handle: film });
  const { handle, version } = (
    meta.bookmarks as { items: { handle: string; version: string }[] }
  ).items[0];
  const patch = {
    handle,
    version,
    time: 4,
    end: null,
    title: "marker",
    tags: ["a", "a"],
  };
  await assert.rejects(call("update_bookmark", { ...patch, notes: "changed" }));
  await call("update_bookmark", patch);
  await assert.rejects(call("update_bookmark", patch), /冲突/);
  const after = profile().media[0].marks[0];
  assert.equal(after.notes, "untouched");
  assert.equal(after.end, undefined);
  assert.deepEqual(after.tags, ["a"]);
  const found = (await call("list_highlights", { state: "accepted" }))
    .items as { handle: string; version: string }[];
  const clip = { handle: found[0].handle, version: found[0].version };
  await assert.rejects(call("update_highlight", { ...clip, end: 91 }), /超出/);
  await call("update_highlight", {
    ...clip,
    start: 1,
    favorite: true,
    title: "saved",
  });
  await assert.rejects(call("update_highlight", { ...clip, end: 6 }), /冲突/);
  const updated = profile().media[0].highlights![0];
  assert.equal(updated.notes, "untouched");
  assert.deepEqual(updated.triggers, m.highlights[0].triggers);
  const reel = await call("get_highlight_reel");
  await assert.rejects(
    call("set_highlight_reel", {
      version: reel.version,
      handles: [clip.handle, clip.handle],
    }),
    /重复/,
  );
  await call("set_highlight_reel", {
    version: reel.version,
    handles: [clip.handle],
  });
  await assert.rejects(
    call("set_highlight_reel", { version: reel.version, handles: [] }),
    /冲突/,
  );
  assert.equal(restore(backup(profile())).highlightReel?.length, 1);
  change({ ...profile(), media: [] });
  await assert.rejects(call("get_highlight", { handle: clip.handle }), /移除/);
  await assert.rejects(call("update_bookmark", patch), /移除/);
  runtime.close();
});

test("a media write waits for storage confirmation and rejects revoked or failed saves", async () => {
  for (const reason of ["revoked", "conflict", "success"]) {
    let p = samples();
    let finish!: () => void, fail!: (err: Error) => void;
    const pending = new Promise<void>((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
    const runtime = new RuntimeSession(
      {
        current: () => p,
        tabs: () => [],
        open: () => {},
        save: async (edit) => {
          p = produce(p, edit);
          await pending;
        },
      },
      all,
      Date.now() + 60000,
    );
    const listing = await runtime.invoke(
      parseRequest({ id: 1, action: "list_media", args: { kind: "video" } })
        .command,
    );
    const handle = (listing.data.items as { handle: string }[])[0].handle;
    let replied = false;
    const result = runtime
      .invoke(
        parseRequest({
          id: 2,
          action: "suggest_highlight",
          args: {
            handle,
            key: crypto.randomUUID(),
            start: 3,
            end: 4,
            title: "检查",
            reason: "原因",
          },
        }).command,
      )
      .then((r) => {
        replied = true;
        return r;
      });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(replied, false);
    if (reason === "revoked") runtime.close();
    if (reason === "conflict") fail(new Error("conflict"));
    else finish();
    if (reason === "success") assert.equal((await result).data.created, true);
    else await assert.rejects(result);
    runtime.close();
  }
});

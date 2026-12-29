import test from "node:test";
import assert from "node:assert/strict";
import { produce } from "immer";
import { blank, example, backup, restore } from "../src/core";
import { removeRecord } from "../src/genericCore";
import { isValid } from "../src/metrics";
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
  const previous = page(file, true);
  const basic = setup();
  assert.notEqual(libraryCache()(file, true), previous);
  basic.runtime.close();
  const grant = setup({ ...readOnly, media: true });
  assert.equal(analysisFor(file, true), previous);
  assert.equal(libraryCache()(file, true), previous);
  assert.notEqual(libraryCache()(file, false), previous);
  grant.runtime.close();
  assert.notEqual(libraryCache()(file, true), previous);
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
  await assert.rejects(call("list_records", { kind: "coop" }), /打工/);
  await assert.rejects(call("open", { target: "coop" }), /打工/);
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
  const job = analysisFor(file, true);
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

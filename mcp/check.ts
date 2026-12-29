import { evaluateDemo } from "./evaluate";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium, expect, type Browser } from "@playwright/test";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { testHost } from "./test-host";
import { actions, chunkSize, type Action } from "../src/runtime/protocol";

const work = await mkdtemp(join(tmpdir(), "matchstamp-mcp-"));
const output = "test-results/mcp";
const video = join(work, "sample.mp4");
const image = join(work, "sample.png");
const clients: Client[] = [];
let browser: Browser | undefined;
let app: Awaited<ReturnType<typeof testHost>> | undefined;
try {
  await mkdir(output, { recursive: true });
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=12",
    "-t",
    "18",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-g",
    "6",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    video,
  ]);
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    video,
    "-frames:v",
    "1",
    image,
  ]);

  app = await testHost(process.argv[2]);
  const { origin } = app;
  const url = new URL("/mcp", origin);
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL ?? "msedge",
  });
  const browserScope = await browser.newContext({
    viewport: { width: 1320, height: 920 },
    reducedMotion: "reduce",
  });
  const page = await browserScope.newPage();
  const errors: string[] = [];
  page.setDefaultTimeout(8500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== origin)
      errors.push("意外的外部请求");
  });
  let copied = "";
  await page.exposeFunction("captureTestCopy", (value: string) => {
    copied = value;
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (
          window as unknown as { captureTestCopy: (s: string) => Promise<void> }
        ).captureTestCopy,
      },
    });
  });
  await page.goto(origin + "/#mcp");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const panel = page.getByRole("region", { name: "外部 AI" });
  const dialog = page.getByRole("dialog");
  const check = (name: string) =>
    panel.getByRole("checkbox", { name, exact: true });
  async function settings() {
    await button("资料与设置").click();
    await button("软件设置").click();
    await expect(panel).toBeVisible();
    await expect(panel).not.toContainText("斯普拉遁");
  }
  async function fits() {
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() =>
      Math.max(
        ...[
          document.documentElement,
          ...document.querySelectorAll(
            "#runtime-mcp,#runtime-mcp .settingsCard,#runtime-mcp fieldset,.rtOption,.rtNotice,.rtConnected,.aiReviews,dialog[open]",
          ),
        ].map((e) => e.scrollWidth - e.clientWidth),
      ),
    );
    assert.ok(overflow <= 1, "页面发生横向溢出 " + overflow);
  }
  async function share() {
    copied = "";
    await button("开启 MCP").click();
    await button("复制客户端配置").click();
    await expect.poll(() => copied.length > 0).toBe(true);
    const { matchstamp } = JSON.parse(copied).mcpServers;
    assert.equal(matchstamp.url, url.href);
    const headers = matchstamp.headers;
    assert.ok(
      !(await page.locator("body").innerText()).includes(
        headers.Authorization.slice(7),
      ),
    );
    const client = new Client({ name: "matchstamp-check", version: "1.0.0" });
    clients.push(client);
    await client.connect(
      new StreamableHTTPClientTransport(url, { requestInit: { headers } }),
    );
    await expect(page.locator(".settingsVersionBadge")).toHaveText(
      "v" + client.getServerVersion()?.version,
    );
    const tools = await client.listTools();
    assert.equal(tools.tools.length, actions.length);
    async function request(action: Action, args: object = {}) {
      return client.callTool({
        name: "matchreel_" + action,
        arguments: { ...args },
      });
    }
    async function invoke(action: Action, args: object = {}) {
      const result = await request(action, args);
      if (result.isError || !result.structuredContent)
        throw new Error(
          action + " " + JSON.stringify(result.content).slice(0, 300),
        );
      return result.structuredContent as Record<string, unknown>;
    }
    async function first(action: "list_records" | "list_media", kind: string) {
      const { items } = await invoke(action, { kind, limit: 1 });
      assert.ok(Array.isArray(items) && items.length);
      return items[0] as {
        handle: string;
        name?: string;
        outcome: string;
        time: number;
        stage: string;
        mode: string;
        loaded?: boolean;
        duration?: number;
      };
    }
    const revoked = () =>
      expect.poll(async () => (await fetch(url, { headers })).status).toBe(404);
    return { request, invoke, first, revoked };
  }
  await expect(panel.getByRole("button", { name: "开启 MCP" })).toBeVisible();
  assert.equal((await fetch(url)).status, 404);
  await page.reload();
  await settings();
  assert.equal((await fetch(url)).status, 404);
  const initial = await share();
  assert.equal((await fetch(url)).status, 401);
  const context = await initial.invoke("get_context");
  assert.equal(context.battles, 60);
  assert.equal(context.coops, 12);
  assert.equal(context.profile, undefined);
  assert.equal((await initial.request("list_media")).isError, true);
  const first = await initial.first("list_records", "battle");
  assert.equal(
    (
      await initial.request("update_record", {
        handle: first.handle,
        favorite: true,
      })
    ).isError,
    true,
  );
  await button("关闭 MCP").click();
  await initial.revoked();
  await page.keyboard.press("?");
  await panel.locator(".rtExpand").hover();
  await expect(page.locator(".lensTip")).toContainText("设置额外权限");
  await page.keyboard.press("Escape");
  console.log("通过同端口连接、默认最小权限和停止共享。");

  await button("媒体").click();
  for (const file of [image, video]) {
    const picker = page.waitForEvent("filechooser");
    await button("打开录像或截图").click();
    await (await picker).setFiles(file);
    await expect(page.locator(".ml-list")).toContainText(
      file === image ? "sample.png" : "sample.mp4",
    );
  }
  await expect
    .poll(() =>
      page.locator(".ml video").evaluate((v: HTMLVideoElement) => v.duration),
    )
    .toBe(18);
  await settings();
  await panel.getByRole("button", { name: /额外权限/ }).click();
  for (const label of [
    "名称与笔记",
    "素材与解析结果",
    "图片预览",
    "录像静帧",
    "启动录像解析",
    "允许写入",
    "读取原文件",
    "添加新素材",
    "操作当前窗口",
  ])
    await check(label).check();
  await fits();
  const toast = page.locator("button.toast");
  if (await toast.isVisible()) await toast.click();
  await panel.screenshot({ path: output + "/permissions.png" });
  await page.setViewportSize({ width: 360, height: 820 });
  await fits();
  const contained = await panel.evaluate((el) => {
    const card = el.getBoundingClientRect();
    return Array.from(el.querySelectorAll("input")).every((input) => {
      const box = input.getBoundingClientRect();
      return box.left > card.left && box.right < card.right && box.width > 20;
    });
  });
  assert.ok(contained, "窄屏权限开关被裁切");
  await panel.screenshot({ path: output + "/narrow.png" });
  const session = await share();
  const { request, invoke, first: lookup } = session;
  await fits();
  await panel.screenshot({ path: output + "/connected.png" });
  await page.setViewportSize({ width: 1320, height: 920 });
  await evaluateDemo(invoke);
  const battle = await lookup("list_records", "battle");
  const coop = await lookup("list_records", "coop");
  const photo = await lookup("list_media", "image");
  const film = await lookup("list_media", "video");
  assert.equal(film.duration, 18);
  assert.ok(film.loaded && photo.loaded);
  assert.equal(
    (await request("get_record", { handle: first.handle })).isError,
    true,
  );
  const stats = await invoke("analyze", {
    recent: 8,
    groupBy: "stage",
    limit: 2,
  });
  assert.equal((stats.totals as { count: number }).count, 8);
  const waves = await invoke("get_record", { handle: coop.handle });
  assert.equal(waves.kind, "coop");
  for (const [handle, times] of [
    [photo.handle, undefined],
    [film.handle, [0, 3, 10]],
  ] as const) {
    const result = await request("read_frames", { handle, times });
    const blocks = result.content;
    assert.ok(Array.isArray(blocks));
    const frames = blocks.filter((b) => b.type === "image");
    assert.equal(frames.length, times?.length ?? 1);
    for (const frame of frames) {
      assert.equal(frame.mimeType, "image/jpeg");
      assert.equal(Buffer.from(frame.data, "base64").readUInt16BE(), 65496);
    }
    if (times) assert.notEqual(frames[0].data, frames[1].data);
  }
  async function compareBytes(id: string, original: Buffer) {
    let offset = 0;
    while (offset < original.length) {
      const block = await invoke("read_media_bytes", {
        handle: id,
        offset,
        length: chunkSize,
      });
      assert.equal(block.size, original.length);
      const decoded = Buffer.from(String(block.data), "base64");
      assert.ok(
        decoded.length > 0 &&
          decoded.equals(original.subarray(offset, offset + decoded.length)),
        "传输内容不一致",
      );
      offset += decoded.length;
      assert.equal(block.nextOffset, offset < original.length ? offset : null);
    }
  }
  await compareBytes(film.handle, await readFile(video));
  await compareBytes(photo.handle, await readFile(image));
  const clip = join(work, "clip.mp4");
  const still = join(work, "still.png");
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-ss",
    "2",
    "-i",
    video,
    "-t",
    "11",
    "-c",
    "copy",
    clip,
  ]);
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-ss",
    "3",
    "-i",
    video,
    "-frames:v",
    "1",
    still,
  ]);
  const broken = {
    key: crypto.randomUUID(),
    name: "invalid.png",
    mimeType: "image/png",
    size: 4,
    offset: 0,
    data: "QUJDRA==",
  };
  assert.equal((await request("write_media_chunk", broken)).isError, true);
  for (const file of [clip, still]) {
    const original = await readFile(file);
    const common = {
      key: crypto.randomUUID(),
      name: file === clip ? "clip.mp4" : "still.png",
      mimeType: file === clip ? "video/mp4" : "image/png",
      size: original.length,
    };
    let offset = 0;
    const step = Math.min(chunkSize, Math.ceil(original.length / 2));
    while (offset < original.length) {
      const bytes = original.subarray(offset, offset + step);
      const piece = { ...common, offset, data: bytes.toString("base64") };
      const result = await invoke("write_media_chunk", piece);
      const retry = await invoke("write_media_chunk", piece);
      offset += bytes.length;
      assert.equal(
        result.nextOffset,
        offset === original.length ? null : offset,
      );
      assert.equal(retry.nextOffset, result.nextOffset);
      if (offset === original.length) {
        assert.equal(retry.created, false);
        assert.equal(result.handle, retry.handle);
        assert.equal(
          (await invoke("get_media", { handle: result.handle })).loaded,
          true,
        );
        await compareBytes(String(result.handle), original);
      }
    }
  }
  console.log("通过图片与录像原件分块读写、重复提交和全字节比对。");
  const handle = film.handle;
  assert.equal(
    (await request("read_frames", { handle, times: [19] })).isError,
    true,
  );
  assert.equal((await invoke("get_video_analysis", { handle })).status, "idle");
  assert.equal(
    (await invoke("start_video_analysis", { handle })).status,
    "running",
  );
  await expect
    .poll(async () => (await invoke("get_video_analysis", { handle })).status, {
      timeout: 30000,
    })
    .toBe("ready");
  const hud = await invoke("get_video_analysis", {
    handle,
    section: "hud",
    limit: 2,
  });
  assert.equal(hud.duration, 18);
  assert.equal(hud.total, 36);
  assert.equal(hud.nextOffset, 2);
  assert.equal(
    (
      await invoke("get_video_analysis", {
        handle,
        section: "hud",
        from: 3,
        to: 4,
      })
    ).total,
    3,
  );
  console.log("通过实际图片、录像抽帧、自动解析与区间分页。");

  await invoke("link_media", {
    handle,
    record: battle.handle,
    start: 0,
    end: 16,
  });
  await invoke("link_media", { handle: photo.handle, record: battle.handle });
  assert.equal(
    (await invoke("list_media", { record: battle.handle })).total,
    2,
  );
  await invoke("create_bookmark", {
    handle,
    key: crypto.randomUUID(),
    time: 5,
    title: "定格观察",
  });
  await invoke("update_record", { handle: coop.handle, addTags: ["复盘重点"] });
  const review = {
    handle,
    key: crypto.randomUUID(),
    time: 3,
    end: 6,
    title: "开局站位",
    text: "<b>检查侧路</b>",
  };
  assert.equal((await invoke("write_review", review)).created, true);
  assert.equal((await invoke("write_review", review)).created, false);
  for (const [target, title] of [
    [battle.handle, "对局复盘"],
    [coop.handle, "打工复盘"],
    [photo.handle, "截图复盘"],
  ]) {
    await invoke("write_review", {
      handle: target,
      key: crypto.randomUUID(),
      title,
      text: "确认下一次行动。",
    });
  }
  await invoke("open", { target: "media", handle, time: 3 });
  await expect(button("重新解析")).toBeVisible();
  await expect(page.locator('.reel-event[data-kind="review"]')).toHaveCount(1);
  await expect(page.locator(".aiReviews p")).toHaveText(review.text);
  await expect(page.locator(".aiReviews p b")).toHaveCount(0);
  await expect(page.locator(".ml")).toContainText("定格观察");
  await page
    .locator(".aiReviews")
    .screenshot({ path: output + "/video-review.png" });
  await invoke("open", { target: "record", handle: battle.handle });
  await expect(dialog.locator(".aiReviews")).toContainText("对局复盘");
  assert.equal((await request("open", { target: "home" })).isError, true);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await invoke("open", { target: "record", handle: coop.handle });
  await expect(dialog.locator(".aiReviews")).toContainText("打工复盘");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await invoke("open", { target: "notes" });
  await expect(page.locator(".reviewFeed article")).toHaveCount(4);
  await fits();
  await page.setViewportSize({ width: 360, height: 810 });
  await fits();
  await page
    .locator(".reviewFeed")
    .screenshot({ path: output + "/reviews-narrow.png" });
  await page.setViewportSize({ width: 1320, height: 920 });
  await page
    .locator(".reviewFeed")
    .screenshot({ path: output + "/reviews.png" });
  await page.reload();
  await session.revoked();
  await button("复盘").click();
  await expect(page.locator(".reviewFeed article")).toHaveCount(4);
  page.once("dialog", (d) => d.accept());
  await button("移除 AI 建议 · 截图复盘").click();
  await expect(page.locator(".reviewFeed article")).toHaveCount(3);
  console.log("通过复盘、素材关联、书签、时间轴、撤销授权和刷新后回读。");

  await settings();
  const previous = await share();
  await button("切换游戏").click();
  await button("添加游戏").click();
  await dialog.getByLabel("游戏名称", { exact: true }).fill("环岛挑战");
  await button("创建并切换").click();
  await previous.revoked();
  await settings();
  await expect(panel).not.toContainText("斯普拉遁");
  await panel.getByRole("button", { name: /额外权限/ }).click();
  await check("允许写入").check();
  await check("操作当前窗口").check();
  await check("素材与解析结果").check();
  await check("启动录像解析").check();
  const custom = await share();
  assert.equal((await custom.invoke("get_context")).battles, 0);
  assert.equal(
    (await custom.request("list_records", { kind: "coop" })).isError,
    true,
  );
  const transitions = join(work, "transitions.mp4");
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=red:s=320x180:r=12:d=5[a];color=black:s=320x180:r=12:d=2[b];color=blue:s=320x180:r=12:d=6[c];[a][b][c]concat=n=3:v=1:a=0",
    "-c:v",
    "libx264",
    "-g",
    "6",
    transitions,
  ]);
  await custom.invoke("open", { target: "media" });
  const picker = page.waitForEvent("filechooser");
  await button("打开录像或截图").click();
  await (await picker).setFiles(transitions);
  await expect(button("解析视频")).toBeEnabled();
  const customVideo = await custom.first("list_media", "video");
  const file = { handle: customVideo.handle };
  assert.equal((await custom.request("read_media_bytes", file)).isError, true);
  assert.equal(
    (await custom.request("read_frames", { ...file, times: [2] })).isError,
    true,
  );
  await custom.invoke("start_video_analysis", file);
  await expect(button("重新解析")).toBeVisible({ timeout: 30000 });
  const signal = await custom.invoke("get_video_analysis", file);
  assert.equal(signal.gameSpecific, false);
  assert.equal((signal.counts as { hud: number }).hud, 0);
  await expect(
    page.locator('.reel-event[data-kind="cut"]').first(),
  ).toBeVisible();
  await expect(page.locator('.reel-event[data-kind="kill"]')).toHaveCount(0);
  const added = await custom.invoke("create_match", {
    key: crypto.randomUUID(),
    time: Date.now(),
    mode: "竞速",
    stage: "码头",
    result: "win",
  });
  await custom.invoke("write_review", {
    handle: added.handle,
    key: crypto.randomUUID(),
    title: "出弯时机",
    text: "提前观察出口。",
  });
  await custom.invoke("open", { target: "record", handle: added.handle });
  await expect(dialog.locator(".aiReviews")).toContainText("出弯时机");
  await page.keyboard.press("Escape");
  await page.reload();
  await custom.revoked();
  await button("复盘").click();
  await expect(page.locator(".reviewFeed")).toContainText("出弯时机");
  await expect(page.locator(".reviewFeed")).not.toContainText("打工");
  await settings();
  const practice = await share();
  await button("Matchstamp 入门").click();
  await expect(page.locator(".shell[data-practice]")).toHaveCount(1);
  await practice.revoked();
  await expect(button("暂停引导")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".shell[data-practice]")).toHaveCount(0);
  await settings();
  await panel.getByRole("button", { name: /额外权限/ }).click();
  await check("允许写入").check();
  const stale = await share();
  const other = await page.context().newPage();
  await other.goto(origin);
  await other
    .getByRole("button", { name: "手记一局", exact: true })
    .first()
    .click();
  const form = other.getByRole("dialog");
  await form.getByLabel("标题", { exact: true }).fill("另一窗口的修改");
  await form.getByRole("button", { name: "保存对局", exact: true }).click();
  await expect(other.locator(".local")).toHaveText("已保存到本地");
  await other.close();
  const result = await stale
    .request("create_match", {
      key: crypto.randomUUID(),
      time: Date.now(),
      mode: "竞速",
      stage: "冲突",
      result: "lose",
    })
    .catch(() => undefined);
  assert.ok(!result || result.isError, "保存发生冲突时不应返回成功");
  await expect(page.getByRole("alert")).toContainText("本次变更未保存");
  await stale.revoked();
  await page.reload();
  await button("对局").click();
  await expect(page.locator("main")).toContainText("另一窗口的修改");
  await expect(page.locator("main")).not.toContainText("冲突");
  console.log("通过练习撤权与多窗口写入冲突保护。");
  assert.deepEqual(errors, []);
  console.log("通过切换游戏、自建游戏写入、刷新持久化和离线数据隔离。");
} finally {
  await Promise.allSettled(clients.map((client) => client.close()));
  await browser?.close();
  await app?.stop();
  await rm(work, { recursive: true, force: true });
}

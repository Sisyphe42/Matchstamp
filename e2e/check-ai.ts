import assert from "node:assert/strict";
import { aiSamples } from "./test-media";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, type Browser, type Page } from "@playwright/test";
import { aiPath, request, type RequestBody } from "../src/ai/protocol";
import { host, originFor } from "../mcp/server";
import { installClientPlugin, testHost, waitForWorkspace } from "./test-host";
import { checkModelSettings } from "./check-model-settings";

const work = await mkdtemp(join(tmpdir(), "matchstamp-ai-"));
const output = "test-results/ai";
const secret = crypto.randomUUID();
const calls: string[] = [];
let aborted = 0;
const upstream = createServer(async (req, res) => {
  assert.equal(req.headers.authorization, "Bearer " + secret);
  assert.equal(req.url, "/v1/chat/completions");
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString();
  assert.ok(!text.includes(secret));
  calls.push(text);
  if (text.includes("等待取消")) {
    res.once("close", () => aborted++);
    return;
  }
  if (text.includes("临时错误")) {
    res.writeHead(429);
    return res.end(secret);
  }
  res.end(
    JSON.stringify({
      choices: [
        {
          message: { content: "建议草稿，核对 54321 后再保存。" },
          finish_reason: "stop",
        },
      ],
    }),
  );
});

let browser: Browser | undefined;
let app: Awaited<ReturnType<typeof testHost>> | undefined;
let page: Page | undefined;
try {
  await mkdir(output, { recursive: true });
  upstream.listen(0, host);
  await once(upstream, "listening");
  const addr = upstream.address();
  assert.ok(addr && typeof addr !== "string");
  Object.assign(process.env, {
    MATCHSTAMP_AI_SETTINGS_DIR: work,
    MATCHSTAMP_AI_MODE: "openai",
    MATCHSTAMP_AI_MODEL: "test-vision",
    MATCHSTAMP_AI_VISION: "1",
    MATCHSTAMP_AI_BASE_URL: originFor(addr.port) + "/v1",
    MATCHSTAMP_AI_API_KEY: secret,
  });
  const { video, image } = aiSamples(work);

  app = await testHost(process.argv[2]);
  const { origin } = app;
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL ?? "msedge",
  });
  const context = await browser.newContext({
    viewport: { width: 1320, height: 920 },
    reducedMotion: "reduce",
  });
  const errors: string[] = [];
  const requests: RequestBody[] = [];
  page = await context.newPage();
  const view = page;
  view.setDefaultTimeout(10000);
  view.on("pageerror", (e) => errors.push(e.message));
  view.on("request", (r) => {
    const url = new URL(r.url());
    if (/^https?:/.test(r.url()) && url.origin !== origin)
      errors.push("页面访问外部地址");
    if (url.pathname === aiPath) requests.push(request.parse(r.postDataJSON()));
  });
  await view.addInitScript(() =>
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined }),
  );
  const button = (name: string) =>
    view.getByRole("button", { name, exact: true }).first();
  const ai = view.getByRole("dialog", { name: "AI 复盘" });
  const panel = view.getByRole("region", { name: "内置 AI" });
  const question = ai.getByLabel("想复盘什么？");
  const draft = ai.getByLabel("建议草稿");
  const generate = () => button("生成建议").click();
  const save = async (title: string) => {
    await expect(draft).toHaveValue(/核对/);
    await ai.getByLabel("建议标题").fill(title);
    await draft.fill("已编辑 · " + title);
    await button("保存建议").click();
    await expect(ai).toHaveCount(0);
  };
  async function settings() {
    await button("资料与设置").click();
    await button("软件设置").click();
    await expect(panel).toBeVisible();
  }
  async function openFile(path: string) {
    const picker = view.waitForEvent("filechooser");
    await button("打开录像或截图").click();
    await (await picker).setFiles(path);
  }
  if (["--app", "--client"].includes(process.argv[2])) await installClientPlugin(view, origin);
  await view.goto(origin + "/#ai");
  await waitForWorkspace(view);
  await expect(panel).toBeVisible();
  assert.equal(requests.length, 0);
  assert.ok(!(await view.content()).includes(secret));
  const language = view.locator("#app-language");
  await language.selectOption("en");
  await expect(button("Enable MCP")).toBeVisible();
  await expect(button("Connect built-in AI")).toBeVisible();
  await button("Model settings").click();
  const modelSettings = view.getByRole("dialog", { name: "Model settings" });
  await expect(modelSettings.getByLabel("Model ID")).toBeVisible();
  await view.keyboard.press("Escape");
  await expect(modelSettings).toHaveCount(0);
  await language.selectOption("zh-CN");
  await checkModelSettings(view, origin, output, secret);
  await button("连接内置 AI").click();
  await expect(panel).toContainText("test-vision");
  assert.equal(calls.length, 0);
  assert.equal((await fetch(origin + "/mcp")).status, 404);
  await button("发起复盘").click();
  await expect(ai).toBeVisible();
  await ai.getByRole("checkbox", { name: "最近 10 场汇总" }).check();
  await question.fill("等待取消");
  await generate();
  await expect.poll(() => calls.length).toBe(1);
  await button("取消生成").click();
  await expect.poll(() => aborted).toBe(1);
  await question.fill("临时错误");
  await generate();
  await expect(ai.getByRole("alert")).toContainText("用量限制");
  assert.ok(!(await view.content()).includes(secret));
  await question.fill("优先改善什么？");
  await generate();
  await expect(draft).toHaveValue(/核对/);
  assert.ok(calls.at(-1)?.includes("最近 10"));
  await expect(ai.getByRole("status")).toContainText("文字资料中未找到 54321");
  await draft.fill("已核对原始资料");
  await expect(ai.getByText(/文字资料中未找到/)).toHaveCount(0);
  await ai.locator(".aiData summary").click();
  await expect(ai.locator(".aiFacts")).toContainText("最近 10");
  await button("放弃草稿").click();
  await view.keyboard.press("Escape");
  await button("复盘").click();
  await expect(view.locator(".aiReviews")).toHaveCount(0);

  await button("对局").click();
  await button("卡片").click();
  await view.locator(".battleCard .bcOpen").first().click();
  const detail = view.locator("dialog.sheet[open]").first();
  await button("AI 复盘").click();
  await view.setViewportSize({ width: 360, height: 780 });
  await expect(ai).toBeVisible();
  assert.ok(await ai.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
  await ai.screenshot({ path: join(output, "battle-360.png") });
  await generate();
  await save("对局练习");
  await expect(detail.locator(".aiReviews")).toContainText("已编辑 · 对局练习");
  await expect(detail.locator(".aiReviews")).toContainText(
    "内置 AI · test-vision",
  );
  await view.keyboard.press("Escape");
  await view.setViewportSize({ width: 1320, height: 920 });
  await view.locator(".recordTabs button", { hasText: "打工" }).click();
  await view.locator(".coopRowOpen").first().click();
  await button("AI 复盘").click();
  await expect(ai).toContainText("团队金鲑鱼卵");
  await generate();
  await save("打工练习");
  await view.keyboard.press("Escape");

  await button("媒体").click();
  await openFile(image);
  await expect(view.locator(".ml-list")).toContainText("private_photo");
  await button("AI 复盘").click();
  await expect(button("生成建议")).toBeDisabled();
  await ai.getByRole("checkbox", { name: "图片预览" }).check();
  await expect(ai.locator(".aiImages img")).toHaveCount(1);
  await generate();
  await save("图片练习");
  assert.equal(calls.at(-1)?.split("data:image/jpeg;base64,").length, 2);
  await openFile(video);
  const player = view.locator(".ml video");
  await expect
    .poll(() => player.evaluate((v: HTMLVideoElement) => v.duration))
    .toBe(12);
  await button("解析视频").click();
  await expect(button("重新解析")).toBeVisible({ timeout: 45000 });
  await player.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 6;
  });
  await button("AI 复盘").click();
  await expect(
    ai.getByRole("checkbox", { name: "本机解析线索" }),
  ).toBeChecked();
  await ai.getByRole("checkbox", { name: "3 张静帧" }).check();
  await expect(ai.locator(".aiImages img")).toHaveCount(3);
  await ai.screenshot({ path: join(output, "video.png") });
  await generate();
  await save("录像练习");
  assert.equal(calls.at(-1)?.split("data:image/jpeg;base64,").length, 4);
  assert.match(calls.at(-1)!, /本机解析线索/);
  assert.match(calls.at(-1)!, /00:03、00:06、00:09/);
  assert.doesNotMatch(
    calls.join(""),
    /private_photo|private_movie|演示档案|profileId|targetId|fileName|replayCode/,
  );
  await player.evaluate(
    (v: HTMLVideoElement) =>
      new Promise<void>((resolve) => {
        v.addEventListener(
          "seeked",
          () => {
            v.addEventListener(
              "seeking",
              () => {
                v.dataset.reviewSeek = String(v.currentTime);
                v.pause();
              },
              { once: true },
            );
            resolve();
          },
          { once: true },
        );
        v.currentTime = 1;
      }),
  );
  await view.locator(".aiReviews .reviewTime").click();
  await expect
    .poll(async () => Number(await player.getAttribute("data-review-seek")))
    .toBeCloseTo(6, 1);
  await view.reload();
  await waitForWorkspace(view);
  await button("复盘").click();
  await expect(view.locator(".aiReviews article")).toHaveCount(4);
  await settings();
  await button("连接内置 AI").click();
  await button("断开连接").click();
  await expect(button("连接内置 AI")).toBeVisible();
  await expect.poll(() => requests.at(-1)?.action).toBe("disconnect");
  await button("连接内置 AI").click();
  await expect(button("断开连接")).toBeVisible();
  await button("切换游戏").click();
  await button("添加游戏").click();
  await view.getByLabel("游戏名称", { exact: true }).fill("测试赛道");
  await button("创建并切换").click();
  await expect.poll(() => requests.at(-1)?.action).toBe("disconnect");
  await button("手记一局").click();
  await view.getByLabel("标题", { exact: true }).fill("private_match");
  await view.locator("textarea[name=notes]").fill("手写内容仅本机");
  await button("保存对局").click();
  await button("复盘").click();
  await expect(view.locator(".aiReviews")).toHaveCount(0);
  await button("AI 复盘").click();
  await ai.getByRole("button", { name: "模型设置" }).click();
  const picker = view.getByRole("dialog", { name: "模型设置" });
  await expect(picker.getByLabel("模型 ID")).toHaveValue("test-vision");
  await view.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(ai).toBeVisible();
  await button("连接内置 AI").click();
  await expect(ai).toContainText("测试赛道");
  await expect(ai).not.toContainText("斯普拉遁");
  await generate();
  await expect(draft).toHaveValue(/核对/);
  assert.doesNotMatch(calls.at(-1)!, /private_match|手写内容仅本机/);
  await button("放弃草稿").click();
  await ai.getByRole("checkbox", { name: "已保存的笔记" }).check();
  await generate();
  await save("弯道练习");
  assert.match(calls.at(-1)!, /手写内容仅本机/);
  await expect(view.locator(".aiReviews")).toContainText("弯道练习");
  await settings();
  await button("Matchstamp 入门").click();
  await expect(view.locator(".shell[data-practice]")).toHaveCount(1);
  await expect.poll(() => requests.at(-1)?.action).toBe("disconnect");
  await expect(button("AI 复盘")).toHaveCount(0);
  await expect(button("暂停引导")).toBeVisible();
  await view.keyboard.press("Escape");
  await expect(view.locator(".shell[data-practice]")).toHaveCount(0);
  await button("复盘").click();
  await button("AI 复盘").click();
  await button("连接内置 AI").click();
  await generate();
  await ai.getByLabel("建议标题").fill("冲突时不能保存");
  const other = await context.newPage();
  await other.goto(origin);
  await waitForWorkspace(other);
  await other
    .getByRole("button", { name: "手记一局", exact: true })
    .first()
    .click();
  await other
    .getByRole("dialog")
    .getByLabel("标题", { exact: true })
    .fill("另一窗口的新记录");
  await other.getByRole("button", { name: "保存对局", exact: true }).click();
  await expect(other.locator(".local")).toHaveText("已保存到本地");
  await other.close();
  await button("保存建议").click();
  await expect(view.getByRole("alert")).toContainText("本次变更未保存");
  await expect.poll(() => requests.at(-1)?.action).toBe("disconnect");
  await view.reload();
  await waitForWorkspace(view);
  await button("复盘").click();
  await expect(view.locator(".aiReviews")).not.toContainText("冲突时不能保存");
  await expect(view.locator(".aiReviews")).toContainText("弯道练习");
  await button("对局").click();
  await expect(view.locator("main")).toContainText("另一窗口的新记录");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: local AI, cancellation, draft, profiles, anonymous records, media previews, analysis, save and reload",
  );
} catch (e) {
  await page?.screenshot({ path: join(output, "failure.png") }).catch(() => {});
  throw e;
} finally {
  await browser?.close();
  await app?.stop();
  upstream.closeAllConnections();
  upstream.close();
  await rm(work, { recursive: true, force: true });
}

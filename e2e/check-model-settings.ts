import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { settingsFile } from "../src/ai/transfer";
import { waitForWorkspace } from "./test-host";
import { host, originFor } from "../mcp/server";

export async function checkModelSettings(
  page: Page,
  origin: string,
  output: string,
  envKey: string,
) {
  const token = crypto.randomUUID();
  const calls: {
    path: string;
    key?: string;
    body: string;
    anthropic?: string | string[];
  }[] = [];
  const upstream = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    const path = req.url!;
    calls.push({
      path,
      key: req.headers.authorization,
      body,
      anthropic: req.headers["x-api-key"],
    });
    if (path === "/api/tags")
      return res.end(
        JSON.stringify({
          models: ["local-a", "local-b", "fake:cloud"].map((name) => ({
            name,
            size: 2 ** 24,
          })),
        }),
      );
    if (path === "/api/show")
      return res.end(JSON.stringify({ capabilities: ["completion"] }));
    if (path === "/api/v1/models")
      return res.end(
        JSON.stringify({ data: [{ id: "text-a" }, { id: "vision-b" }] }),
      );
    if (path === "/wait/models") return;
    if (path === "/api/v1/responses")
      return res.end(
        JSON.stringify({
          status: "completed",
          output: [
            {
              type: "message",
              role: "assistant",
              content: [{ type: "output_text", text: "via responses" }],
            },
          ],
        }),
      );
    if (path === "/api/v1/messages")
      return res.end(
        JSON.stringify({
          stop_reason: "end_turn",
          content: [{ type: "text", text: "via messages" }],
        }),
      );
    if (path.endsWith("/chat/completions")) {
      return res.end(
        JSON.stringify({
          choices: [{ message: { content: "mock-response" } }],
        }),
      );
    }
    res.writeHead(404);
    res.end(token);
  });
  upstream.listen(0, host);
  await once(upstream, "listening");
  const addr = upstream.address();
  assert.ok(addr && typeof addr !== "string");
  const local = originFor(addr.port);
  const root = local + "/api/v1";
  const section = page.getByRole("region", { name: "内置 AI" });
  const dialog = page.getByRole("dialog", { name: "模型设置" });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const key = dialog.getByLabel("API 密钥");
  const base = dialog.getByLabel("接口地址");
  const model = dialog.getByLabel("模型 ID");
  const list = dialog.getByLabel("选择模型");
  const open = () => button("模型设置").click();
  const save = async () => {
    await button("保存配置").click();
    await expect(dialog).toHaveCount(0);
    await expect(button("连接内置 AI")).toBeVisible();
  };
  let other: Page | undefined;
  try {
    await open();
    await expect(button("OpenAI")).toHaveAttribute("aria-pressed", "true");
    await expect(button("导出配置")).toBeDisabled();
    await expect(key).toHaveValue("");
    await expect(key).toHaveAttribute("placeholder", /环境配置/);
    await expect(model).toHaveValue("test-vision");
    assert.ok(!(await page.content()).includes(envKey));
    await base.fill("invalid");
    await button("获取模型").click();
    await expect(dialog.getByRole("alert")).toContainText("HTTPS");
    await base.fill(local + "/wait");
    await button("获取模型").click();
    await expect.poll(() => calls.length).toBe(1);
    await button("取消请求").click();
    await base.fill(local + "/unsupported");
    await button("获取模型").click();
    await expect(dialog.getByRole("alert")).toContainText("404");
    await expect(model).toBeEditable();
    await base.fill(root);
    await expect(dialog).toContainText("原密钥不会发送到新接口");
    await key.fill(token);
    await button("获取模型").click();
    await list.selectOption("vision-b");
    await button("手动输入").click();
    await expect(model).toHaveValue("vision-b");
    await button("从列表选择").click();
    await expect(list).toHaveValue("vision-b");
    await dialog.getByLabel("允许附带图片和录像静帧").check();
    await button("测试模型").click();
    await expect(dialog.getByRole("status")).toContainText("vision-b 已响应");
    assert.equal(calls.at(-1)?.key, "Bearer " + token);
    const probe = JSON.parse(calls.at(-1)!.body);
    assert.equal(probe.model, "vision-b");
    assert.deepEqual(probe.messages, [
      { role: "user", content: "请只回复 OK。" },
    ]);
    await save();
    assert.equal(calls.length, 4);
    await button("连接内置 AI").click();
    await expect(section).toContainText("文字与画面");
    await expect(section).toContainText("vision-b");
    await button("发起复盘").click();
    await button("生成建议").click();
    await expect(page.getByLabel("建议草稿")).toHaveValue("mock-response");
    const review = calls.at(-1)!;
    assert.equal(review.path, "/api/v1/chat/completions");
    assert.equal(review.key, "Bearer " + token);
    assert.equal(JSON.parse(review.body).model, "vision-b");
    await button("放弃草稿").click();
    await page.keyboard.press("Escape");
    other = await page.context().newPage();
    await other.goto(origin + "/#ai");
    await waitForWorkspace(other);
    await other.getByRole("button", { name: "模型设置" }).click();
    await expect(other.getByLabel("模型 ID")).toHaveValue("vision-b");
    await page.bringToFront();
    await open();
    await expect(key).toHaveValue("");
    await expect(key).toHaveAttribute("placeholder", /留空沿用/);
    await page.setViewportSize({ width: 360, height: 780 });
    assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
    await dialog.screenshot({ path: join(output, "settings-360.png") });
    await button("本机 Ollama").click();
    await dialog.getByLabel("服务地址").fill(local);
    await button("获取模型").click();
    await list.selectOption("local-b");
    await expect(list.locator("option")).toHaveCount(3);
    await button("测试模型").click();
    await expect(dialog.getByRole("status")).toContainText(
      "local-b 已响应 · 仅文字",
    );
    await save();
    await other.getByRole("button", { name: "保存配置" }).click();
    await expect(other.getByRole("alert")).toContainText("其他窗口");
    await expect(
      other.getByRole("button", { name: "保存配置" }),
    ).toBeDisabled();
    await other.close();
    other = undefined;
    await page.setViewportSize({ width: 1320, height: 920 });
    await page.goto(origin + "/#ai");
    await waitForWorkspace(page);
    await button("连接内置 AI").click();
    await expect(section).toContainText("仅文字");
    await expect(section).toContainText("local-b");
    await button("发起复盘").click();
    await button("生成建议").click();
    await expect(page.getByLabel("建议草稿")).toHaveValue("mock-response");
    assert.equal(calls.at(-1)?.path, "/v1/chat/completions");
    assert.equal(JSON.parse(calls.at(-1)!.body).model, "local-b");
    await button("放弃草稿").click();
    await page.keyboard.press("Escape");
    await open();
    await button("OpenAI").click();
    await expect(base).toHaveValue(root);
    await expect(model).toHaveValue("vision-b");
    assert.ok(!(await page.content()).includes(token));
    assert.ok(
      !JSON.stringify(
        await page.context().storageState({ indexedDB: true }),
      ).includes(token),
    );
    await button("获取模型").click();
    await expect(list).toHaveValue("vision-b");
    assert.equal(calls.at(-1)?.key, "Bearer " + token);
    await button("移除密钥").click();
    await expect(key).toHaveAttribute("placeholder", "保存后移除");
    await button("获取模型").click();
    await expect(list).toHaveValue("vision-b");
    assert.equal(calls.at(-1)?.key, undefined);
    await list.selectOption("text-a");
    await dialog.getByLabel("允许附带图片和录像静帧").uncheck();
    await save();
    await open();
    await expect(key).toHaveAttribute("placeholder", /免密/);
    await expect(model).toHaveValue("text-a");
    await expect(dialog.getByLabel("允许附带图片和录像静帧")).not.toBeChecked();
    page.once("dialog", (message) => message.accept());
    await button("恢复默认").click();
    await expect(dialog).toHaveCount(0);
    await expect(section).toContainText("已恢复默认设置");
    assert.ok(
      calls.every(
        (c) =>
          !c.key ||
          (c.key === "Bearer " + token && c.path.startsWith("/api/v1/")),
      ),
    );
    const keys = {
      Responses: crypto.randomUUID(),
      Anthropic: crypto.randomUUID(),
    };
    const password = crypto.randomUUID();
    const checkDraft = async (mode: keyof typeof keys) => {
      const suffix = mode === "Responses" ? "responses" : "messages";
      await button("连接内置 AI").click();
      await expect(section).toContainText(mode);
      await button("发起复盘").click();
      await button("生成建议").click();
      await expect(page.getByLabel("建议草稿")).toHaveValue("via " + suffix);
      const review = calls.at(-1)!;
      assert.equal(review.path, "/api/v1/" + suffix);
      assert.equal(
        review.key,
        mode === "Responses" ? "Bearer " + keys.Responses : undefined,
      );
      assert.equal(
        review.anthropic,
        mode === "Anthropic" ? keys.Anthropic : undefined,
      );
      assert.equal(JSON.parse(review.body).model, "vision-b");
      await button("放弃草稿").click();
      await page.keyboard.press("Escape");
    };
    for (const mode of ["Responses", "Anthropic"] as const) {
      await open();
      await button(mode).click();
      await expect(base).toHaveValue("");
      await expect(key).toHaveValue("");
      await base.fill(root);
      await key.fill(keys[mode]);
      await button("OpenAI").click();
      await expect(key).toHaveValue("");
      await button(mode).click();
      await expect(key).toHaveValue(keys[mode]);
      await button("获取模型").click();
      await list.selectOption("vision-b");
      await button("测试模型").click();
      await expect(dialog.getByRole("status")).toContainText("已响应");
      await save();
      await checkDraft(mode);
    }

    const exportFile = async (includeKeys: boolean) => {
      await button("导出配置").click();
      const box = page.getByRole("dialog", { name: "导出模型配置" });
      const checkbox = box.getByLabel("包含密钥");
      await expect(checkbox).not.toBeChecked();
      if (includeKeys) {
        await checkbox.check();
        await box.getByLabel("设置导出口令").fill(password);
        await box.getByLabel("确认口令").fill("mismatch");
        await button("下载配置").click();
        await expect(box.getByRole("alert")).toContainText("不一致");
        await box.getByLabel("确认口令").fill(password);
      }
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 20000 }),
        button("下载配置").click({ noWaitAfter: true }),
      ]);
      assert.equal(
        download.suggestedFilename(),
        includeKeys ? "Matchstamp-模型配置-加密.json" : "Matchstamp-模型配置.json",
      );
      const file = await readFile(await download.path());
      for (const key of [password, envKey, ...Object.values(keys)])
        assert.ok(!file.includes(key));
      const data = settingsFile.parse(JSON.parse(file.toString()));
      assert.equal(data.encrypted, includeKeys);
      if (!data.encrypted) {
        assert.equal(data.settings.responses?.model, "vision-b");
        assert.equal(data.settings.anthropic?.base, root);
        assert.equal(data.settings.compatible, undefined);
      }
      await button("返回模型设置").click();
      return {
        name: download.suggestedFilename(),
        mimeType: "application/json",
        buffer: file,
      };
    };
    await open();
    const plain = await exportFile(false);
    const encrypted =
      process.platform === "win32" ? await exportFile(true) : undefined;
    const reset = async () => {
      page.once("dialog", (message) => message.accept());
      await button("恢复默认").click();
      await expect(dialog).toHaveCount(0);
      await open();
    };
    await reset();
    for (const file of encrypted ? [plain, encrypted] : [plain]) {
      const count: number = calls.length;
      await button("导入配置").click();
      const restore = page.getByRole("dialog", { name: "导入模型配置" });
      const input = restore.getByLabel("配置文件");
      await input.setInputFiles({ ...file, buffer: Buffer.from("{}") });
      await expect(restore.getByRole("alert")).toContainText("无法识别");
      await input.setInputFiles(file);
      if (file === encrypted) {
        await restore.getByLabel("导入口令").fill(crypto.randomUUID());
        await button("预览配置").click();
        await expect(restore.getByRole("alert")).toContainText("不正确");
        await restore.getByLabel("导入口令").fill(password);
      }
      await button("预览配置").click();
      await expect(restore).toContainText("Anthropic · 启用");
      await expect(restore).toContainText(
        file === encrypted ? "导入密钥" : "无密钥",
      );
      await expect(restore).toContainText(root);
      await page.setViewportSize({ width: 360, height: 780 });
      assert.ok(
        await restore.evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      );
      await restore.screenshot({ path: join(output, "import-360.png") });
      await button("确认导入").click();
      await expect(restore).toHaveCount(0, { timeout: 15000 });
      await page.setViewportSize({ width: 1320, height: 920 });
      assert.equal(calls.length, count);
      await expect(section).toContainText("已导入");
      if (file === encrypted) await checkDraft("Anthropic");
      await open();
      await expect(button("Anthropic")).toHaveAttribute("aria-pressed", "true");
      await expect(key).toHaveValue("");
      await expect(key).toHaveAttribute(
        "placeholder",
        file === encrypted ? /加密保存/ : /免密/,
      );
      await button("Responses").click();
      await expect(key).toHaveAttribute(
        "placeholder",
        file === encrypted ? /加密保存/ : /免密/,
      );
    }
    const storage = JSON.stringify(
      await page.context().storageState({ indexedDB: true }),
    );
    for (const secret of [password, envKey, ...Object.values(keys)])
      assert.ok(!storage.includes(secret));
    await reset();
    await button("取消").click();
    console.log(
      "PASS: Responses, Anthropic, isolated credentials, safe exports and import preview",
    );
    assert.equal((await fetch(origin + "/mcp")).status, 404);
    console.log(
      "PASS: AI settings, provider isolation, model listing, probes, secrets, stale window and reset",
    );
  } finally {
    await other?.close();
    upstream.closeAllConnections();
    upstream.close();
  }
}

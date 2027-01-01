import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { checkWebImport } from "./webImport.mjs";
import { checkWebCredentials } from "./webCredentials.mjs";
import { checkWebRotations } from "./rotations.mjs";
import { checkSitePlugins } from "./webPluginUpdates.mjs";
import { webNavigation } from "./webNavigation.mjs";

const site = process.argv[2]
  ? new URL(process.argv[2])
  : pathToFileURL(resolve("dist-web/index.html"));
const hosted = site.protocol !== "file:";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
try {
  const page = await browser.newPage({
    colorScheme: "dark",
    offline: !hosted,
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 820 },
  });
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (entry) => {
    if (entry.type() === "error") problems.push(entry.text());
  });
  await page.route(/^https?:/, (route) => {
    const request = route.request();
    const target = new URL(request.url());
    if (
      request.resourceType() === "document" &&
      target.origin === site.origin &&
      target.pathname === site.pathname
    )
      return route.continue();
    problems.push(request.resourceType() + " " + target.pathname);
    return route.abort();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const navigation = webNavigation(hosted, 30_000);
  const response = await page.goto(site.href, navigation);
  if (hosted) {
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'",
    );
    expect(headers["content-security-policy"]).toContain(
      "connect-src 'self' https:",
    );
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    const schedules = new URL("/api/schedules", site);
    const publicResult = await page.request.get(schedules.href, {
      maxRedirects: 0,
    });
    expect(publicResult.status()).toBe(200);
    const data = await publicResult.json();
    expect(data.updated).toBeGreaterThan(Date.now() - 3600000);
    expect(data.slots.some((slot) => slot.kind === "battle")).toBe(true);
    expect(data.slots.some((slot) => slot.kind === "coop")).toBe(true);
    expect(JSON.stringify(data)).not.toMatch(/currentPlayer|https:|image/);
    await publicResult.dispose();
    const invalid = await page.request.post(schedules.href, {
      maxRedirects: 0,
    });
    expect(invalid.status()).toBe(405);
    expect(invalid.headers()["cache-control"]).toContain("no-store");
    await invalid.dispose();
    const relay = new URL("/api/stat-uploads", site);
    const rejected = await page.request.get(relay.href, { maxRedirects: 0 });
    expect(rejected.status()).toBe(405);
    expect(rejected.headers()["cache-control"]).toContain("no-store");
    await rejected.dispose();
    const noKey = await page.request.post(relay.href, {
      maxRedirects: 0,
      headers: { Origin: site.origin, "X-Matchstamp-Kind": "vs" },
    });
    expect(noKey.status()).toBe(401);
    await noKey.dispose();
    const crossOrigin = await page.request.post(relay.href, {
      maxRedirects: 0,
      headers: { Origin: site.origin + ".invalid", "X-Matchstamp-Kind": "vs" },
    });
    expect(crossOrigin.status()).toBe(403);
    expect(crossOrigin.headers()["cache-control"]).toContain("no-store");
    await crossOrigin.dispose();
    for (const path of [
      "/mcp",
      "/__matchstamp/runtime",
      "/__matchstamp/ai",
      "/__matchstamp/stat-config",
      "/__matchstamp/read",
      "/__matchstamp/splat-assets/index.json",
      "/.env",
      "/src/main.tsx",
      "/api/schedules.ts",
      "/api/stat-uploads.ts",
      "/wrangler.json",
      "/worker/index.ts",
      "/package.json",
    ]) {
      const probe = await page.request.get(new URL(path, site).href, {
        maxRedirects: 0,
      });
      expect(probe.status(), path).toBe(404);
      await probe.dispose();
    }
  }
  await expect(page).toHaveTitle("Matchstamp");
  await expect(
    page.locator('meta[http-equiv="Content-Security-Policy"]'),
  ).toHaveAttribute("content", /script-src 'unsafe-inline' blob:/);
  await expect(
    page.locator('meta[http-equiv="Content-Security-Policy"]'),
  ).toHaveAttribute("content", /connect-src 'self' https:/);
  await expect(page.locator(".profile")).toContainText("112 条记录");
  async function checkImage(selector, stage = false) {
    const image = page.locator(selector).first();
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute(
      "src",
      stage ? /^data:image\/webp;base64,/ : /^data:image\/png;base64,/,
    );
    await image.evaluate((img) => img.decode());
    if (stage)
      expect(await image.evaluate((img) => img.naturalWidth)).toBeGreaterThanOrEqual(800);
  }
  await checkImage(".poster .cast");
  await checkImage(".stageScenery", true);
  await button("切换到浅色模式").click();
  await page.reload(navigation);
  await expect(button("切换到深色模式")).toBeVisible();
  await button("对局").click();
  await button("卡片").click();
  await page.locator(".battleCard .bcOpen").first().click();
  await expect(page.getByRole("dialog", { name: "对局详情" })).toBeVisible();
  await page.locator(".rosterPlayerBtn").first().click();
  await checkImage(".pcBannerImg");
  await checkImage(".pcGearImg");
  await checkImage(".pcNplBadge");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(".recordTabs button", { hasText: "打工" }).click();
  await expect(page.locator(".coopRowOpen")).toHaveCount(12);
  await checkImage(".coopStagePhoto", true);
  await checkImage(".coopBrandTag");
  await page.locator(".coopRowOpen").first().click();
  await expect(page.locator(".coopWaveBar").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await button("媒体").click();
  const help = page.locator(".ml-web-help");
  await help.getByText("视频在本机解析，原片不会上传").click();
  await expect(help.getByText(/不能只填磁盘路径/)).toBeVisible();
  await expect(help).toContainText("重连原文件");
  await expect(help).toContainText("刷新后需重新解析");
  await button("资料与设置").click();
  await button("游戏设置").click();
  await expect(page.getByText("网页版", { exact: true })).toBeVisible();
  if (hosted)
    await expect(page.getByText(/Sendou 令牌直发官方站点/)).toBeVisible();
  await expect(page.getByLabel("自动检查新局")).toHaveCount(0);
  await button("软件设置").click();
  await expect(button("检查更新")).toHaveCount(hosted ? 1 : 0);
  const limits = page.getByRole("region", { name: "网页版功能与限制" });
  await expect(limits).toContainText("本地视频解析");
  await expect(limits).toContainText("档案只保存在当前浏览器和站点");
  await expect(limits).toContainText("自动清理缓存和网站数据");
  await expect(limits).toContainText("持久存储");
  await expect(limits).toContainText("本机游戏插件");
  await expect(page.getByText("需要 Matchstamp 本机版")).toBeVisible();
  for (const name of ["开启 MCP", "连接内置 AI", "模型设置"])
    await expect(button(name)).toHaveCount(0);
  expect(problems).toEqual([]);
  await checkWebImport(browser, hosted ? site.href : undefined);
  await checkWebCredentials(browser, hosted ? site.href : undefined);
  await checkWebRotations(browser, hosted ? site.href : undefined);
  if (!hosted) await checkSitePlugins(browser);
  console.log(
    "网页版通过，已验证对局、打工、日程、素材、公开战绩导入与本机功能隔离。",
  );
} finally {
  await browser.close();
}

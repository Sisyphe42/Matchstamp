import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import { BrowserAccess } from "../mcp/browser-access";
import { createRuntimeServer, host, originFor } from "../mcp/server";
import { blank } from "../src/core";
import { storeKey } from "../src/storage";
import {
  availablePort,
  installClientPlugin,
  waitForWorkspace,
} from "./test-host";

const port = await availablePort();
const origin = originFor(port);
const profile = {
  ...blank("浏览器中的老档案"),
  game: { id: "cards", name: "牌局", style: "tactics" },
};
const html = await readFile("test-results/desktop/index.html", "utf8");
const source = {
  entries: JSON.parse(
    await readFile("test-results/desktop/catalog.json", "utf8"),
  ),
  directory: resolve("dist-plugins"),
};
const work = await mkdtemp(join(tmpdir(), "matchstamp-access-"));
const aliases =
  process.platform === "darwin"
    ? []
    : ["127.0.0.2", "127.0.0.3", "127.0.0.4", "127.0.0.5"];
const access = new BrowserAccess(
  port,
  work,
  await readFile("test-results/browser/index.html"),
  source,
  () => aliases,
);
const app = createRuntimeServer(
  Buffer.from(html.replace("<html ", '<html data-desktop="true" ')),
  source,
  undefined,
  fetch,
  access,
);
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
const errors: string[] = [];

async function cleanPage() {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
}

async function seed(page: Page) {
  await page.route(
    origin + "/",
    (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>old</title>" }),
    { times: 1 },
  );
  await page.goto(origin);
  await page.evaluate(
    ({ key, profile }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("keyval-store");
        req.onupgradeneeded = () => req.result.createObjectStore("keyval");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction("keyval", "readwrite");
          tx.objectStore("keyval").put(
            { profiles: [profile], current: profile.id, rev: 1 },
            key,
          );
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    { key: storeKey, profile },
  );
}

try {
  app.server.listen(port, host);
  await once(app.server, "listening");
  await access.restore();
  const desktop = await cleanPage();
  let copied = "";
  await desktop.exposeFunction("captureClipboard", (link: string) => {
    copied = link;
  });
  await desktop.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (
          window as Window & {
            captureClipboard?: (link: string) => Promise<void>;
          }
        ).captureClipboard,
      },
    }),
  );
  await desktop.goto(access.windowURL());
  await desktop.getByRole("button", { name: "浏览器访问" }).click();
  const panel = desktop.locator(".browserAccess");
  const button = (name: string) =>
    panel.getByRole("button", { name, exact: true });
  const link = panel.locator(".browserAddress").first();
  const input = panel.getByLabel("访问端口");
  async function copy() {
    copied = "";
    await link.click();
    await expect.poll(() => !!copied).toBe(true);
    expect(copied.includes("/?k=")).toBe(true);
    expect((await link.innerText()).includes(copied)).toBe(false);
    return copied;
  }
  await expect(button("关闭")).toHaveAttribute("aria-pressed", "true");
  await expect(input).toHaveValue(String(port));
  await button("本机").click();
  const initial = await copy();
  expect(new URL(initial).origin).toBe(origin);
  const legacy = await cleanPage();
  await seed(legacy);
  await legacy.goto(initial);
  await waitForWorkspace(legacy);
  await expect(legacy.locator(".shell .profile")).toContainText(profile.name);
  await expect(legacy.getByRole("button", { name: "浏览器访问" })).toHaveCount(
    0,
  );
  const client = await cleanPage();
  await client.addInitScript(() => {
    Object.defineProperties(crypto, {
      subtle: { value: undefined, configurable: true },
      randomUUID: { value: undefined, configurable: true },
    });
  });
  await client.goto(initial);
  expect(client.url()).toBe(origin + "/");
  await expect(client.getByRole("button", { name: "浏览器访问" })).toHaveCount(
    0,
  );
  await installClientPlugin(client, origin);
  await client.reload();
  await waitForWorkspace(client);
  await button("更换密钥").click();
  await expect(panel.getByRole("status")).toContainText("旧链接已失效");
  expect((await client.request.get(origin)).status()).toBe(403);
  expect((await client.request.get(initial)).status()).toBe(403);
  const rotated = await copy();
  expect(rotated === initial).toBe(false);
  await client.goto(rotated);
  await waitForWorkspace(client);
  await input.fill("65536");
  await expect(button("应用")).toBeDisabled();
  const next = await availablePort();
  await input.fill(String(next));
  await button("应用").click();
  await expect(link).toContainText(":" + next);
  const changed = await copy();
  expect(new URL(changed).origin).toBe(originFor(next));
  expect((await client.request.get(rotated)).status()).toBe(403);
  await desktop.evaluate(() => document.fonts.ready.then(() => true));
  const portTop = () => input.evaluate((el) => el.getBoundingClientRect().top);
  const before = await portTop();
  await button("局域网").click();
  await expect(button("局域网")).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator(".browserAddress")).toHaveCount(
    1 + aliases.length,
  );
  expect(Math.abs((await portTop()) - before)).toBeLessThanOrEqual(1);
  if (!aliases.length)
    await expect(panel.getByRole("status")).toContainText(
      "未发现可用的局域网地址",
    );
  for (const width of [667, 390, 1280]) {
    await desktop.setViewportSize({ width, height: 840 });
    expect(
      await panel
        .locator("code")
        .evaluateAll((items) =>
          items.every(
            (el) =>
              el.clientHeight <=
              Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
          ),
        ),
    ).toBe(true);
    expect(
      await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  expect((await client.request.get(changed)).status()).toBe(403);
  await client.goto(await copy());
  await expect(client.locator(".pluginSetup")).toBeVisible();
  await button("关闭").click();
  await expect(panel.locator(".browserAddress")).toHaveCount(0);
  await desktop.keyboard.press("Escape");
  await installClientPlugin(desktop, origin);
  await desktop
    .getByRole("button", { name: "资料与设置", exact: true })
    .first()
    .click();
  await desktop
    .getByRole("button", { name: "软件设置", exact: true })
    .first()
    .click();
  await expect(input).toHaveValue(String(next));
  await desktop.setViewportSize({ width: 390, height: 844 });
  await panel.scrollIntoViewIfNeeded();
  expect(
    await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
  console.log(
    "浏览器访问、同源档案迁移、受限环境插件安装、换钥、改端口和关闭通过。",
  );
} finally {
  app.stop();
  await browser.close();
  await rm(work, { recursive: true, force: true });
}

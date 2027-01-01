import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const url = pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const context = await browser.newContext({
  offline: true,
  viewport: { width: 1320, height: 860 },
  reducedMotion: "reduce",
});
const errors = [];
context.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
context.on("request", (r) => {
  if (/^https?:/.test(r.url())) errors.push("Unexpected request " + r.url());
});
context.setDefaultTimeout(7000);
const page = await context.newPage();
const button = (name, scope = page) =>
  scope.getByRole("button", { name, exact: true });
const dialog = page.getByRole("dialog");
const language = page.locator("#app-language");
const root = page.locator("html");

async function fits(width) {
  await page.setViewportSize({ width, height: 844 });
  await page.evaluate(() => document.fonts.ready);
  const problems = await page.evaluate(() => {
    const items = document.querySelectorAll(
      "html, dialog[open], .guideWelcome, .settingsNav, .appLanguage, .ml-import, .ml-import button",
    );
    const bad = Array.from(items)
      .filter((e) => e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.className || e.tagName);
    const actions = [
      ...document.querySelectorAll(
        '.toolbar .search, .toolbar [data-guide="manual"], .toolbar [data-guide="import"]',
      ),
    ];
    if (
      document.documentElement.lang === "en" &&
      actions.some(
        (e) =>
          Math.abs(
            e.getBoundingClientRect().top -
              actions[0].getBoundingClientRect().top,
          ) > 3,
      )
    )
      bad.push("split toolbar actions");
    const theme = document.querySelector(".toolbar .colorToggle");
    const profiles = document.querySelector(".compactSwitch");
    if (
      theme &&
      profiles?.clientWidth &&
      theme.getBoundingClientRect().right >
        profiles.getBoundingClientRect().left
    )
      bad.push("theme overlaps profile switcher");
    return bad;
  });
  expect(problems, "Layout at " + width).toEqual([]);
}

try {
  await page.goto(url);
  await expect(root).toHaveAttribute("lang", "zh-CN");
  await button("English").click();
  await expect(root).toHaveAttribute("lang", "en");
  await expect(button("Matchstamp basics")).toBeVisible();
  for (const width of [540, 390, 360, 320]) await fits(width);
  await button("简体中文").click();
  await fits(1320);
  await button("资料与设置").click();
  await button("软件设置").click();
  const appUrl = page.url();
  await expect(language).toHaveAccessibleName("软件语言");
  const initialField = await language.elementHandle();
  await language.selectOption("en");
  await expect(root).toHaveAttribute("lang", "en");
  expect(await initialField.evaluate((field) => field.isConnected)).toBe(true);
  await expect(page.locator(".toolbar h1")).toHaveText("Settings");
  await expect(page.locator('[data-guide="nav-home"]').first()).toHaveAccessibleName("Overview");
  await expect(language).toHaveAccessibleName("App language");
  await expect(page).toHaveURL(appUrl);
  await expect(button("App settings")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Matchstamp basics")).toBeVisible();
  await expect(button("Upload plugin package")).toBeVisible();
  await button("Page help").click();
  await language.focus();
  await expect(page.locator(".lensTip")).toContainText(
    "Plugins may have their own language settings",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator(".settingsNav button")).toHaveText([
    "Profile",
    "Game settings",
    "App settings",
  ]);
  for (const width of [1320, 1024, 390, 320]) await fits(width);
  await expect(button("Profiles")).toBeVisible();
  await fits(1320);
  await page.reload();
  await expect(language).toHaveValue("en");
  await page.locator('input[accept=".mspkg"]').setInputFiles({
    name: "bad.mspkg",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("test"),
  });
  await expect(page.getByRole("alert")).toContainText(
    "Empty or invalid plugin package",
  );
  await button("Game settings").click();
  await expect(page.locator("#splatoon3-language")).toHaveValue("zh-CN");
  await page.locator("#splatoon3-language").selectOption("en");
  await expect(page.locator('[data-guide="nav-rotations"]').first()).toHaveAccessibleName("Schedules");
  await expect(button("Splatoon 3 basics")).toBeVisible();
  await button("App settings").click();
  await language.selectOption("zh-CN");
  await expect(button("导入")).toHaveCount(0);
  await expect(button("Import")).toBeVisible();
  await language.selectOption("en");

  await button("Switch game").click();
  await button("Add game", dialog).click();
  await dialog.getByLabel("Game name", { exact: true }).fill("媒体");
  await button("Create and switch", dialog).click();
  await expect(page.locator(".ga-banner h2")).toHaveText("媒体");
  await expect(page.locator(".local")).toHaveText("Saved locally");
  await page.locator('[data-guide="manual"]').click();
  const title = "胜 · $& {0}";
  const notes = "保留原文 · Unedited";
  const input = dialog.locator('[name="title"]');
  await input.fill(title);
  await dialog.locator('[name="result"]').selectOption("win");
  await dialog.locator('[name="notes"]').fill(notes);

  const peer = await context.newPage();
  await peer.goto(url);
  await button("Settings", peer).click();
  await button("App settings", peer).click();
  const otherLanguage = peer.locator("#app-language");
  await expect(otherLanguage).toHaveValue("en");
  await otherLanguage.selectOption("zh-CN");
  await expect(root).toHaveAttribute("lang", "zh-CN");
  await expect(button("保存对局", dialog)).toBeVisible();
  await expect(input).toHaveValue(title);
  await otherLanguage.selectOption("en");
  await expect(root).toHaveAttribute("lang", "en");
  await expect(dialog.locator('[name="notes"]')).toHaveValue(notes);
  await expect(dialog.locator('[name="result"]')).toHaveValue("win");
  await peer.close();
  await button("Save match", dialog).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".profile")).toContainText("1 record");
  await expect(page.locator(".local")).toHaveText("Saved locally");

  for (const name of ["Matches", "Analysis", "Reviews", "Media"]) {
    await button(name, page.locator(".rail")).click();
    await expect(page.locator(".toolbar h1")).toHaveText(name);
    if (name === "Reviews")
      await expect(page.locator(".ga-notes")).toHaveText(notes);
    if (name === "Analysis")
      await expect(page.locator("main")).toContainText("1 win, 0 losses");
    if (name === "Media") {
      await expect(button("Add replay code")).toBeVisible();
      await fits(1320);
      await fits(390);
      await fits(1320);
      await button("Highlights").click();
      await expect(page.locator(".ml")).toContainText("No highlights yet");
    }
  }
  await button("Settings").click();
  await button("App settings").click();
  await button("Matchstamp basics").click();
  await expect(page.locator(".tourBody")).toContainText(
    "Open the game library",
  );
  await button("Pause tutorial").click();
  await expect(page.locator(".tourBody")).toHaveCount(0);
  await expect(language).toHaveValue("en");
  await language.selectOption("zh-CN");
  await button("对局").click();
  await expect(page.locator("main")).toContainText(title);

  const blocked = await context.newPage();
  await blocked.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "matchstamp:language")
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await blocked.goto(url);
  await button("资料与设置", blocked).click();
  await button("软件设置", blocked).click();
  await blocked.locator("#app-language").selectOption("en");
  await expect(
    blocked.getByText("Your language choice applies only to this window"),
  ).toBeVisible();
  await expect(root).toHaveAttribute("lang", "zh-CN");
  await blocked.reload();
  await expect(blocked.locator("#app-language")).toHaveValue("zh-CN");
  const startup = await context.newPage();
  await startup.addInitScript(() => {
    for (const property of ["indexedDB", "localStorage", "sessionStorage"]) {
      Object.defineProperty(window, property, {
        get() {
          throw new DOMException("Storage blocked", "SecurityError");
        },
      });
    }
  });
  await startup.goto(url);
  await expect(startup.getByRole("heading")).toHaveText("无法打开本地档案");
  await startup.locator("#app-language").selectOption("en");
  await expect(startup.locator("html")).toHaveAttribute("lang", "en");
  await expect(startup.getByRole("alert")).toContainText("Saving is paused");
  await expect(button("Reload", startup)).toBeVisible();
  await expect(startup.getByRole("status")).toHaveText(
    "Your language choice applies only to this window",
  );
  expect(errors).toEqual([]);
  console.log(
    "App language, plugin isolation, editable records and offline layout passed",
  );
} finally {
  await browser.close();
}

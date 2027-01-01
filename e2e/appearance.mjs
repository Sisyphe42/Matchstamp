import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const url = pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const errors = [];
const options = {
  offline: true,
  viewport: { width: 1440, height: 960 },
  colorScheme: "light",
  reducedMotion: "reduce",
};

async function open(context) {
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);
  await expect(page.locator(".homeGrid")).toBeVisible();
  return page;
}

async function mode(page, name) {
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-color", name);
  await expect(root).toHaveCSS("color-scheme", name);
  const theme = await root.evaluate((el) =>
    getComputedStyle(el).getPropertyValue("--canvas").trim(),
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    theme,
  );
}

async function fits(elements) {
  const overflow = await elements.evaluateAll((items) =>
    items
      .filter((n) => n.scrollWidth > n.clientWidth + 1)
      .map((n) => n.className || n.nodeName),
  );
  expect(overflow).toEqual([]);
}

try {
  const context = await browser.newContext(options);
  const page = await open(context);
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  const key = (value) => page.keyboard.press(value);
  const toggle = page.locator(".colorToggle");
  const shell = page.locator(".shell");
  const openSettings = async () => {
    await button("资料与设置", page.locator(".rail")).click();
    await button("软件设置").click();
  };
  const group = page.getByRole("group", { name: "颜色模式" });

  await mode(page, "light");
  await expect(toggle).toHaveAccessibleName("切换到深色模式");
  await page.emulateMedia({ colorScheme: "dark" });
  await mode(page, "dark");
  await expect(toggle).toHaveAccessibleName("切换到浅色模式");
  await toggle.focus();
  await key("Enter");
  await mode(page, "light");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAccessibleName("切换到深色模式");
  await page.reload();
  await expect(page.locator(".homeGrid")).toBeVisible();
  await mode(page, "light");

  const twin = await open(context);
  await mode(twin, "light");
  await openSettings();
  await expect(button("浅色", group)).toHaveAttribute("aria-pressed", "true");
  await button("深色", group).click();
  await mode(twin, "dark");
  await twin.reload();
  await expect(twin.locator(".homeGrid")).toBeVisible();
  await mode(twin, "dark");
  await button("跟随系统", group).click();
  await mode(page, "dark");
  await mode(twin, "light");
  await expect(button("跟随系统", group)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button("浅色", group).click();
  await page.emulateMedia({ colorScheme: "light" });
  await page.emulateMedia({ colorScheme: "dark" });
  await mode(page, "light");
  await twin.close();

  const art = page.locator(".settingThemeSlot input");
  await art.uncheck();
  await expect(shell).toHaveClass(/simple/);
  await mode(page, "light");
  await toggle.click();
  await mode(page, "dark");
  await expect(shell).toHaveClass(/simple/);
  await toggle.click();
  await button("恢复默认界面设置").click();
  await expect(button("跟随系统", group)).toHaveAttribute("aria-pressed", "true");
  await mode(page, "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await mode(page, "light");
  await expect(art).toBeChecked();

  await page.setViewportSize({ width: 320, height: 840 });
  await expect(toggle.locator("svg")).toBeVisible();
  await fits(page.locator("html, .colorModes, .toolbar"));
  await page.emulateMedia({ forcedColors: "active" });
  await button("浅色", group).focus();
  await key("Space");
  await expect(button("浅色", group)).toHaveAttribute("aria-pressed", "true");
  await expect(button("浅色", group)).toHaveCSS("outline-style", "solid");
  await page.emulateMedia({ forcedColors: "none" });
  await button("总览", page.locator(".rail")).click();

  const game = page.locator(".recentPanel .deepLink").nth(4);
  for (const appearance of ["light", "dark"]) {
    if (appearance === "dark") await toggle.click();
    await mode(page, appearance);
    await game.focus();
    await key("Enter");
    const sheet = page.locator("dialog.sheet[open]");
    await expect(sheet).toBeVisible();
    const row = sheet.locator(".roster tr.mine").first();
    await expect(row).toContainText("947p");
    const onSurface = appearance === "dark" ? /invert\(1\)/ : "none";
    await expect(sheet.locator(".quickStats .specialHiIcon")).toHaveCSS(
      "filter",
      onSurface,
    );
    await expect(
      sheet.locator(".roster tr:not(.mine) .specialHiIcon").first(),
    ).toHaveCSS("filter", onSurface);
    await expect(row.locator(".specialHiIcon")).toHaveCSS("filter", "none");
    const roster = sheet.getByRole("table", { name: /我方.*成员战绩/ });
    await expect(roster.getByRole("columnheader")).toHaveCount(7);
    for (const width of [320, 360, 390, 600, 620, 768, 1216]) {
      await page.setViewportSize({ width, height: 821 });
      await fits(
        page.locator(
          "html, dialog[open], .sheetBody, .rosterTableScroll, .richReplayBtn, .quickStats",
        ),
      );
      await expect(row.locator(".rosterNum")).toHaveCount(5);
    }
    await page.setViewportSize({ width: 320, height: 840 });
    const player = row.getByRole("button");
    await player.focus();
    await key("Enter");
    const card = page.getByRole("dialog", { name: /名牌与配装/ });
    await expect(card).toBeVisible();
    await key("Escape");
    await expect(card).toHaveCount(0);
    await expect(player).toBeFocused();
    await key("Escape");
    await expect(game).toBeFocused();
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await button("资料与设置", page.locator(".rail")).click();
  await button("软件设置").click();
  await art.uncheck();
  await expect(shell).toHaveClass(/simple/);
  await button("总览", page.locator(".rail")).click();
  await page.setViewportSize({ width: 360, height: 840 });
  await game.click();
  const simpleSheet = page.locator("dialog.sheet[open]");
  await expect(simpleSheet).toBeVisible();
  await fits(
    page.locator(
      "html, dialog[open], .sheetBody, .rosterTableScroll, .richReplayBtn, .quickStats",
    ),
  );
  const simpleMineColors = await simpleSheet
    .locator(".roster tr.mine")
    .first()
    .evaluate((el) => {
      const probe = document.createElement("span");
      probe.style.backgroundColor = getComputedStyle(el)
        .getPropertyValue("--tint")
        .trim();
      probe.style.display = "none";
      document.body.appendChild(probe);
      const tint = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return { actual: getComputedStyle(el).backgroundColor, tint };
    });
  expect(simpleMineColors.actual).toBe(simpleMineColors.tint);
  await key("Escape");
  await button("资料与设置", page.locator(".rail")).click();
  await button("软件设置").click();
  await art.check();
  await expect(shell).toHaveClass(/ink-mode/);
  await context.close();

  const blocked = await browser.newContext(options);
  await blocked.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage blocked", "SecurityError");
      },
    });
  });
  const temporary = await open(blocked);
  await mode(temporary, "light");
  await temporary.locator(".colorToggle").click();
  await mode(temporary, "dark");
  await expect(temporary.getByText("颜色模式仅在当前窗口生效")).toBeVisible();
  await blocked.close();
  expect(errors).toEqual([]);
  console.log(
    "Color preferences, responsive details and keyboard navigation passed.",
  );
} finally {
  await browser.close();
}

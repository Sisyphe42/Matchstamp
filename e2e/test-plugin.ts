import { chromium, expect, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { examplePath, loadPlugins, readBundle } from "../scripts/plugin-catalog";
import { testExample } from "../examples/game-plugin/tests/preview";
import {
  compileSteps,
  fields,
  type Defaults,
  type GamePlugin,
  type Scope,
} from "../sdk/sandbox";

const [id, ...rest] = process.argv.slice(2);
if (rest.length) throw new Error("用法 npm run plugin:test -- <id>");
const all = id === "--all";
const installed = id ? loadPlugins() : [];
const plugins = all
  ? installed
  : id
    ? installed.filter((item) => item.id === id)
    : [];
if (!plugins.length && id && !all) throw new Error("找不到插件 " + id);
const useExample = !plugins.length;
if (useExample) plugins.push(readBundle(examplePath));
const outDir = resolve("test-results/plugin-preview");
await build({
  mode: "plugin-preview",
  logLevel: "warn",
  define: { "import.meta.env.GAME_PLUGINS": JSON.stringify(plugins) },
  build: { outDir, emptyOutDir: false },
});
const url = pathToFileURL(resolve(outDir, "index.html")).href;

async function verify(page: Page, plugin: GamePlugin) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()))
      errors.push("意外网络请求 " + new URL(r.url()).pathname);
  });
  page.setDefaultTimeout(6500);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const tab = (scope: Scope | "plugin") =>
    page.locator('[data-guide="' + scope + '-settings"]').click();
  const rail = page.locator(".rail nav");
  const pluginNav = rail.locator("[data-plugin-help]");
  const picker = page.getByLabel("启用插件", { exact: true });
  const setting = (field: string) =>
    page.locator('[data-guide="plugin-' + field + '"]');
  const moduleCourse = page.locator('[data-course]:not([data-course="app"]):not([data-course^="plugin:"])');
  const entry = page.locator('button[data-course^="plugin:"]');
  const fits = async () => {
    expect(
      await page
        .locator("html,.pluginSettings,.settingsHero,.tourSurface")
        .evaluateAll((nodes) =>
          nodes
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => el.className || el.tagName),
        ),
    ).toEqual([]);
  };
  async function createGame(name: string) {
    await click("切换游戏");
    await click("添加游戏");
    await page.getByLabel("游戏名称").fill(name);
    await click("创建并切换");
    await expect(page.locator(".gameButton")).toContainText(name);
    await click("资料与设置");
    await tab("plugin");
    await expect(pluginNav).toHaveCount(0);
    await expect(picker).toHaveValue("");
    await expect(entry).toHaveCount(0);
    await expect(moduleCourse).toHaveCount(0);
  }
  async function prefilled(values: Defaults) {
    for (const field of fields)
      await expect(
        page.locator('.ga-form input[name="' + field + '"]'),
      ).toHaveValue(values[field] ?? "");
  }
  await page.goto(url);
  await click("资料与设置");
  await tab("game");
  await expect(picker).toHaveCount(0);
  await expect(button("插件设置")).toHaveCount(0);
  if (await moduleCourse.count()) await expect(moduleCourse.first()).toBeVisible();
  await createGame("插件测试一");
  await picker.selectOption(plugin.id);
  await expect(pluginNav).toHaveCount(plugin.tabs?.length ?? 0);
  if (plugin.tabs?.length && (await button("收起侧栏").isVisible())) {
    await click("收起侧栏");
    await rail.locator('[data-guide="nav-settings"]').focus();
    await page.keyboard.press("Shift+Tab");
    await expect(pluginNav.last()).toBeFocused();
    const label = pluginNav.last().locator("span");
    await expect(label).toBeVisible();
    await expect(label).toBeInViewport();
    await click("展开侧栏");
  }
  for (const item of plugin.tabs ?? []) {
    const nav = rail.getByRole("button", { name: item.label, exact: true });
    await click("随页讲解");
    await nav.hover();
    await expect(page.locator(".lensTip")).toContainText(item.hint);
    await page.keyboard.press("Escape");
    await nav.click();
    await expect(nav).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".toolbar h1")).toHaveText(item.label);
    await expect(page.locator(".pluginPage")).toHaveAttribute(
      "data-status",
      "ready",
    );
    await expect(page.locator(".pluginPage iframe")).toHaveAttribute(
      "sandbox",
      "allow-scripts",
    );
    const body = page.frameLocator(".pluginPage iframe").locator("body");
    await expect(body).toBeVisible();
    expect(
      await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      item.label + " 有横向溢出",
    ).toBe(true);
    await fits();
  }
  await click("资料与设置");
  const values: Defaults = {};
  const shared: Defaults = {};
  for (const scope of ["profile", "game"] as const) {
    await tab(scope);
    await expect(page.locator(".pluginSettings")).toHaveCount(0);
    await expect(entry).toHaveCount(0);
  }
  await tab("plugin");
  for (const item of plugin.settings ?? []) {
    const select = setting(item.field);
    await expect(
      page
        .locator('[data-plugin-scope="' + item.scope + '"]')
        .locator('[data-guide="plugin-' + item.field + '"]'),
    ).toHaveCount(1);
    await expect(select).toHaveAccessibleName(item.label);
    await click("随页讲解");
    await select.hover();
    await expect(page.locator(".lensTip")).toContainText(item.hint);
    await page.keyboard.press("Escape");
    await select.selectOption(item.options[0]);
    values[item.field] = item.options[0];
    if (item.scope === "game") shared[item.field] = item.options[0];
  }
  for (const pref of plugin.preferences ?? []) {
    const input = page.locator(
      '[data-plugin-scope="' + pref.scope + '"] #plugin-pref-' + pref.key,
    );
    await expect(input).toHaveAccessibleName(pref.label);
    if (pref.type === "toggle")
      await expect(input).toBeChecked({ checked: pref.default });
    else await expect(input).toHaveValue(pref.default);
  }
  if (plugin.permissions?.includes("records:read"))
    await expect(page.locator("#plugin-read")).not.toBeChecked();
  await fits();
  await click("软件设置");
  await expect(page.locator(".pluginSettings")).toHaveCount(0);
  await expect(entry).toHaveCount(0);
  await expect(page.locator('[data-course="app"]')).toBeVisible();
  await page.locator('[data-guide="manual"]').click();
  await prefilled(values);
  await page.keyboard.press("Escape");
  const steps = compileSteps(plugin);
  const layer = page.locator(".tourLayer");
  if (plugin.guide) {
    await page.locator('[data-course="app"]').click();
    await expect(layer).toHaveAttribute("data-lost", "false");
    const profile = page.locator(".profile");
    const initial = (await profile.textContent())!;
    await click("查看全部步骤");
    const contents = page.locator(".tourContents button");
    await contents.filter({ hasText: "给这局起个名字" }).click();
    await expect(layer).toHaveAttribute("data-step", "title");
    await expect(layer).toHaveAttribute("data-lost", "false");
    const title = page.locator('[data-guide="match-title"]');
    await title.fill("练习记录");
    await expect(layer.locator(".tourNext")).toBeEnabled();
    await title.press("Enter");
    await expect(layer).toHaveAttribute("data-step", "search");
    await expect(profile).not.toHaveText(initial);
    await click("查看全部步骤");
    await contents.last().click();
    await page.locator(".tourActions button").last().click();
    await expect(layer).toHaveAttribute("data-step", steps[0].id);
    await expect(profile).toHaveText(initial);
    await click("暂停引导");
  }
  await tab("plugin");
  await expect(entry).toHaveCount(plugin.guide ? 1 : 0);
  if (plugin.guide) {
    await entry.click();
    await expect(layer).toHaveAttribute("data-step", steps[0].id);
    const practice: Defaults = {};
    for (const [index, step] of steps.entries()) {
      await expect(layer).toHaveAttribute("data-step", step.id);
      await expect(layer).toHaveAttribute("data-lost", "false");
      await expect(page.locator(".tourCoach")).toBeInViewport({ ratio: 0.99 });
      expect(
        await layer.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return (
            box.left === 0 &&
            box.top === 0 &&
            box.right >= document.documentElement.clientWidth &&
            box.bottom >= innerHeight &&
            Array.from(document.querySelectorAll("dialog[open]")).every(
              (d) =>
                getComputedStyle(d, "::backdrop").backgroundColor ===
                "rgba(0, 0, 0, 0)",
            )
          );
        }),
        step.id + " 应使用单层全屏遮罩",
      ).toBe(true);
      await fits();
      const target = page.locator(step.target);
      await expect(target).toBeVisible();
      await expect(target).toBeInViewport();
      if (step.action === "select") {
        const item = plugin.settings!.find((s) =>
          step.target.includes("plugin-" + s.field),
        )!;
        const option = item.options.at(-1)!;
        if ((await target.inputValue()) === option) {
          await target.press("Home");
          await expect(layer).toHaveAttribute("data-step", step.id);
        }
        await target.press("End");
        await expect(target).toHaveValue(option);
        practice[item.field] = option;
      } else if (step.action === "write") {
        await prefilled(practice);
        await target.fill("临时练习");
        await expect(layer.locator(".tourNext")).toBeEnabled();
        await target.press("Enter");
      } else if (step.action === "finish") {
        await expect(page.locator(".tourActions button")).toHaveText([
          "手记一局",
        ]);
        await page.locator(".tourNext").click();
      } else {
        await target.click();
      }
      if (index === 0) {
        await expect(layer).toHaveAttribute("data-step", steps[1].id);
        await click("暂停引导");
        await expect(entry).toBeFocused();
        await entry.click();
        for (const field of fields) delete practice[field];
      }
    }
    await expect(layer).toHaveCount(0);
    await expect(entry).toBeFocused();
    await expect(entry).toContainText("已完成");
    await expect(page.locator(".profile")).toContainText("0 条记录");
    await page.locator('[data-guide="manual"]').click();
    await prefilled(values);
    await page.keyboard.press("Escape");
  }
  await tab("profile");
  await click("管理档案");
  page.once("dialog", (dialog) => dialog.accept("二号档案"));
  await click("创建档案");
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  await page.reload();
  await page.locator('[data-guide="manual"]').click();
  await prefilled(shared);
  await page.keyboard.press("Escape");
  await click("资料与设置");
  await tab("plugin");
  if (plugin.guide) await expect(entry).toContainText("已完成");
  await picker.selectOption("");
  await page.locator('[data-guide="manual"]').click();
  await prefilled({});
  await page.keyboard.press("Escape");
  await picker.selectOption(plugin.id);
  await page.locator('[data-guide="manual"]').click();
  await prefilled(shared);
  await page.keyboard.press("Escape");
  await createGame("插件测试二");
  await picker.selectOption(plugin.id);
  if (plugin.guide) await expect(entry).not.toContainText("已完成");
  await page.locator('[data-guide="manual"]').click();
  await prefilled({});
  await page.keyboard.press("Escape");
  await picker.selectOption("");
  await expect(entry).toHaveCount(0);
  await expect(
    page.locator(".pluginSettings [data-guide^=plugin-]"),
  ).toHaveCount(0);
  await expect(pluginNav).toHaveCount(0);
  expect(errors).toEqual([]);
}

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  for (const plugin of plugins) {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({
        offline: true,
        viewport: { width, height: 820 },
        reducedMotion: "reduce",
      });
      await verify(page, plugin);
      await page.close();
      if (useExample) {
        const demo = await browser.newPage({
          offline: true,
          viewport: { width, height: 820 },
          reducedMotion: "reduce",
        });
        await testExample(demo, url);
        await demo.close();
      }
      console.log(plugin.id + " · " + width + "px 通过");
    }
  }
} finally {
  await browser.close();
}

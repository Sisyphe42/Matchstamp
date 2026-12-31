import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import packageInfo from "../package.json" with { type: "json" };

const preview = process.env.MATCHSTAMP_PREVIEW ?? process.env.MATCHREEL_PREVIEW;
const url =
  preview || pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const context = await browser.newContext({
  offline: !preview,
  viewport: { width: 1320, height: 820 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const errors = [];
let probes = 0;
page.setDefaultTimeout(6000);
page.on("pageerror", (error) => errors.push(error.message));
await context.route(/^https?:/, (route) => {
  const request = new URL(route.request().url());
  if (preview && request.origin === new URL(preview).origin) {
    if (request.pathname === "/__matchstamp/stat-config") {
      probes++;
      return route.fulfill({ json: { configured: false } });
    }
    if (
      !request.pathname.startsWith("/__matchstamp/") ||
      request.pathname.startsWith("/__matchstamp/splat-assets/")
    )
      return route.continue();
  }
  errors.push("Unexpected request to " + request.pathname);
  return route.abort();
});
const button = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
const region = page.locator(".settingsPage,.appSettings");
const assertNoGameLeak = async () => {
  const leaked = await region.evaluate((root, pattern) => {
    const re = new RegExp(pattern);
    const clone = root.cloneNode(true);
    clone.querySelector("#runtime-plugins")?.remove();
    const text = clone.textContent ?? "";
    return re.exec(text)?.[0] ?? null;
  }, gameText.source);
  expect(leaked).toBeNull();
};
const repoLink = page.getByRole("link", {
  name: "sisyphe42/Matchstamp",
  exact: true,
});
const launch = page.getByLabel("启动页", { exact: true });
const name = page.getByLabel("游戏名称", { exact: true });
const builtin = "斯普拉遁 3";
const custom = "星际远征";
const renamed = "星际远征 · 联合行动";
const profile = "二号队员";
const sync = page.getByRole("heading", { name: "stat.ink 战绩检查" });
const gameText =
  /斯普拉遁|stat[.]ink|Splashcat|打工|对战地图|常用武器|回放码|批次与修订|重置演示|补录断点|Nintendo|游戏字体版权/;
const cursorKeys = () =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("matchreel-backfill:"))
      .sort(),
  );

async function show(tab) {
  await button(tab).focus();
  await page.keyboard.press("Enter");
  await expect(button(tab)).toHaveAttribute("aria-pressed", "true");
  await expect(button(tab)).toBeFocused();
  await expect(page.locator(".settingsNav [aria-pressed=true]")).toHaveCount(1);
}
async function open() {
  await click("资料与设置");
  await expect(button("档案资料")).toHaveAttribute("aria-pressed", "true");
  await expect(button("备份当前档案")).toBeVisible();
  await expect(sync).toHaveCount(0);
}
async function fits() {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page
      .locator(
        "html,.settingsNav,.settingsNav button,.settingsHero,.settingsCard,.settingRow,.settingInfo,.guideEntry",
      )
      .evaluateAll((nodes) =>
        nodes
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.className || el.tagName),
      ),
  ).toEqual([]);
}
async function switchGame(title) {
  await click("切换游戏");
  await click("切换到" + title);
  await expect(page.locator(".gameButton")).toContainText(title);
}

try {
  await page.goto(url);
  await expect(page.locator(".profile")).toContainText("112 条记录");
  await page.evaluate(() => {
    const value = JSON.stringify({
      username: "player",
      nextPage: 2,
      pagesDone: 1,
      totalRead: 5,
      reachedEnd: false,
      updatedAt: Date.now(),
    });
    for (const id of [
      "demo-splatoon3",
      "coop:demo-splatoon3",
      "other-game",
      "coop:other-game",
    ])
      localStorage.setItem("matchreel-backfill:" + id, value);
  });
  await open();
  await expect(button("重置演示数据")).toBeVisible();
  await show("游戏设置");
  await expect(button(builtin + " 入门")).toBeVisible();
  await expect(button("Matchstamp 入门")).toHaveCount(0);
  await expect(sync).toBeVisible();
  await expect(region).toContainText("共 2 个断点");
  const other = await context.newPage();
  await other.goto(url);
  const key = "matchreel-backfill:coop:demo-splatoon3";
  const cursor = await other.evaluate((key) => {
    const cursor = localStorage.getItem(key);
    localStorage.removeItem(key);
    return cursor;
  }, key);
  await expect(region).toContainText("共 1 个断点");
  await other.evaluate(
    ([key, cursor]) => localStorage.setItem(key, cursor),
    [key, cursor],
  );
  await expect(region).toContainText("共 2 个断点");
  await other.close();
  await page.locator(".credits summary").click();
  await expect(region).toContainText("Nintendo");
  const bundled = await page.locator("#third-party-licenses").count();
  if (bundled) {
    const notices = region.locator(".settingsCodeBox");
    await expect(notices).toContainText("Original Matchstamp plugin code");
    await expect(notices).toContainText("DFPZongYiW7-GB");
  }
  const auto = page.getByLabel("自动检查新局", { exact: true });
  if (preview) {
    await auto.uncheck();
    await expect(page.getByLabel("检查间隔")).toBeDisabled();
  } else {
    await expect(auto).toHaveCount(0);
    await expect(region).toContainText("离线单文件模式");
  }
  await show("软件设置");
  await expect(region.getByRole("button", { name: "检查更新", exact: true })).toHaveCount(0);
  const englishLogo = page.getByRole("heading", { name: "Matchstamp", exact: true });
  await expect(englishLogo).toBeVisible();
  await expect(englishLogo).toHaveCSS("background-image", /(?:data:image\/svg\+xml|lockup-en)/);
  const box = await englishLogo.boundingBox();
  expect(box.width / box.height).toBeCloseTo(715 / 148, 2);
  await expect(region.locator(".settingsVersionBadge")).toHaveText(
    "v" + packageInfo.version,
  );
  await expect(repoLink).toBeVisible();
  await expect(repoLink.locator("svg.lucide-github")).toBeVisible();
  const repo = new URL(await repoLink.getAttribute("href"));
  expect(repo.protocol).toBe("https:");
  expect(repo.host).toBe("github.com");
  expect(repo.pathname).toBe("/Sisyphe42/Matchstamp");
  await expect(repoLink).toHaveAttribute("target", "_blank");
  await expect(repoLink).toHaveAttribute("rel", "noopener noreferrer");
  await expect(button("Matchstamp 入门")).toBeVisible();
  const mcp = page.getByRole("region", { name: "外部 AI" });
  await expect(mcp).toBeVisible();
  if (preview) {
    await expect(button("开启 MCP")).toBeEnabled();
    await expect(button("连接内置 AI")).toBeEnabled();
    await expect(button("模型设置")).toBeEnabled();
    await expect(button("复制客户端配置")).toHaveCount(0);
  } else {
    await expect(mcp).toContainText("需要 Matchstamp 本机版");
    await expect(mcp.getByRole("link")).toHaveAttribute("href", /\/#mcp$/);
    await expect(button("开启 MCP")).toHaveCount(0);
    await expect(button("连接内置 AI")).toHaveCount(0);
    await expect(button("模型设置")).toHaveCount(0);
    await expect(button("AI 复盘")).toHaveCount(0);
    await expect(
      page.locator('meta[http-equiv="Content-Security-Policy"]'),
    ).toHaveAttribute("content", /connect-src 'none'/);
  }
  if (bundled) {
    const notices = region.locator(".settingsCodeBox");
    await expect(notices).toContainText("Matchstamp contributors");
    await expect(notices).toContainText("lucide-react");
  }
  await assertNoGameLeak();
  await click("浅色");
  await click("切换游戏");
  await click("添加游戏");
  await name.fill(custom);
  await click("创建并切换");
  await open();
  await assertNoGameLeak();
  await launch.selectOption("notes");
  await show("游戏设置");
  await assertNoGameLeak();
  await expect(region.locator(".settingsHero h2")).toHaveText(custom);
  await expect(button("编辑游戏")).toBeVisible();
  await expect(button("清空补录断点")).toHaveCount(0);
  await show("软件设置");
  await expect(button("浅色")).toHaveAttribute("aria-pressed", "true");
  await page.locator(".credits summary").click();
  await assertNoGameLeak();
  await expect(region.locator(".settingsMetricCell strong")).toHaveText([
    "2",
    "3",
    "112",
    "2",
  ]);
  await show("档案资料");
  await click("管理档案");
  page.once("dialog", (d) => d.accept(profile));
  await click("创建档案");
  await expect(page.locator(".profile")).toContainText(profile);
  await open();
  await expect(launch).toHaveValue("home");
  await show("游戏设置");
  await click("编辑游戏");
  await expect(name).toHaveValue(custom);
  await name.fill("放弃修改");
  await click("取消");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(region.locator(".settingsHero h2")).toHaveText(custom);
  await click("编辑游戏");
  await name.fill(renamed);
  await page.locator('.gameStyles [data-skin="racing"]').click();
  await page
    .getByLabel("选择封面", { exact: true })
    .setInputFiles("plugins/splatoon3/assets/art/world-pc-description_img.png");
  await expect(page.locator(".coverPreview img")).toBeVisible();
  await click("保存修改");
  await expect(region.locator(".settingsHero h2")).toHaveText(renamed);
  await expect(region.locator(".settingsCover img.gameCover")).toBeVisible();
  await expect(region).toContainText("竞速主题");
  await click("切换到档案 我的档案");
  await expect(page.locator(".toolbar h1")).toHaveText("复盘");
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  await page.reload();
  await expect(page.locator(".toolbar h1")).toHaveText("复盘");
  await open();
  await expect(launch).toHaveValue("notes");
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 760 });
    for (const tab of ["档案资料", "游戏设置", "软件设置"]) {
      await show(tab);
      await expect(repoLink).toHaveCount(tab === "软件设置" ? 1 : 0);
      if (tab === "软件设置") {
        const label = region.getByText("开源仓库", { exact: true });
        const left = await label.boundingBox();
        const right = await repoLink.boundingBox();
        const version = await region.locator(".settingsVersionBadge").boundingBox();
        expect(right.y).toBeGreaterThan(version.y + version.height);
        expect(left.x + left.width).toBeLessThan(right.x);
        expect(left.y + left.height / 2).toBeCloseTo(right.y + right.height / 2, 0);
      }
      await assertNoGameLeak();
      if (tab === "游戏设置") {
        await expect(region.locator(".settingsHero h2")).toHaveText(renamed);
        await expect(
          region.locator(".settingsCover img.gameCover"),
        ).toBeVisible();
        await expect(button("切换到档案 " + profile)).toBeVisible();
      }
      await fits();
    }
  }
  expect(probes).toBe(0);
  await switchGame(builtin);
  await open();
  await show("游戏设置");
  await expect(sync).toBeVisible();
  await expect(region).not.toContainText(renamed);
  await expect(button("编辑游戏")).toHaveCount(0);
  const keys = await cursorKeys();
  expect(keys).toHaveLength(4);
  for (const confirm of [false, true]) {
    let question;
    page.once("dialog", (d) => {
      question = d.message();
      return confirm ? d.accept() : d.dismiss();
    });
    await click("清空补录断点");
    expect(question).toContain("《斯普拉遁 3》全部档案的 2 个");
    expect(await cursorKeys()).toEqual(
      confirm ? keys.filter((k) => k.endsWith("other-game")) : keys,
    );
  }
  await expect(button("清空补录断点")).toHaveCount(0);
  await expect(region).toContainText("100 局对战 · 12 次打工");
  if (preview) {
    await click("切换到档案 我的档案");
    await open();
    await show("游戏设置");
    await expect(auto).not.toBeChecked();
    expect(probes).toBe(0);
    await click("立即检查");
    await expect(region).toContainText("未配置密钥");
    expect(probes).toBe(1);
    await switchGame(renamed);
    await open();
    await show("软件设置");
    await assertNoGameLeak();
    expect(probes).toBe(1);
  }
  expect(errors).toEqual([]);
  console.log(
    "PASS: separate settings, saved preferences, game editing, sync and scoped cleanup",
  );
} finally {
  await browser.close();
}

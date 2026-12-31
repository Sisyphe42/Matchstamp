import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { webNavigation } from "./webNavigation.mjs";

const username = "tester";
const user = { id: 9, screen_name: username };
const team = Array.from({ length: 4 }, (_, i) => ({
  name: "队员" + i,
  disconnected: false,
}));
export const battle = {
  user,
  id: "11111111-1111-4111-8111-111111111111",
  rule: { key: "area" },
  lobby: { key: "xmatch" },
  stage: { key: "amabi" },
  start_at: { time: 1735000000 },
  result: "win",
  our_team_members: team.map((p, i) => ({ ...p, me: i === 0 })),
  their_team_members: team,
};
const shift = {
  user,
  id: "shift-1",
  stage: { key: "shakeup", name: { zh_CN: "麦年海洋发电所" } },
  start_at: { time: 1736000000 },
  big_run: false,
  clear_waves: 3,
  golden_eggs: 118,
  players: [{ name: "我", me: true, golden_eggs: 34 }],
};
const splash = {
  id: "splash-1",
  vsMode: "BANKARA",
  anarchyMode: "OPEN",
  vsRule: "LOFT",
  vsStage: { name: { stringZhCn: "海女美术大学" } },
  playedTime: "2026-01-02T12:00:00Z",
  duration: 315,
  judgement: "WIN",
  teams: [true, false].map((isMyTeam) => ({
    isMyTeam,
    players: team.map(({ name }, i) => ({
      name,
      isSelf: isMyTeam && i === 0,
      disconnect: false,
      kills: 6,
      assists: 2,
    })),
  })),
};

export async function webPage(browser, hosted, routeRead, errors) {
  const site = hosted || ["https:", "", "matchstamp.test", ""].join("/");
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) =>
    d.accept(d.type() === "prompt" ? "第二个档案" : undefined),
  );
  await page.route(/^https?:/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.resourceType() === "document" && req.url() === site) {
      if (hosted) return route.continue();
      const config = JSON.parse(readFileSync("vercel.json", "utf8"));
      const csp = config.headers[0].headers.find(
        (h) => h.key === "Content-Security-Policy",
      );
      return route.fulfill({
        path: "dist-web/index.html",
        contentType: "text/html",
        headers: { [csp.key]: csp.value },
      });
    }
    return routeRead(route, req, url);
  });
  await page.goto(site, webNavigation(hosted));
  await page
    .getByRole("button", { name: "退出演示", exact: true })
    .first()
    .click();
  return page;
}

export async function checkWebImport(browser, hosted) {
  const calls = [],
    errors = [];
  const page = await webPage(
    browser,
    hosted,
    async (route, req, url) => {
      const headers = await req.allHeaders();
      for (const name of [
        "authorization",
        "cookie",
        "referer",
        "x-matchstamp-local-key",
      ])
        if (headers[name]) errors.push(name);
      const path = url.pathname + url.search;
      const key = [req.method(), url.host, path].join(" ");
      calls.push(key);
      const json = (data) =>
        route.fulfill({
          json: data,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      if (key === "GET stat.ink /@tester/spl3/index.json?page=1")
        return json([battle]);
      if (key === "GET stat.ink /api/v3/battle/" + battle.id)
        return json(battle);
      if (key === "GET stat.ink /@tester/salmon3.json?page=1")
        return json([shift]);
      if (key === "POST splashcat.ink /graphql") {
        const { query, variables } = req.postDataJSON();
        expect(query).toMatch(/^query MatchstampHistory/);
        expect(variables).toEqual({ username, before: null, gear: true });
        return json({
          data: {
            userByUsername: {
              id: "user",
              username,
              battles: {
                totalCount: 1,
                edges: [{ node: splash }],
                pageInfo: { hasPreviousPage: false },
              },
            },
          },
        });
      }
      errors.push(key);
      return route.abort();
    },
    errors,
  );
  const modal = page.locator("dialog.dt-modal[open]");
  const button = (name, root = modal) =>
    root.getByRole("button", { name, exact: true }).first();
  async function open(source) {
    await button("导入", page).click();
    await expect(
      modal.getByRole("group", { name: "导入来源" }).getByRole("button"),
    ).toHaveCount(4);
    await button(source).click();
    await expect(modal.locator("input[type=password]")).toHaveCount(0);
  }
  await page.setViewportSize({ width: 320, height: 720 });
  await open("stat.ink 同步");
  expect(
    await modal.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 820 });
  const account = modal.getByLabel("stat.ink 用户名");
  await account.fill("bad/name");
  await button("同步预览").click();
  await expect(modal.getByRole("alert")).toContainText("用户名");
  expect(calls).toHaveLength(0);
  await account.fill(username);
  await button("同步预览").click();
  await expect(modal).toContainText("新增 1");
  await button("确认导入").click();
  await expect(button("查看本批对局", page)).toBeVisible();
  await open("stat.ink 同步");
  await expect(account).toHaveValue(username);
  await button("同步预览").click();
  await button("取消读取").click();
  await expect(modal).toContainText("已取消读取");
  await modal.getByLabel("读取范围").selectOption("single");
  await modal.getByLabel("单局链接或服务端 UUID").fill(battle.id);
  await button("同步预览").click();
  await expect(modal).toContainText("重复 1");
  await expect(button("确认导入")).toBeDisabled();
  await button("取消").click();
  await open("stat.ink 同步");
  await button("打工").click();
  await button("同步预览").click();
  await expect(modal).toContainText("将写入 1 条打工记录");
  await button("确认导入").click();
  await expect(page.locator(".profile")).toContainText("2 条记录");
  await open("Splashcat 同步");
  await modal.getByLabel("Splashcat 用户名").fill(username);
  await button("同步预览").click();
  await expect(modal).toContainText("新增 1");
  await button("确认导入").click();
  await expect(page.locator(".profile")).toContainText("3 条记录");
  await page.reload(webNavigation(hosted, 8000));
  await expect(page.locator(".profile")).toContainText("3 条记录");
  await open("本地文件");
  await modal.locator("input[type=file]").setInputFiles({
    name: "fixture.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify([battle])),
  });
  await expect(modal).toContainText("重复 1");
  await button("取消").click();
  expect(errors).toEqual([]);
  expect(calls).toHaveLength(4);
  await page.close();
}

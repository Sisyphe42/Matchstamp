// Run against the local demo. No token or user data leaves the test browser.
import { chromium, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const origin = "http://127.0.0.1:4173";
const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "msedge" }));
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  const errors = [],
    calls = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  page.setDefaultTimeout(5000);
  let pause = false;
  let localConfig = false;
  const team = Array.from({ length: 4 }, (_, i) => ({
    name: "player" + i,
    disconnected: false,
  }));
  const battle = {
    user: { id: 7, screen_name: "demo_user" },
    rule: { key: "area" },
    lobby: { key: "xmatch" },
    result: "win",
    our_team_members: team,
    their_team_members: team,
  };
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (!request.url().startsWith(origin + "/")) {
      errors.push("external call");
      return route.abort();
    }
    if (request.url() === origin + "/__matchstamp/stat-config")
      return route.fulfill({
        json: {
          configured: localConfig,
          username: localConfig ? "demo_user" : "",
        },
      });
    if (request.url() !== origin + "/__matchstamp/read") return route.continue();
    const h = await request.allHeaders();
    const path = h["x-matchstamp-path"];
    calls.push([h["x-matchstamp-site"], path, h.authorization]);
    if (localConfig && path === "/api/v3/s3s/uuid-list") {
      expect(h["x-matchstamp-local-key"]).toBe("stat.ink");
      expect(h.authorization).toBeUndefined();
    } else expect(h["x-matchstamp-local-key"]).toBeUndefined();
    if (pause) {
      await new Promise((r) => setTimeout(r, 500));
    }
    if (path === "/api/v3/s3s/uuid-list")
      return route.fulfill({ json: ["client-1"] });
    if (path === "/api/user/42")
      return route.fulfill({ json: { name: "测试选手", id: 42 } });
    if (path === "/api/user/43")
      return route.fulfill({ status: 401, body: "sensitive" });
    return route.fulfill({
      json: [
        { ...battle, id: "battle-1", uuid: "client-1" },
        { ...battle, id: "battle-2", uuid: "client-2" },
      ],
    });
  });
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const token = page.locator("input[type=password]");
  const name = page.getByPlaceholder("@用户名或主页地址");
  await page.goto(origin);
  await button("退出演示").click();
  await button("导入").click();
  await button("stat.ink 同步").click();
  await expect(button("确认导入")).toHaveCount(0);
  await expect(button("同步预览")).toBeEnabled();
  await expect(token).toBeHidden();
  await name.press("Enter");
  await expect(page.getByRole("alert")).toContainText("用户名");
  await expect(name).toBeFocused();
  expect(calls).toEqual([]);
  await name.fill("@demo_user");
  await page.locator(".dt-sync summary").click();
  await page.getByLabel("起始页", { exact: true }).fill("0");
  await button("同步预览").click();
  await expect(page.getByRole("alert")).toContainText("起始页");
  await page.getByLabel("起始页", { exact: true }).fill("1");
  await token.fill("stat-example");
  await token.press("Enter");
  await expect(page.getByRole("heading", { name: "核对战绩" })).toBeFocused();
  await expect(button("新增 1")).toBeVisible();
  expect(calls).toEqual([
    ["stat.ink", "/api/v3/s3s/uuid-list", "Bearer stat-example"],
    ["stat.ink", "/@demo_user/spl3/index.json?page=1", undefined],
  ]);
  await button("确认导入").click();
  await button("查看本批对局").click();
  await expect(page.getByText("本批导入 · 1 局")).toBeVisible();
  await button("返回总览").click();
  await button("导入").click();
  await button("stat.ink 同步").click();
  await expect(name).toHaveValue("demo_user");
  await expect(token).toHaveValue("");
  await button("同步预览").click();
  await expect(button("重复 1")).toBeVisible();
  await expect(button("新增 1")).toBeVisible();
  await expect(name).toBeHidden();
  await expect(button("非重复 1")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".dt-record")).toHaveCount(1);
  await button("全部 2").click();
  await expect(page.locator(".dt-record")).toHaveCount(2);
  await button("重复 1").click();
  await expect(page.locator(".dt-record")).toHaveCount(1);
  await button("调整同步").click();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("demo_user");
  await name.fill("different");
  await expect(button("确认导入")).toHaveCount(0);
  pause = true;
  await button("同步预览").click();
  await button("取消读取").click();
  await expect(page.getByText("已取消读取。")).toBeVisible();
  await page.locator(".dt-sync summary").click();
  await token.fill("temporary");
  await button("清空密钥").click();
  await expect(token).toHaveValue("");
  await token.fill("stat-example");
  await button("Sendou 查询").click();
  await expect(token).toHaveValue("");
  pause = false;
  await token.fill("sendou-example");
  const id = page.getByPlaceholder("数字选手编号");
  await id.fill("42");
  await id.press("Enter");
  await expect(page.getByText("测试选手 · #42")).toBeVisible();
  expect(calls.at(-1)).toEqual([
    "sendou.ink",
    "/api/user/42",
    "Bearer sendou-example",
  ]);
  await id.fill("43");
  await button("查询").click();
  await expect(page.getByText(/请求被拒绝/)).toBeVisible();
  await expect(page.getByText("测试选手 · #42")).toHaveCount(0);
  await page.setViewportSize({ width: 380, height: 760 });
  await button("stat.ink 同步").click();
  expect(
    await page
      .locator(".dt-body")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await button("同步预览").click();
  await expect(page.locator(".dt-record").first()).toBeInViewport();
  await expect(button("确认导入")).toBeInViewport();
  await button("取消").click();
  await page.setViewportSize({ width: 1280, height: 850 });
  localConfig = true;
  await button("导入").click();
  await button("stat.ink 同步").click();
  await expect(button("本机密钥")).toHaveAttribute("aria-pressed", "true");
  await expect(token).toHaveCount(0);
  await button("检查密钥").click();
  await expect(page.getByText(/密钥有效/)).toBeVisible();
  await button("同步预览").click();
  await expect(button("重复 1")).toBeVisible();
  await expect(page.getByText(/近期上传匹配 1 \/ 1/)).toBeVisible();
  await button("调整同步").click();
  await button("公开列表 / 其他密钥").click();
  await expect(token).toHaveValue("");
  const start = calls.length;
  await button("同步预览").click();
  await expect(button("新增 1")).toBeVisible();
  expect(calls.slice(start)).toEqual([
    ["stat.ink", "/@demo_user/spl3/index.json?page=1", undefined],
  ]);
  await button("取消").click();
  localConfig = false;
  await button("资料与设置").click();
  const download = page.waitForEvent("download");
  await button("备份当前档案").click();
  const backup = await readFile(await (await download).path(), "utf8");
  expect(backup).not.toMatch(/stat-example|sendou-example|测试选手/);
  expect(JSON.parse(backup).profile.battles).toHaveLength(1);
  await button("导入").click();
  const file = page.locator("dialog.dt-modal input[type=file]");
  function vs(account, n) {
    const players = team.map((p, i) => ({
      ...p,
      isMyself: i === 0,
      weapon: { name: "test" },
      result: { kill: 4, assist: 1, death: 2, special: 1 },
    }));
    const detail = {
      id: btoa(
        "VsHistoryDetail-u-" +
          account +
          ":RECENT:20260102T120000_11111111-1111-1111-1111-11111111111" +
          n,
      ),
      vsMode: { mode: "REGULAR" },
      vsRule: { rule: "TURF_WAR" },
      vsStage: { name: "stage" },
      playedTime: "2026-01-02T12:00:00Z",
      duration: 180,
      judgement: "WIN",
      myTeam: { players },
      otherTeams: [
        { players: players.map((p) => ({ ...p, isMyself: false })) },
      ],
    };
    return {
      name: n + ".json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ type: "VS", data: { type: "VsInfo", detail } }),
      ),
    };
  }
  await file.setInputFiles([vs("a", 1), vs("b", 2)]);
  await expect(page.getByText(/多个 SplatNet 3 账号/)).toBeVisible();
  await expect(button("确认导入")).toHaveCount(0);
  await file.setInputFiles([
    vs("a", 1),
    {
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{"),
    },
    vs("a", 2),
  ]);
  await expect(page.getByText(/broken.json.*JSON 语法错误/)).toBeVisible();
  await expect(button("新增 2")).toBeVisible();
  await button("确认导入").click();
  await button("导入").click();
  await file.setInputFiles(vs("a", 1));
  await expect(button("重复 1")).toBeVisible();
  await expect(page.getByText(/这批战绩都已导入/)).toBeVisible();
  await expect(button("确认导入")).toBeDisabled();
  await button("取消").click();
  await button("资料与设置").click();
  await button("批次与修订").click();
  await page
    .locator("dialog.dt-modal")
    .getByRole("button", { name: "查看本批对局" })
    .first()
    .click();
  await expect(page.getByText("本批导入 · 2 局")).toBeVisible();
  expect(errors).toEqual([]);
  console.log(
    "Verified sync preview, UUID filter, repeat, cancellation, token isolation, Sendou, backup, narrow layout, multi-file imports and account isolation.",
  );
} finally {
  await browser.close();
}

import { chromium, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const origin = ["http:", "", "127.0.0.1:4173"].join("/");
const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "msedge" }));
const username = "tester";
const splash = {
  id: "Battle_A",
  vsMode: "BANKARA",
  anarchyMode: "OPEN",
  vsRule: "LOFT",
  vsStage: { name: { stringZhCn: "海女美术大学" } },
  playedTime: "2026-01-02T12:00:00Z",
  duration: 315,
  judgement: "WIN",
  knockout: "NEITHER",
  splatnetId: "20260102T120000_11111111-1111-1111-1111-111111111111",
  teams: [true, false].map((ours) => ({
    isMyTeam: ours,
    score: ours ? 90 : 70,
    players: Array.from({ length: 4 }, (_, i) => ({
      isSelf: ours && i === 0,
      name: "成员" + i,
      weapon: { name: { stringZhCn: "斯普拉射击枪" } },
      disconnect: false,
      kills: 7,
      assists: 3,
      deaths: 2,
      specials: 4,
      paint: 800,
    })),
  })),
};
const newer = {
  ...splash,
  id: "Battle_B",
  playedTime: "2026-01-03T12:00:00Z",
  splatnetId: splash.splatnetId.replace("0102", "0103"),
};
const stat = {
  id: "server",
  user: { id: 7 },
  uuid: "d0c722b6-726b-5838-91b1-c2126c67544f",
  lobby: { key: "bankara_open" },
  rule: { key: "yagura" },
  stage: { key: "amabi" },
  result: "win",
  our_team_members: [],
  their_team_members: [],
  note: "原始公开备注",
};
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  page.setDefaultTimeout(5500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  let state = "pause",
    calls = 0;
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (!req.url().startsWith(origin + "/")) {
      errors.push("unexpected origin");
      return route.abort();
    }
    if (req.url() === origin + "/__matchstamp/stat-config")
      return route.fulfill({ json: { configured: false } });
    if (req.url() !== origin + "/__matchstamp/read") return route.continue();
    const h = await req.allHeaders();
    expect(h["x-matchstamp-site"]).toBe("splashcat.ink");
    expect(h.authorization).toBeUndefined();
    expect(h["x-matchstamp-local-key"]).toBeUndefined();
    calls++;
    if (state === "pause") {
      await new Promise((r) => setTimeout(r, 1200));
      return route.abort().catch(() => {});
    }
    const params = new URLSearchParams(h["x-matchstamp-path"].split("?")[1]);
    expect(params.get("username")).toBe(username);
    const before = params.get("before");
    if (before && state === "partial")
      return route.fulfill({ status: 502, json: null });
    if (state === "resume") expect(before).toBe("next");
    const nodes = before ? [splash] : [splash, newer];
    return route.fulfill({
      json: {
        data: {
          userByUsername: {
            username,
            id: "Uploader",
            battles: {
              totalCount: 3,
              pageInfo: {
                hasPreviousPage: !before,
                startCursor: before ? null : "next",
              },
              edges: nodes.map((node) => ({ node })),
            },
          },
        },
      },
    });
  });
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();
  const modal = page.locator("dialog.dt-modal[open]");
  const open = async () => {
    await button("导入").click();
    await button("Splashcat 同步", modal).click();
  };
  const range = modal.getByLabel("读取范围");
  const preview = () => button("同步预览", modal).click();
  await page.goto(origin);
  await button("退出演示").click();
  await button("导入").click();
  await modal
    .locator("input[type=file]")
    .setInputFiles({
      name: "stat.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify([stat])),
    });
  await button("确认导入", modal).click();
  await open();
  const input = modal.getByLabel("Splashcat 用户名");
  await expect(modal.locator("input[type=password]")).toHaveCount(0);
  await input.fill("bad/name");
  await preview();
  await expect(modal.getByRole("alert")).toContainText("用户名");
  expect(calls).toBe(0);
  await input.fill("@tester");
  await preview();
  await button("取消读取", modal).click();
  await expect(modal).toContainText("已取消");
  state = "partial";
  await range.selectOption("history");
  await preview();
  await expect(modal).toContainText("读取中断");
  await expect(modal).toContainText("上传编号相同");
  await expect(modal).toContainText("将写入 1 条");
  await modal.getByLabel("处理相近对局").selectOption("merge");
  await expect(modal).toContainText("将写入 2 条");
  await button("确认导入", modal).click();
  await open();
  await expect(input).toHaveValue(username);
  await expect(range).toHaveValue("resume");
  state = "resume";
  await preview();
  await expect(button("重复 1", modal)).toBeVisible();
  await button("保存本批核对进度", modal).click();
  await open();
  state = "incremental";
  await expect(range).toHaveValue("incremental");
  await page.setViewportSize({ width: 360, height: 760 });
  expect(
    await modal.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await preview();
  await expect(button("重复 2", modal)).toBeVisible();
  await expect(modal).toContainText("整页已入库");
  await button("关闭", modal).click();
  await page.setViewportSize({ width: 1280, height: 850 });
  await button("资料与设置", page.locator(".rail")).click();
  const download = page.waitForEvent("download");
  await button("备份当前档案").click();
  const { profile } = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(profile.battles).toHaveLength(2);
  const merged = profile.battles.find((b) => b.source === "stat.ink");
  expect(merged.sourceNote).toBe("原始公开备注");
  expect(merged.extra["关联来源"]).toContain("Splashcat");
  expect(merged.kills).toBe(4);
  await button("批次与修订").click();
  const card = modal
    .locator("article")
    .filter({ hasText: "Splashcat @tester" })
    .first();
  await button("撤销批次", card).click();
  await button("确认撤销整批", modal).click();
  await button("关闭", modal).click();
  await open();
  await range.selectOption("recent");
  await preview();
  await expect(modal).toContainText("上传编号相同");
  await expect(button("新增 1", modal)).toBeVisible();
  expect(errors).toEqual([]);
  console.log("Splashcat · 取消、断点续传、跨来源核对、窄屏、备份与撤销通过");
} finally {
  await browser.close();
}

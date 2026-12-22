// npm run build, then node e2e/batchReview.mjs. Uses a fresh, offline profile.
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "msedge" }));
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1280, height: 860 },
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.setDefaultTimeout(4500);
  const modal = page.locator("dialog.dt-modal");
  const button = (name, root = modal) =>
    root.getByRole("button", { name, exact: true }).first();
  const click = async (name, root = modal) => button(name, root).click();
  const search = modal.getByLabel("搜索历史");
  async function upload(name, data) {
    await click("导入", page);
    await modal.locator("input[type=file]").setInputFiles({
      name,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  }
  async function fits() {
    expect(
      await modal.evaluate((d) =>
        [
          d,
          ...d.querySelectorAll(".dt-body,.history-view,.match-review"),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
    ).toBe(true);
  }
  const t = 1734480000;
  const rows = Array.from({ length: 4 }, (_, i) => ({
    id: "battle-" + i,
    user: { id: 5 },
    lobby: { key: "bankara_open" },
    rule: { key: "area" },
    stage: { key: "醋饭海洋世界" },
    weapon: { key: "斯普拉射击枪" },
    result: "win",
    kill: 6,
    death: 4,
    start_at: { time: t - i * 600 },
    end_at: { time: t - i * 600 + 300 },
    our_team_members: [],
    their_team_members: [],
  }));
  const manual = {
    format: "ink-archive/manual-1",
    battles: [
      {
        id: "local",
        title: "练习赛",
        stage: "醋饭海洋世界",
        weapon: "斯普拉射击枪",
        lobby: "bankara_open",
        mode: "area",
        time: new Date((t + 9) * 1000).toISOString(),
        duration: 300,
        kills: 5,
        specials: 2,
        result: "lose",
        confirmed: true,
      },
    ],
  };
  await page.goto(pathToFileURL(resolve("dist/index.html")).href);
  await click("退出演示", page);
  await upload("首批记录.json", rows);
  await click("确认导入");
  await upload("练习手录.json", manual);
  await expect(modal.getByText(/开局相差 9 秒/)).toBeVisible();
  await expect(modal.getByRole("table", { name: "对局对比" })).toContainText(
    "纯击倒",
  );
  await expect(button("确认导入")).toBeDisabled();
  const action = modal.getByLabel("处理相近对局");
  await action.selectOption("separate");
  await expect(button("确认导入")).toBeEnabled();
  await action.selectOption("");
  await expect(button("确认导入")).toBeDisabled();
  await action.selectOption("merge");
  await expect(modal.locator(".match-decision strong")).toHaveText(
    "特殊武器 未填 → 2",
  );
  await page.setViewportSize({ width: 375, height: 740 });
  await fits();
  await click("确认导入");
  await page.setViewportSize({ width: 1280, height: 860 });
  await click("资料与设置", page);
  await click("批次与修订", page);
  await search.fill("不存在");
  await expect(modal.getByText("没有匹配的记录")).toBeVisible();
  await click("清空搜索");
  await search.fill("练习手录");
  await click("查看修订");
  await expect(modal.getByText("确认合并")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toHaveValue("练习手录");
  await click("撤销批次");
  await expect(button("回退修改 1")).toBeVisible();
  await expect(modal.locator(".history-diff")).toContainText("未填");
  await page.setViewportSize({ width: 320, height: 680 });
  await fits();
  await expect(button("确认撤销整批")).toBeInViewport();
  await click("确认撤销整批");
  await expect(
    modal.getByRole("status").filter({ hasText: "已撤销" }),
  ).toBeVisible();
  await click("关闭");
  await page.setViewportSize({ width: 1280, height: 860 });
  await upload("练习手录.json", manual);
  await expect(button("疑似同局 1")).toBeVisible();
  await click("取消");
  await expect(modal).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log(
    "Verified candidate comparison, skip, separate, merge, search, navigation, undo and reimport.",
  );
} finally {
  await browser.close();
}

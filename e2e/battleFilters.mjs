import { chromium, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
try {
  const p = await browser.newPage({
    viewport: { width: 1420, height: 900 },
    reducedMotion: "reduce",
    hasTouch: true,
  });
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(
    process.argv[2] ?? pathToFileURL(resolve("dist/index.html")).href,
  );
  const btn = (name, root = p) =>
    root.getByRole("button", { name, exact: true });
  await btn("对局", p.locator(".rail")).click();
  const card = p.locator(".battleCard").first(),
    table = p.locator(".battleTable");
  const chips = p.locator(".scopeBar .chip:not([aria-pressed])");
  await expect(card).toBeVisible();
  await expect(card.locator(".medalCounts")).toHaveText(/金\s*3$/);
  await expect(card.locator(".medalCount.silver")).toHaveCount(0);
  await expect(
    p.locator(".medalCount").filter({ hasText: /\b0\b/ }),
  ).toHaveCount(0);
  await btn("筛选").click();
  const fields = p.locator(".filters .filterRow");
  await expect(fields.nth(0).locator("b")).toHaveText("规则");
  await expect(fields.nth(1).locator("b")).toHaveText("模式");
  await expect(fields.nth(0).locator("button")).toHaveText([
    "真格区域",
    "真格塔楼",
    "真格鱼虎",
    "真格蛤蜊",
    "涂地对战",
    "三色夺宝",
    "活动比赛",
  ]);
  await expect(fields.nth(1).locator("button")).toHaveText([
    "一般比赛",
    "蛮颓 · 挑战",
    "蛮颓 · 开放",
    "X 比赛",
    "活动比赛",
    "祭典比赛",
    "祭典 · 开放",
    "祭典 · 挑战",
    "私人比赛",
  ]);
  await btn("筛选").click();
  const checkFacet = async (element, label) => {
    await element.first().click();
    await expect(chips).toHaveCount(1);
    await expect(chips).toContainText(label);
    await expect(p.locator("dialog[open]")).toHaveCount(0);
    await chips.click();
    await expect(chips).toHaveCount(0);
  };
  const checkTimeAndSpecials = async (row) => {
    const target = (k) => row.locator('[data-filter="' + k + '"]');
    await checkFacet(target("time"), /日期 \d{4}-\d\d-\d\d/);
    await checkFacet(target("session"), /场次 .+/);
    await checkFacet(
      target("specialWeapon"),
      await target("specialWeapon").getAttribute("aria-label"),
    );
    await checkFacet(
      target("specials"),
      "使用次数 " + (await target("specials").innerText()),
    );
    await target("duration").click();
    const margin = p.locator(".scopeBar .durationChip select");
    await expect(margin).toHaveValue("15");
    await expect(margin).toHaveAttribute("title", "04:58 至 05:28");
    await margin.selectOption("0");
    await expect(margin).toHaveAttribute("title", "05:13");
    const times = p.locator('[data-filter="duration"]');
    const exact = await times.count();
    expect(exact).toBeGreaterThan(0);
    await times.first().click();
    await expect(margin).toHaveValue("0");
    await margin.selectOption("30");
    await expect(margin).toHaveAttribute("title", "04:43 至 05:43");
    expect(await times.count()).toBeGreaterThan(exact);
    await chips.click();
  };
  await checkTimeAndSpecials(card);
  await checkFacet(p.locator(".bcScore button"), "比分");
  const tri = p.locator(".battleCard").filter({ hasText: "三色夺宝" }).first();
  const score = tri.locator(".bcScore button");
  await expect(score).toHaveAttribute("aria-label", /第三队 25\.4%/);
  await expect(tri.locator(".bcInkBar i")).toHaveCount(3);
  await p.setViewportSize({ width: 320, height: 800 });
  await tri.scrollIntoViewIfNeeded();
  await p.evaluate(() => document.fonts.ready);
  expect(await score.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await checkFacet(score, /比分 .*% : .*% : 25\.4%/);
  await tri.locator(".bcOpen").click();
  const scores = p.locator(".matchScore h3 b");
  await expect(scores).toHaveCount(3);
  expect(
    await scores.evaluateAll(
      (items) =>
        new Set(items.map((el) => Math.round(el.getBoundingClientRect().top)))
          .size,
    ),
  ).toBe(1);
  await expect(p.locator(".scoreGauge i")).toHaveCount(3);
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 1420, height: 900 });
  await checkFacet(p.locator(".bcFlags [aria-label='有笔记']"), "有笔记");
  await checkFacet(
    p.locator(".bcFlags [aria-label='已关联素材']"),
    "已关联素材",
  );
  await card.locator(".bcScene > button").click({ position: { x: 28, y: 58 } });
  await expect(chips).toHaveCount(1);
  await expect(chips).toContainText(
    await card.locator(".bcLocation b button").innerText(),
  );
  await card.locator(".bcMeta b button").click();
  await expect(chips).toHaveCount(2);
  await card.locator(".bcLocation b button").click();
  await expect(chips).toHaveCount(2);
  await card.locator(".medalCount.gold").click();
  await expect(chips).toHaveCount(3);
  await expect(chips.last()).toContainText("金徽章");
  await btn("表格").click();
  await expect(table.locator(".btCol-issue,.btCol-medals")).toHaveCount(0);
  await p.getByText("显示列与排序", { exact: true }).click();
  const order = p.locator(".orderOptions");
  const stage = btn("场地", order),
    result = btn("结果", order);
  await btn("徽章", order).click();
  await expect(table.locator(".medalCounts").first()).toBeVisible();
  await expect(p.locator(".local")).toHaveText("已保存到本地");
  const center = async (b) => {
    const r = await b.boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  await p.mouse.move(...(await center(stage)));
  await p.mouse.down();
  await expect(stage).toHaveAttribute("data-moving", "true");
  await p.mouse.move(...(await center(result)), { steps: 6 });
  await p.mouse.up();
  await expect(order.locator("button").first()).toHaveText("场地");
  await expect(stage).toHaveAttribute("aria-pressed", "true");
  await expect(table.locator("thead button").first()).toHaveAttribute(
    "aria-label",
    "场地",
  );
  await table.locator(".btModeCell").first().click();
  await expect(chips).toHaveCount(4);
  await expect(p.locator("dialog[open]")).toHaveCount(0);
  await expect(p.locator(".local")).toHaveText("已保存到本地");
  await p.reload();
  await btn("对局", p.locator(".rail")).click();
  await expect(table.locator("thead button").first()).toHaveAttribute(
    "aria-label",
    "场地",
  );
  await p.getByText("显示列与排序", { exact: true }).click();
  const session = await p.context().newCDPSession(p);
  const touch = async (type, item) => {
    const [x, y] = item ? await center(item) : [];
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: item ? [{ x, y }] : [],
    });
  };
  await touch("touchStart", result);
  await expect(result).toHaveAttribute("data-moving", "true");
  await touch("touchMove", stage);
  await touch("touchEnd");
  await expect(order.locator("button").first()).toHaveText("结果");
  await expect(result).toHaveAttribute("aria-pressed", "true");
  await btn("状态", order).tap();
  await expect(table.locator(".btCol-issue").first()).toBeVisible();
  await btn("状态", order).tap();
  await expect(table.locator(".btCol-issue")).toHaveCount(0);
  await session.detach();
  const firstRow = table.locator("tbody tr").first();
  await checkTimeAndSpecials(firstRow);
  const full = await firstRow.boundingBox();
  const checkGap = async () => {
    const gap = await firstRow
      .locator(".btCheckCol input")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().left -
          el.closest("tr").getBoundingClientRect().left,
      );
    expect(gap).toBeGreaterThanOrEqual(13);
  };
  await checkGap();
  await btn("紧凑").click();
  await expect(firstRow.locator(".btCompactOpen")).toBeVisible();
  await expect(firstRow.locator(".btYear")).toBeHidden();
  await expect(firstRow.locator('[data-filter="time"]')).toHaveAttribute(
    "title",
    /2026-09-12/,
  );
  for (const key of ["mode", "weapon", "stage"]) {
    const el = firstRow.locator('[data-filter="' + key + '"]');
    await el.hover();
    await expect(el.locator("img")).toBeVisible();
    await expect(el).toHaveAttribute("title", /· .+/);
    await expect(el).toHaveText(/.+/);
    expect(await el.innerText()).toBe("");
  }
  await checkGap();
  expect((await firstRow.boundingBox()).height).toBeLessThan(full.height);
  await btn("舒展").click();
  await checkFacet(table.locator(".btMiniRank"), "段位");
  await checkFacet(table.locator(".btMiniPower"), "战力");
  await checkFacet(
    table.locator(".btStageFlags [aria-label='有笔记']"),
    "有笔记",
  );
  await table.locator(".btStageName").first().click();
  await expect(chips).toHaveCount(1);
  await btn("筛选 1").click();
  const medals = p.locator(".filterRow").filter({ hasText: "金徽章" });
  await btn("银徽章", medals).click();
  await expect(chips).toHaveCount(2);
  await expect(table.locator(".medalCounts .silver").first()).toBeVisible();
  await btn("卡片").click();
  for (const width of [320, 390, 768, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    expect(
      await p.locator(".battleCard").evaluateAll((cards) =>
        cards.some((c) => {
          const score = c.querySelector(".bcScore")?.getBoundingClientRect();
          const open = c.querySelector(".bcOpen").getBoundingClientRect();
          return score && score.right > open.left && score.bottom > open.top;
        }),
      ),
    ).toBe(false);
  }
  await card.locator(".bcOpen").click();
  await expect(p.locator(".matchScore")).toBeVisible();
  expect(errors).toEqual([]);
  console.log("通过对局默认视图、追加筛选、长按排序、徽章和视图记忆检查");
} finally {
  await browser.close();
}

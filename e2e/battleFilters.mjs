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
  await expect(card.locator(".medalCounts")).toHaveText(/金\s*3\s*银\s*0/);
  const checkFacet = async (element, label) => {
    await element.first().click();
    await expect(chips).toHaveCount(1);
    await expect(chips).toContainText(label);
    await expect(p.locator("dialog[open]")).toHaveCount(0);
    await chips.click();
    await expect(chips).toHaveCount(0);
  };
  await checkFacet(p.locator(".bcScore button"), "比分");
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

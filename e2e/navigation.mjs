import { chromium, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({
    colorScheme: "dark",
    viewport: { width: 1360, height: 840 },
  });
  const rail = page.locator(".rail"),
    nav = rail.locator("nav"),
    buttons = nav.locator("button");
  const button = (name) => rail.getByRole("button", { name, exact: true });
  const width = async (n) =>
    expect
      .poll(async () => Math.round((await rail.boundingBox()).width))
      .toBe(n);
  const centers = () =>
    buttons.evaluateAll((items) =>
      items.map((item) => {
        const a = item.getBoundingClientRect(),
          b = item.querySelector("svg").getBoundingClientRect();
        const x = b.left + b.width / 2,
          y = b.top + b.height / 2;
        return [x, y, x - a.left - a.width / 2, y - a.top - a.height / 2];
      }),
    );
  const url = pathToFileURL(resolve("dist/index.html")).href;
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(url);
  await expect(page).toHaveTitle("Matchstamp");
  const logo = rail.getByRole("img", { name: "Matchstamp", exact: true });
  const mark = logo.locator(".brandMark");
  await expect(mark).toHaveCSS("background-image", /data:image\/svg\+xml/);
  const checkLogo = async (ratio) => {
    await expect(mark).toBeInViewport({ ratio: 1 });
    const box = await mark.boundingBox();
    expect(box.width / box.height).toBeCloseTo(ratio, 2);
    await expect(logo).toHaveText("");
  };
  await checkLogo(715 / 148);
  const darkMark = await mark.evaluate((el) => getComputedStyle(el).backgroundImage);
  await page.getByRole("button", { name: "切换到浅色模式" }).click();
  await expect(mark).not.toHaveCSS("background-image", darkMark);
  await expect(mark).toHaveCSS("background-image", /data:image\/svg\+xml/);
  await page.getByRole("button", { name: "切换到深色模式" }).click();
  await expect(mark).toHaveCSS("background-image", darkMark);
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]'))
    .toHaveAttribute("href", /^data:image\/svg\+xml/);
  await expect(page.locator('link[rel="apple-touch-icon"]'))
    .toHaveAttribute("href", /^data:image\/png/);
  await expect(button("软件设置")).toHaveCount(0);
  await expect(button("收起侧栏")).toBeVisible();
  await expect(button("收起侧栏").locator("svg")).toHaveCount(1);
  expect((await button("收起侧栏").innerText()).trim()).toBe("");
  expect(
    await rail.evaluate((el) => getComputedStyle(el).transitionDuration),
  ).not.toBe("0s");
  const sampleTransition = async (trigger, goal) => {
    const sampling = rail.evaluate(
      (el, target) =>
        new Promise((done) => {
          const widths = [];
          const started = performance.now();
          let settled = 0;
          const tick = () => {
            const w = el.getBoundingClientRect().width;
            widths.push(Math.round(w * 10) / 10);
            if (Math.abs(w - target) < 0.5) settled++;
            else settled = 0;
            if (settled >= 2 || performance.now() - started > 1500) {
              done(widths);
              return;
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
      goal,
    );
    await trigger();
    return sampling;
  };
  const wide = await centers();
  const collapseFrames = await sampleTransition(
    () => button("收起侧栏").click(),
    73,
  );
  expect(collapseFrames.some((w) => w > 75 && w < 221)).toBe(true);
  await width(73);
  await checkLogo(1);
  await expect(mark).not.toHaveCSS("background-image", darkMark);
  await expect(mark).toBeVisible();
  await button("对局").hover();
  await expect(button("取消固定")).toHaveCount(0);
  const narrow = await centers();
  expect(narrow.map((n) => n.slice(0, 2))).toEqual(
    wide.map((n) => n.slice(0, 2)),
  );
  expect(narrow.every((n) => n[2] === 0 && n[3] === 0)).toBe(true);
  if (process.env.RAIL_SHOT)
    await rail.screenshot({ path: process.env.RAIL_SHOT });
  await page.reload();
  await expect(button("展开侧栏")).toBeVisible();
  await width(73);
  const expandFrames = await sampleTransition(
    () => button("展开侧栏").click(),
    223,
  );
  expect(expandFrames.some((w) => w > 75 && w < 221)).toBe(true);
  await width(223);
  await button("取消固定").click();
  await page.mouse.move(800, 650);
  await width(73);
  expect(
    await rail.evaluate((el) => getComputedStyle(el).transitionDuration),
  ).not.toBe("0s");
  const pinCollapsedX = Math.round(
    (await button("固定侧栏").boundingBox()).x,
  );
  const left = async () => (await page.locator(".desk").boundingBox()).x;
  const before = await left();
  await page.mouse.move(30, 190);
  await width(223);
  await checkLogo(715 / 148);
  await expect(mark).toHaveCSS("background-image", darkMark);
  const pinExpandedX = Math.round(
    (await button("固定侧栏").boundingBox()).x,
  );
  expect(pinExpandedX).toBe(pinCollapsedX);
  await page.mouse.move(130, 190);
  expect(await left()).toBe(before);
  await width(223);
  await page.mouse.move(500, 250);
  await width(73);
  await page.keyboard.press("Shift+Tab");
  await width(223);
  await expect(button("固定侧栏")).toBeVisible();
  await button("固定侧栏").click();
  await width(223);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await rail.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration)),
  ).toBeLessThan(0.01);
  await page.evaluate(() => {
    document.documentElement.dataset.motion = "on";
    document.querySelector(".shell")?.setAttribute("data-motion", "on");
  });
  expect(
    await rail.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration)),
  ).toBeGreaterThanOrEqual(0.2);
  const forcedMotionCollapse = await sampleTransition(
    () => button("收起侧栏").click(),
    73,
  );
  expect(forcedMotionCollapse.some((w) => w > 75 && w < 221)).toBe(true);
  await width(73);
  await button("展开侧栏").click();
  await width(223);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1200, height: 370 });
  await button("收起侧栏").scrollIntoViewIfNeeded();
  await expect(button("收起侧栏")).toBeInViewport();
  await button("收起侧栏").click();
  await width(73);
  await page.setViewportSize({ width: 375, height: 800 });
  await checkLogo(715 / 148);
  await expect(button("展开侧栏")).toBeHidden();
  await buttons.last().dispatchEvent("click");
  await expect(buttons.last()).toBeInViewport({ ratio: 1 });
  await expect(buttons.last().locator("svg")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1360, height: 840 });
  await width(73);
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("Unavailable");
      },
    }),
  );
  await page.reload();
  await button("收起侧栏").click();
  await width(73);
  console.log(
    "PASS: navigation geometry, modes, focus, scrolling and blocked storage",
  );
} finally {
  await browser.close();
}

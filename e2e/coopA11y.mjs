import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const url = pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const desktop = { width: 1440, height: 960 };
const widths = [320, 360, 600, 768, 1440];

async function contrast(scope, selectors) {
  const failures = await scope.evaluate((root, groups) => {
    // Resolve computed CSS colors (including color-mix) to sRGB.
    const ctx = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    const cache = new Map();
    function rgba(value) {
      if (!cache.has(value)) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        cache.set(value, [r, g, b, a / 255]);
      }
      return cache.get(value);
    }
    function over(top, bottom, opacity = 1) {
      const rest = (1 - top[3]) * bottom[3];
      const alpha = top[3] + rest;
      if (!alpha) return [0, 0, 0, 0];
      const rgb = [0, 1, 2].map(
        (i) => (top[i] * top[3] + bottom[i] * rest) / alpha,
      );
      return [...rgb, alpha * opacity];
    }
    function luminance(rgb) {
      const [r, g, b] = rgb.map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    const issues = [];
    const canvas = [255, 255, 255, 1];
    for (const selector of groups) {
      let measured = 0;
      for (const container of root.querySelectorAll(selector)) {
        const walker = document.createTreeWalker(
          container,
          NodeFilter.SHOW_TEXT,
        );
        while (walker.nextNode()) {
          const node = walker.currentNode;
          const el = node.parentElement;
          const text = node.textContent.trim();
          if (!text || el.closest(".sr-only, svg, :disabled")) continue;
          if (!el.checkVisibility({ visibilityProperty: true })) continue;
          const style = getComputedStyle(el);
          // Compose the glyph and the paper beneath it through the same layers.
          let fg = rgba(style.color);
          let bg = [0, 0, 0, 0];
          for (let p = el; p; p = p.parentElement) {
            const layer = getComputedStyle(p);
            const fill = rgba(layer.backgroundColor);
            fg = over(fg, fill, Number(layer.opacity));
            bg = over(bg, fill, Number(layer.opacity));
          }
          const a = luminance(over(fg, canvas));
          const b = luminance(over(bg, canvas));
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          const size = parseFloat(style.fontSize);
          const large =
            size >= 24 || (size >= 56 / 3 && Number(style.fontWeight) >= 700);
          const minimum = large ? 3 : 4.5;
          measured++;
          if (ratio < minimum) {
            issues.push(
              `${selector} ${el.className} "${text}" ${ratio.toFixed(3)} < ${minimum}`,
            );
          }
        }
      }
      if (!measured) issues.push(`${selector} 没有可测文字`);
    }
    return issues;
  }, selectors);
  expect(failures, "WCAG AA").toEqual([]);
}

async function fits(page, detail = false) {
  const targets = detail
    ? "html, dialog[open], .sheetBody, .coopTableWrap"
    : "html";
  for (const width of widths) {
    await page.setViewportSize({ width, height: desktop.height });
    const overflow = await page
      .locator(targets)
      .evaluateAll((elements) =>
        elements
          .map((el) => [
            el.className || el.tagName,
            el.scrollWidth - el.clientWidth,
          ])
          .filter(([, delta]) => delta > 1),
      );
    expect(overflow, `${width}px 横向溢出`).toEqual([]);
  }
}

async function outlined(elements) {
  await expect(elements.first()).toBeVisible();
  const missing = await elements.evaluateAll((items) =>
    items
      .filter((el) => {
        const s = getComputedStyle(el);
        const visible = (kind, width, color) =>
          !["none", "hidden"].includes(kind) &&
          parseFloat(width) >= 1 &&
          color !== "rgba(0, 0, 0, 0)" &&
          color !== s.backgroundColor;
        const outline = visible(s.outlineStyle, s.outlineWidth, s.outlineColor);
        const border = ["Top", "Right", "Bottom", "Left"].every((side) =>
          visible(
            s["border" + side + "Style"],
            s["border" + side + "Width"],
            s["border" + side + "Color"],
          ),
        );
        return !el.getClientRects().length || !(outline || border);
      })
      .map((el) => el.outerHTML.slice(0, 140)),
  );
  expect(missing, "强制颜色模式缺少可见轮廓").toEqual([]);
}

async function checkRows(board) {
  const rows = board.locator(".coopList > .coopRow");
  await expect(rows).toHaveCount(12);
  const names = new Set();
  for (const row of await rows.all()) {
    const open = row.locator(".coopRowOpen");
    await expect(open).toHaveAccessibleName(/金蛋/);
    await expect(open).toHaveAccessibleName(/红蛋/);
    const stage = (await open.locator(".coopStage").innerText()).trim();
    expect(stage).not.toBe("");
    const fav = row.locator(".coopFav");
    await expect(fav).toHaveAttribute("aria-pressed", /^(true|false)$/);
    const [button] = await fav.ariaSnapshotJSON();
    expect(button.name).toContain(stage);
    expect(names.has(button.name), button.name).toBe(false);
    names.add(button.name);
  }

  const count = board.locator(
    '.coopFilterCount[role="status"][aria-live="polite"]',
  );
  await expect(count).toBeVisible();
  const initial = await count.innerText();
  const failed = board
    .locator(".coopSeg")
    .getByRole("button", { name: "失败", exact: true });
  await failed.click();
  await expect(failed).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(3);
  await expect(count).not.toHaveText(initial);
  await expect(count).toContainText(/\b3\b/);
  await board.getByRole("button", { name: "重置筛选" }).click();
  await expect(count).toHaveText(initial);
  await expect(rows).toHaveCount(12);
}

async function checkTables(detail, theme) {
  await expect(detail.locator(".coopTableWrap")).toHaveCount(2);
  const wave = detail.locator('table.coopWaveTable[aria-label="Wave 明细"]');
  const crew = detail.locator('table.coopCrewTable[aria-label="成员表现"]');
  for (const table of [wave, crew]) {
    await expect(table).toBeVisible();
    await expect(table.locator('th[scope="col"]').first()).toBeVisible();
  }
  const mine = crew.locator("tr.mine");
  await expect(mine.locator(".coopMeTag")).toBeVisible();
  await expect(mine.locator(".coopMeTag")).toHaveText("我");
  if (theme === "simple") {
    const colors = await mine.evaluate((row) => {
      const probe = document.createElement("span");
      probe.style.backgroundColor = "var(--tint)";
      probe.hidden = true;
      row.firstElementChild.append(probe);
      const tint = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const rowColor = getComputedStyle(row).backgroundColor;
      const cells = Array.from(row.cells, (cell) => {
        const color = getComputedStyle(cell).backgroundColor;
        return color === "rgba(0, 0, 0, 0)" ? rowColor : color;
      });
      return { cells, tint };
    });
    expect(colors.tint).not.toBe("rgba(0, 0, 0, 0)");
    expect([...new Set(colors.cells)]).toEqual([colors.tint]);
    const detailDecoration = await detail.evaluate((root) => {
      const hero = root.querySelector(".coopJobHero");
      const status = root.querySelector(".coopHeroStatus");
      return {
        stripe: getComputedStyle(hero, "::before").height,
        heroBgImage: getComputedStyle(hero).backgroundImage,
        statusTransform: getComputedStyle(status).transform,
      };
    });
    expect(detailDecoration.stripe).not.toBe("4px");
    expect(detailDecoration.heroBgImage).toBe("none");
    expect(detailDecoration.statusTransform).toBe("none");
  }
  const bars = wave.locator(".coopWaveBar");
  await expect(bars.first()).toBeVisible();
  for (const bar of await bars.all()) {
    await expect(bar).toHaveAttribute("role", "progressbar");
    const values = await bar.evaluate((el) => ({
      min: Number(el.getAttribute("aria-valuemin")),
      now: Number(el.getAttribute("aria-valuenow")),
      max: Number(el.getAttribute("aria-valuemax")),
      text: el.getAttribute("aria-valuetext") ?? "",
    }));
    expect(values.now).toBeGreaterThanOrEqual(values.min);
    expect(values.now).toBeLessThanOrEqual(values.max);
    expect(values.text).toMatch(/交付\s*\d+，目标\s*\d+/);
  }
  for (const selector of ["textarea", "input"]) {
    const fields = detail.locator(selector);
    await expect(fields.first()).toBeVisible();
    for (const field of await fields.all())
      await expect(field).toHaveAccessibleName(/\S/);
  }
}

async function verify(color, theme) {
  const page = await browser.newPage({
    offline: true,
    reducedMotion: "reduce",
    viewport: desktop,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.addInitScript(
    ({ color, theme }) => {
      localStorage.setItem("matchreel-color", color);
      localStorage.setItem("ink-theme", theme === "simple" ? "simple" : "game");
    },
    { color, theme },
  );
  await page.goto(url);
  await expect(page.locator("html")).toHaveAttribute("data-color", color);
  const shell = page.locator(`.shell.${theme}`);
  const home = shell.locator(".coopCard");
  await expect(
    home.locator(".coopCardStats .coopCardItem .coopCardLabel img"),
  ).toHaveCount(5);
  await expect(home.locator(".coopLatestBar")).toHaveAccessibleName(
    /通关.*危险度.*金蛋/,
  );
  const decoration = await home.evaluate((card) => ({
    stripe: getComputedStyle(card, "::before").height === "4px",
    grain: getComputedStyle(
      card.querySelector(".coopCardItem"),
    ).backgroundImage.includes("url("),
    wedge:
      getComputedStyle(card.querySelector(".coopCardItem"), "::after")
        .borderBottomWidth !== "0px",
  }));
  expect(decoration).toEqual({
    stripe: theme === "ink-mode",
    grain: theme === "ink-mode" && color === "light",
    wedge: theme === "ink-mode",
  });
  await contrast(home, [".coopCardItem", ".coopLatestBar"]);
  await home.getByRole("button", { name: "查看打工记录" }).click();

  const board = shell.locator(".coopView section.panel.coopBoard");
  await expect(
    board.getByRole("navigation", { name: "打工记录分页" }),
  ).toBeVisible();
  await expect(board.locator(".coopFilters input")).toHaveAccessibleName(/\S/);
  const firstStage = board.locator(".coopStageCard").first();
  await firstStage.click();
  await expect(firstStage).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(firstStage).toBeFocused();
  const focusCheck = await firstStage.evaluate((el) => {
    const ctx = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    function rgba(value) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    }
    function lum(rgb) {
      const [r, g, b] = rgb.map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    const boardEl = el.closest(".coopBoard");
    const outlineStyle = getComputedStyle(el);
    const boardBg = getComputedStyle(boardEl).backgroundColor;
    const fg = rgba(outlineStyle.outlineColor);
    const bg = rgba(boardBg);
    const a = lum(fg);
    const b = lum(bg);
    return {
      width: parseFloat(outlineStyle.outlineWidth),
      ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
    };
  });
  expect(focusCheck.width).toBeGreaterThanOrEqual(2);
  expect(focusCheck.ratio).toBeGreaterThanOrEqual(3);
  await firstStage.click();
  await expect(firstStage).toHaveAttribute("aria-pressed", "false");
  await expect(board.locator(".coopList > .coopRow")).toHaveCount(12);
  await checkRows(board);
  await page.mouse.move(0, 0);
  await contrast(board, [
    ".coopBoardHead",
    ".coopGradeBadge",
    ".coopStatCard",
    ".coopStatCard strong",
    ".coopStageCard",
    '.coopSeg button[aria-pressed="true"]',
    '.coopSeg button[aria-pressed="false"]',
    ".coopRowMain .coopStatus",
    ".coopRowMain",
    ".coopRowMetrics",
  ]);
  await fits(page);

  const shifts = board.locator(".coopRowOpen");
  const failureIndex = (await shifts.allTextContents()).findIndex((text) =>
    text.includes("失败"),
  );
  expect(failureIndex).toBeGreaterThan(0);
  const trigger = shifts.first();
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("dialog.sheet[open]");
  const detail = dialog.locator(".coopDetailBody");
  await expect(detail.locator(".coopExKing")).toBeVisible();
  await checkTables(detail, theme);
  const detailGroups = [
    ".coopJobHero",
    ".coopHeroStatus",
    ".coopMetrics",
    ".coopWaveTable tbody",
    ".coopCrewTable tbody",
    ".coopCrewTable tr.mine",
    ".coopMeTag",
    ".coopBossGrid > .coopBossCard",
    ".coopBossRatio",
  ];
  await contrast(detail, [...detailGroups, ".coopExKing", ".coopEventTag"]);
  await fits(page, true);
  const title = dialog.locator("h2");
  const first = await title.innerText();
  const next = detail.getByRole("button", { name: "下一班" });
  const prev = detail.getByRole("button", { name: "上一班" });
  await next.press("Enter");
  await expect(title).not.toHaveText(first);
  await prev.press("Enter");
  await expect(title).toHaveText(first);
  for (let i = 0; i < failureIndex; i++) {
    const before = await title.innerText();
    await next.press("Enter");
    await expect(title).not.toHaveText(before);
  }
  await expect(detail.locator(".coopFailReason")).toBeVisible();
  await expect(detail.locator(".coopFailReason")).toContainText(
    /全员阵亡|金蛋不足/,
  );
  await expect(detail.locator(".coopExKing")).toHaveCount(0);
  await contrast(detail, [...detailGroups, ".coopFailReason"]);
  await fits(page, true);

  await page.emulateMedia({ forcedColors: "active" });
  await outlined(detail.locator('.coopWaveBar[role="progressbar"]'));
  await outlined(detail.locator(".coopBossBar"));
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await outlined(board.locator(".coopStageBar"));
  await outlined(board.locator('.coopSeg button[aria-pressed="true"]'));
  await page.emulateMedia({ forcedColors: "none" });

  await page
    .locator(".rail")
    .getByRole("button", { name: "复盘", exact: true })
    .click();
  await expect(shell.locator(".coopNoteItem").first()).toBeVisible();
  await contrast(shell, [".coopNoteItem", ".coopNoteItem .noteTags span"]);
  expect(errors).toEqual([]);
  await page.close();
  console.log(
    `PASS ${color} / ${theme} · 对比度、读屏、键盘、五档宽度、强制颜色`,
  );
}

try {
  for (const theme of ["ink-mode", "simple"]) {
    for (const color of ["dark", "light"]) {
      console.log(`Checking ${color} / ${theme}`);
      await verify(color, theme);
    }
  }
} finally {
  await browser.close();
}

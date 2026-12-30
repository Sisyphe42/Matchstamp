import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const url = pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
});
const desktop = { width: 1440, height: 960 };
const widths = [320, 360, 480, 600, 768, 1100, 1280, 1440];
const FORBIDDEN_TERMS =
  /漂浮巨轮|生筋子学院|常规打工|爆弹|潜鱼|高塔(?!鱼)|金蛋|红蛋|搬运车|巨大龙卷风|全员阵亡|最近一班/;

async function contrast(scope, selectors) {
  const failures = await scope.evaluate((root, groups) => {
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
          if (style.position === "absolute" && parseFloat(style.width) <= 2)
            continue;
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
    ? "html, dialog[open], .sheetBody, .coopDetailBody, .coopPay, .coopEquation, .coopWaveTable, .coopCrewTable, .pcBody, .coopWeapons, .coopGear"
    : "html, .coopRowOpen, .coopFilters, .coopRowStageInfo";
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
    if (!detail) {
      if (width === 1280) {
        const centers = await page.locator(".coopRowOpen").first().evaluate(
          (row) => [...row.children].map((el) => {
            const box = el.getBoundingClientRect();
            return box.y + box.height / 2;
          }),
        );
        expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1);
      }
      const invalid = await page
        .locator(".coopWeaponRack")
        .evaluateAll((racks) =>
          racks.flatMap((rack, index) => {
            const row = rack.closest(".coopRowOpen").getBoundingClientRect();
            const slots = [...rack.children].map((el) =>
              el.getBoundingClientRect(),
            );
            return slots.some(
              (s) =>
                !s.width ||
                s.width !== s.height ||
                s.top !== slots[0].top ||
                s.left < row.left ||
                s.right > row.right,
            )
              ? [index + 1]
              : [];
          }),
        );
      expect(invalid, `${width}px 武器槽变形、换行或越界的行号`).toEqual([]);
    }
  }
  await page.setViewportSize(desktop);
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

async function checkListAlignment(board) {
  const issues = await board.evaluate((root) => {
    const out = [];
    const spanOf = (values) =>
      values.length ? Math.max(...values) - Math.min(...values) : 0;

    const stageBars = [
      ...root.querySelectorAll(".coopStageCard .coopStageBar"),
    ].map((el) => Math.round(el.getBoundingClientRect().top * 10) / 10);
    if (stageBars.length === 6 && spanOf(stageBars) > 1.2) {
      out.push(`stageBar tops drift: ${spanOf(stageBars).toFixed(2)}px`);
    }

    const rows = [
      ...root.querySelectorAll(".coopList > .coopRow .coopRowOpen"),
    ];
    const cols = [
      ".coopRowStatus",
      ".coopRowStageCol",
      ".coopRowGrade",
      ".coopWeaponRack",
      ".coopRowHazard",
      ".coopRowEggPod",
      ".coopRowMetaEnd",
    ];
    for (const sel of cols) {
      const rects = rows
        .map((r) => r.querySelector(sel)?.getBoundingClientRect())
        .filter(Boolean);
      const leftDrift = spanOf(rects.map((r) => r.left));
      const widthDrift = spanOf(rects.map((r) => r.width));
      if (leftDrift > 1.2 || widthDrift > 1.2) {
        out.push(
          `${sel} drift left=${leftDrift.toFixed(2)}px width=${widthDrift.toFixed(2)}px`,
        );
      }
    }
    return out;
  });
  expect(issues, "列表列对齐").toEqual([]);
}

async function checkDetailAlignment(detail) {
  const issues = await detail.evaluate((root) => {
    const problems = [];
    function aligned(selector, side = "left", min = 2) {
      const values = [...root.querySelectorAll(selector)].map(
        (element) => element.getBoundingClientRect()[side],
      );
      if (
        values.length < min ||
        Math.max(...values) - Math.min(...values) > 1.2
      )
        problems.push({ selector, side, values });
    }
    aligned(".coopWaveNum", "left", 4);
    aligned(".coopWaveRow .coopTideCell", "left", 4);
    aligned(".coopWaveRow .coopSpecialCell", "left", 4);
    aligned(".coopWaveRow .coopWaveResult", "right", 4);
    aligned(".coopWaveQuota", "right", 3);
    aligned(".coopWaveBar", "left", 3);
    aligned(".coopCrewTable .rosterPlayerName", "left", 4);
    aligned(".coopCrewTable .rosterWeaponCell", "left", 4);
    for (let i = 0; i < 5; i++)
      aligned(`.coopCrewTable .rosterNum-${i}`, "right", 4);
    for (const side of ["odd", "even"]) {
      aligned(`.coopBossCard:nth-child(${side}) .coopBossBar`, "left");
      aligned(`.coopBossCard:nth-child(${side}) .coopBossCount`, "right");
      aligned(`.coopBossCard:nth-child(${side}) .coopPersonal`, "right");
    }
    return problems;
  });
  expect(issues, "详情对齐").toEqual([]);
}

async function checkNoForbiddenTerms(scope, label) {
  const text = await scope.innerText();
  const hit = text.match(FORBIDDEN_TERMS);
  expect(hit, `${label} 出现非官方简称`).toBeNull();
}

async function checkRows(board) {
  const rows = board.locator(".coopList > .coopRow");
  await expect(rows).toHaveCount(12);
  await expect(board.locator(".coopFilterLabel")).toHaveText(["规则", "结果"]);
  await expect(rows.locator(".coopOutcomeArt small")).toHaveText(["W3", "W3", "W2"]);
  await expect(rows.locator(".coopRowStatus.fail").first()).toContainText("WAVE 3 失败");
  await expect(
    rows.first().locator(".coopWeaponSlot:nth-child(4):empty"),
  ).toBeVisible();
  await expect(rows.locator(".coopWeaponSlot:nth-child(5)")).toHaveCount(2);
  const names = new Set();
  for (const row of await rows.all()) {
    const open = row.locator(".coopRowOpen");
    await expect(open).toHaveAccessibleName(/金鲑鱼卵/);
    await expect(open).toHaveAccessibleName(/鲑鱼卵/);
    const stage = (await open.locator(".coopStageName").innerText()).trim();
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
  await expect(board.locator(".coopSummary .coopScales")).toHaveCount(0);
  await expect(board.locator(".coopSummary > .coopStatCard")).toHaveCount(6);
  await expect(board.locator(".coopSummary")).toContainText("鳞片");
  await expect(
    board.locator(".coopSummary .coopStatCard:last-child strong"),
  ).toHaveText("—");
  await expect(failed).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(3);
  await expect(count).not.toHaveText(initial);
  await expect(count).toContainText(/\b3\b/);
  await board.getByRole("button", { name: "重置筛选" }).click();
  await expect(count).toHaveText(initial);
  await expect(rows).toHaveCount(12);
}

async function checkCrewDividers(detail, narrow = false) {
  const rows = detail.locator(".coopCrewTable tbody tr + tr");
  const edges = narrow ? rows : rows.locator("td");
  const borders = await edges.evaluateAll((items) =>
    items.map((el) => getComputedStyle(el).borderTop),
  );
  expect(new Set(borders).size).toBe(1);
  expect(borders[0]).toMatch(/^1px dashed/);
}

async function checkDetailStructure(detail, theme) {
  await expect(detail.locator(".coopEquation .richItem")).toHaveText([
    "打工分数131",
    "×评价倍率2.69",
    "+通关奖励100",
    "=获得点数452p",
  ]);
  const counts = detail.locator(".coopBossCount").first();
  await expect(counts).toHaveText("全队击倒 2(我击倒 1)/出现 3");
  if (theme === "ink-mode") {
    await expect(detail.locator(".coopGrade strong")).toHaveCSS(
      "font-family",
      /Splatoon CN/,
    );
    await checkCrewDividers(detail);
  }
  const mine = detail.locator(".coopCrewTable tr.mine");
  await expect(mine.locator(".rosterMeTag")).toHaveText("我");
  await expect(
    mine.locator(".coopCrewKit .inlineWeapon").first(),
  ).toBeVisible();
  await expect(detail.locator(".coopScore .scoreLinks button")).toBeVisible();
  await expect(detail.locator(".coopExtra .coopWaveBar")).toHaveCount(0);
  await expect(detail.locator(".coopExtra .coopScaleItem")).toHaveCount(3);
  if (theme === "simple") {
    await expect(detail.locator(".coopPay")).toHaveCSS(
      "background-image",
      "none",
    );
    await expect(detail.locator(".coopPay")).toHaveCSS("box-shadow", "none");
    await expect(detail.locator(".matchMeta .outcome")).toHaveCSS(
      "transform",
      "none",
    );
    await expect(detail.locator(".coopTeamEggs")).toHaveCSS(
      "text-shadow",
      "none",
    );
  }

  const bars = detail.locator(".coopWaveBar");
  await expect(bars.first()).toBeVisible();
  const tracks = await bars.evaluateAll((elements) =>
    elements.map((bar) => ({
      max: Number(bar.getAttribute("aria-valuemax")),
      width: bar.querySelector("i").style.width,
      target: bar.querySelector(".coopQuotaMark").style.left,
    })),
  );
  expect(new Set(tracks.map((t) => t.max)).size).toBe(1);
  expect(new Set(tracks.map((t) => t.width)).size).toBeGreaterThan(1);
  expect(new Set(tracks.map((t) => t.target)).size).toBeGreaterThan(1);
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
    expect(values.text).toMatch(/交付\s*\d+，目标配额\s*\d+/);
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
  await expect(home.locator(".coopLatestBar")).toHaveAccessibleName(
    /通关.*危险度.*金鲑鱼卵/,
  );
  await checkNoForbiddenTerms(home, `${color}/${theme} 首页打工卡`);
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
  await checkNoForbiddenTerms(board, `${color}/${theme} 列表`);
  await checkListAlignment(board);
  const grade = board.getByRole("progressbar", { name: "打工评价" });
  await expect(grade).toHaveAttribute("aria-valuetext", "传说 260");
  await expect(grade).toHaveAttribute("aria-valuenow", "99");
  await expect(grade.locator(".coopGradeLiquid")).toBeVisible();
  const photos = board.locator(".coopStageBanner img");
  await expect(photos.first()).toBeVisible();
  expect(
    await photos.evaluateAll((imgs) =>
      imgs.every((img) => {
        const rect = img.getBoundingClientRect();
        const card = img.closest("button");
        return (
          Math.abs(card.clientHeight - rect.height) < 2 &&
          Math.abs(card.clientWidth - rect.width) < 2 &&
          getComputedStyle(img).objectFit === "cover"
        );
      }),
    ),
  ).toBe(true);
  const rules = board.getByRole("group", { name: "规则筛选" });
  for (const name of ["随机 ×1", "随机 ×4", "熊先生印章武器"]) {
    await rules.getByRole("button", { name }).click();
    await expect(board.locator(".coopRow")).toHaveCount(1);
    await expect(board.locator(".coopRow .coopRuleTag")).toHaveText(name);
    const marks = board.locator(".coopRow .randomWeaponMark");
    await expect(marks).toHaveCount(1);
    await expect(board.locator(".coopRow .randomWeaponMark.gold")).toHaveCount(name === "熊先生印章武器" ? 1 : 0);
  }
  await rules.getByRole("button", { name: "全部" }).click();
  if (color === "light") {
    const colors = await board.evaluate((el) => {
      const rgb = (color) => color.match(/\d+/g).slice(0, 3).map(Number);
      const background = (selector) => rgb(getComputedStyle(el.querySelector(selector)).backgroundColor);
      return {
        slots: background(".coopWeaponSlot"),
        eggs: background(".coopRowEggPod"),
        arrow: rgb(getComputedStyle(el.querySelector(".gradeDeltaArrow.up path")).fill),
      };
    });
    expect(Math.min(...colors.slots, ...colors.eggs)).toBeGreaterThan(150);
    expect(Math.max(...colors.arrow)).toBeLessThan(130);
  }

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
    const fg = rgba(outlineStyle.outlineColor);
    const bg = rgba(getComputedStyle(boardEl).backgroundColor);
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
    ".coopStageBody",
    '.coopSeg button[aria-pressed="true"]',
    '.coopSeg button[aria-pressed="false"]',
    ".coopRowStatus",
    ".coopRowStageInfo",
    ".coopRowGrade",
    ".coopRowHazard",
    ".coopRowEggPod",
    ".coopRowMetaEnd",
  ]);
  await fits(page);

  await expect(board.locator(".hazardMaxIcon")).toHaveCount(0);
  const shifts = board.locator(".coopRowOpen");
  const trio = shifts.filter({ hasText: "头目联合" }).first();
  await expect(trio.locator(".coopScaleItem")).toHaveCount(2);
  await expect(trio.locator('[title="金鳞片"]')).toHaveCount(0);
  await trio.click();
  const trioDetail = page.locator("dialog.sheet[open] .coopDetailBody");
  await expect(trioDetail.locator(".coopScaleItem")).toHaveCount(2);
  await expect(trioDetail.locator(".coopKingName")).toHaveCount(1);
  await expect(trioDetail.locator('[title="金鳞片"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  const contest = shifts.filter({ hasText: "团队打工竞赛" }).first();
  await contest.click();
  const contestDetail = page.locator("dialog.sheet[open] .coopDetailBody");
  await expect(contestDetail.locator(".coopWaveRow")).toHaveCount(5);
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: desktop.height });
    const layout = await contestDetail.evaluate((el) => {
      const kits = [...el.querySelectorAll(".coopCrewKit")];
      return kits.map((kit) => {
        const centers = [...kit.children].map((item) => {
          const r = item.getBoundingClientRect();
          return r.top + r.height / 2;
        });
        return [
          centers.length,
          Math.max(...centers) - Math.min(...centers) < 1.2,
          kit.scrollWidth <= kit.clientWidth + 1,
        ];
      });
    });
    expect(layout, `${width}px 五波武器和特殊武器对齐`).toEqual(
      Array(4).fill([6, true, true]),
    );
  }
  await contestDetail.locator(".rosterPlayerBtn").first().click();
  const weapons = page.locator("dialog.playerCardDialog[open] .coopWeapons");
  await expect(weapons.locator(".pcGearPieceName")).toHaveCount(5);
  await expect(weapons).toContainText("WAVE 5");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const failureIndex = (await shifts.allTextContents()).findIndex(
    (text) => text.includes("Failure") || text.includes("失败"),
  );
  expect(failureIndex).toBeGreaterThan(0);
  const trigger = shifts.first();
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("dialog.sheet[open]");
  const detail = dialog.locator(".coopDetailBody");
  await expect(detail.locator(".coopKingName")).toBeVisible();
  await checkNoForbiddenTerms(detail, `${color}/${theme} 详情`);
  await checkDetailStructure(detail, theme);
  await checkDetailAlignment(detail);

  // Clicking a crew member opens PlayerCardModal with Slopsuit, Escape restores focus cleanly
  const firstCrewBtn = detail.locator(".rosterPlayerBtn").first();
  await firstCrewBtn.press("Enter");
  const cardDlg = page.locator("dialog.playerCardDialog[open]");
  await expect(cardDlg).toBeVisible();
  await expect(cardDlg).toContainText("打工连身工作服");
  await expect(cardDlg.locator(".pcBannerImg")).toBeVisible();
  await expect(cardDlg.locator(".pcNplBadge")).toHaveCount(3);
  await expect(cardDlg.locator(".coopWeapons .pcGearPieceName")).toHaveCount(3);
  await expect(cardDlg.locator(".coopGear")).toContainText("特殊武器");
  await expect(cardDlg.locator(".coopPlayerStats")).toContainText("巨大鲑鱼");
  await contrast(cardDlg, [
    ".pcSectionTitle",
    ".coopWeapons",
    ".coopGear",
    ".coopPlayerStats",
  ]);
  await fits(page, true);
  await page.setViewportSize({ width: 360, height: 800 });
  for (const name of await cardDlg
    .locator(".coopWeapons .pcGearPieceName")
    .all()) {
    const box = await name.boundingBox();
    expect(box.width).toBeGreaterThan(40);
    expect(box.height).toBeLessThan(56);
  }
  await page.setViewportSize(desktop);
  await page.keyboard.press("Escape");
  await expect(cardDlg).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(firstCrewBtn).toBeFocused();

  const detailGroups = [
    ".matchMeta",
    ".coopTeamEggs",
    ".coopLoadout",
    ".coopPay",
    ".coopWaveTable",
    ".coopCrewTable tbody tr:not(.mine)",
    ".coopCrewTable tr.mine",
    ".rosterMeTag",
    ".coopBossCard",
    ".coopExtra",
  ];
  await contrast(detail, detailGroups);
  await fits(page, true);

  await expect(dialog).toHaveAccessibleName("打工详情");
  const title = detail.locator(".scoreLinks button b");
  const first = await title.innerText();
  const next = detail.getByRole("button", { name: "下一个打工" });
  const prev = detail.getByRole("button", { name: "上一个打工" });
  await next.press("Enter");
  await expect(title).not.toHaveText(first);
  await prev.press("Enter");
  await expect(title).toHaveText(first);
  const note = detail.getByLabel("复盘笔记内容");
  const original = await note.inputValue();
  await note.fill("未保存的试写");
  page.once("dialog", (prompt) => prompt.dismiss());
  await page.keyboard.press("Escape");
  await expect(note).toBeVisible();
  await expect(note).toHaveValue("未保存的试写");
  await note.fill(original);
  for (let i = 0; i < failureIndex; i++) {
    const before = await title.innerText();
    await next.press("Enter");
    await expect(title).not.toHaveText(before);
  }
  await expect(detail.locator(".coopFailReason")).toBeVisible();
  await expect(detail.locator(".coopFailReason")).toContainText(
    /全军覆没|时间到/,
  );
  await expect(detail.locator(".coopKingName")).toHaveCount(0);
  await expect(detail.locator(".coopScales")).toHaveCount(0);
  await contrast(detail, [".matchMeta", ".coopFailReason"]);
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
    `PASS ${color} / ${theme} · 官方译名、列对齐、工作服名牌、对比度、${widths.length} 档宽度、强制颜色`,
  );
}

async function checkImportedShifts() {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(6000);
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const samples = [
    {
      stage: "新卷堡",
      clear_waves: 0,
      king_smell: 0,
      title_after: { name: { zh_CN: "达人" } },
      title_exp_after: 40,
      danger_rate: 333,
      players: [{ name: "队友" }, { name: "本人", me: true }, { name: "队友二" }],
      job_point: 0,
      job_rate: 2.15,
      job_score: 0,
      job_bonus: 0,
      bosses: [
        { name: "炸弹鱼", appearances: 2, defeated: 1, defeated_by_me: 0 },
      ],
    },
    {
      stage: "鲑坝",
      eggstra_work: true,
      clear_waves: 4,
      king_smell: 5,
      job_point: 215,
      job_rate: 2.15,
      bosses: [{ name: "炸弹鱼", appearances: 2, defeated: 1 }],
    },
    { stage: "漂浮落难船", clear_waves: null, fail_reason: "wipe_out" },
  ].map((shift, id) => ({ ...shift, id: id + 1, user: { id: 1 } }));
  await page.goto(url);
  await button("退出演示").click();
  await button("对局").click();
  await button("打工").click();
  await expect(page.locator(".coopSummary .coopStatCard")).toHaveCount(6);
  await expect(page.locator(".coopFilters")).toBeHidden();
  await expect(page.getByText("还没有打工记录")).toBeVisible();
  await button("导入打工记录").click();
  await page.locator("dialog.dt-importer input[type=file]").setInputFiles({
    name: "shifts.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(samples)),
  });
  await button("确认导入").click();
  await button("对局").click();
  await button("打工 3").click();
  const board = page.locator(".coopBoard");
  const meter = board.getByRole("progressbar", { name: "打工评价" });
  await expect(meter).toHaveAttribute("aria-valuenow", "40");
  const fraction = await meter.evaluate(
    (el) => el.firstElementChild.clientWidth / el.clientWidth,
  );
  expect(fraction).toBeCloseTo(40 / 99, 1);
  const filters = page.getByLabel("搜索打工记录");
  await filters.fill("未匹配到任何场次");
  await expect(board.locator(".coopSummary .coopStatCard strong")).toHaveText([
    "0",
    "—",
    "—",
    "—",
    "—",
    "—",
  ]);
  await filters.fill("");
  const shift = (stage) =>
    page.locator(".coopRowOpen").filter({ hasText: stage });
  const pay = page.locator(".coopPay");
  for (const width of [1280, 1330, 1440]) {
    await page.setViewportSize({ width, height: desktop.height });
    const overflow = await shift("新卷堡")
      .locator(".coopRowHazard.isMax")
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow, `${width}px 危险度越界`).toBeLessThanOrEqual(1);
  }
  await expect(shift("新卷堡").locator(".coopOutcomeArt small")).toHaveText(
    "W1",
  );
  await shift("新卷堡").click();
  await expect(pay).toContainText("头目槽0/5");
  await expect(pay.locator(".coopOperator")).toHaveText(["×", "+", "="]);
  await expect(page.locator(".coopPersonal b")).toHaveText("0");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: desktop.height });
    await checkCrewDividers(page, width === 390);
  }
  await page.setViewportSize(desktop);
  await page.keyboard.press("Escape");
  await expect(shift("鲑坝").locator(".coopOutcomeArt small")).toHaveText("W5");
  await shift("鲑坝").click();
  await expect(pay).toContainText("头目槽5/5");
  await expect(pay).toContainText("获得点数215p");
  await expect(pay.locator(".coopOperator")).toHaveCount(0);
  await expect(page.locator(".coopBossCount")).toHaveText("全队击倒 1/出现 2");
  await page.keyboard.press("Escape");
  await expect(shift("漂浮落难船").locator(".coopOutcomeArt")).toHaveText(
    "Failure",
  );
  await page.close();
}

try {
  await checkImportedShifts();
  for (const theme of ["ink-mode", "simple"]) {
    for (const color of ["dark", "light"]) {
      console.log(`Checking ${color} / ${theme}`);
      await verify(color, theme);
    }
  }
} finally {
  await browser.close();
}

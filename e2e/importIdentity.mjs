// Run against an offline build with synthetic records.
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const player = { name: "章鱼", number: "0123", me: true };
const battle = {
  id: 1,
  user: { id: 101 },
  result: "win",
  rule: { key: "area" },
  lobby: { key: "bankara_open" },
  our_team_members: [{ name: "队友" }, player],
  their_team_members: [],
};
const shift = {
  id: 2,
  user: { id: 202 },
  clear_waves: 3,
  danger_rate: 180,
  stage: "新卷堡",
  players: [
    {
      name: "小墨",
      number: 9988,
      me: true,
      splashtag_title: "Legendary Salmon Runner",
    },
  ],
  shift: { weapons: Array(4).fill("Random (Rare)") },
};
const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "msedge" }));
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.setDefaultTimeout(6000);
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const importer = page.locator("dialog.dt-importer");
  const alert = page.getByRole("alertdialog");
  const file = (row) => ({
    name: "sample.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify([row])),
  });
  const upload = (row) =>
    importer.locator("input[type=file]").setInputFiles(file(row));
  await page.goto(
    pathToFileURL(resolve(process.argv[2] ?? "dist/index.html")).href,
  );
  await button("退出演示").click();
  await button("导入").click();
  await upload(battle);
  const rename = importer.getByRole("checkbox", { name: /章鱼#0123/ });
  await expect(rename).not.toBeChecked();
  await rename.check();
  await button("取消").click();
  await expect(button("切换档案 我的档案")).toBeVisible();
  await button("导入").click();
  await upload(battle);
  await expect(rename).not.toBeChecked();
  await rename.check();
  await button("确认导入").click();
  await expect(button("切换档案 章鱼#0123")).toBeVisible();
  await button("导入").click();
  await upload(shift);
  await expect(alert).toHaveAccessibleName(/账号与当前档案不一致/);
  await expect(alert).toContainText("章鱼#0123");
  await expect(alert).toContainText("小墨#9988");
  await expect(button("取消导入")).toBeFocused();
  await page.setViewportSize({ width: 360, height: 740 });
  expect(
    await alert.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth &&
        el.getBoundingClientRect().right <= innerWidth,
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(alert).toHaveCount(0);
  await expect(importer).toBeVisible();
  await expect(importer.locator(".dt-save")).toHaveCount(0);
  await upload(shift);
  await button("继续核对").click();
  await expect(importer.locator(".dt-identity-warning")).toContainText(
    "合并统计",
  );
  await expect(importer.locator(".dt-rename")).toHaveCount(0);
  await expect(button("强行导入")).toBeEnabled();
  const chooser = page.waitForEvent("filechooser");
  await button("更换文件").click();
  await (await chooser).setFiles(file(shift));
  await expect(alert).toBeVisible();
  await button("继续核对").click();
  await button("强行导入").click();
  await expect(importer).toHaveCount(0);
  await expect(page.getByText(/已导入 1 条打工记录/).first()).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.reload();
  await expect(button("切换档案 章鱼#0123")).toBeVisible();
  await button("导入").click();
  await upload(shift);
  await expect(button("确认导入")).toBeDisabled();
  await expect(alert).toHaveCount(0);
  await button("取消").click();
  await button("对局").click();
  await button("打工 1").click();
  await button("熊先生印章武器").click();
  await expect(page.locator(".coopRow")).toHaveCount(1);
  await page.locator(".coopRowOpen").click();
  await expect(
    page.locator(".coopSupplied .randomWeaponMark.gold"),
  ).toHaveCount(4);
  await page.locator(".coopCrewTable .mine").click();
  await expect(page.locator(".pcBannerTitle")).toHaveText("传说的鲑鱼跑爱好者");
  expect(errors).toEqual([]);
  console.log(
    "PASS 首次改名、取消、异账号复核与强行导入、重选文件、持久化及稀有轮换",
  );
} finally {
  await browser.close();
}

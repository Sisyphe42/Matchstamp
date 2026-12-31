import { expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { battle, webPage } from "./webImport.mjs";
import { webNavigation } from "./webNavigation.mjs";

const sendou = "example-sendou-read";
const stat = "example-stat-key";
const password = "example unlock password";
const id = "11111111-1111-4111-8111-111111111111";

async function inspectStorage(page) {
  return page.evaluate(
    async (secrets) => {
      const serialized = [
        JSON.stringify(localStorage),
        JSON.stringify(sessionStorage),
      ];
      let count = 0;
      for (const { name } of await indexedDB.databases()) {
        const open = indexedDB.open(name);
        const db = await new Promise((resolve, reject) => {
          open.onsuccess = () => resolve(open.result);
          open.onerror = reject;
        });
        try {
          for (const key of db.objectStoreNames) {
            const store = db.transaction(key).objectStore(key);
            const read = (request) =>
              new Promise((resolve, reject) => {
                request.onsuccess = () => resolve(request.result);
                request.onerror = reject;
              });
            const [keys, values] = await Promise.all([
              read(store.getAllKeys()),
              read(store.getAll()),
            ]);
            serialized.push(JSON.stringify(keys), JSON.stringify(values));
            if (name === "matchstamp-community") {
              count += values.length;
              for (const value of values) {
                if (!(value.ciphertext instanceof ArrayBuffer))
                  throw Error("missing ciphertext");
                serialized.push(new TextDecoder().decode(value.ciphertext));
              }
            }
          }
        } finally {
          db.close();
        }
      }
      return {
        count,
        plain: serialized.some((s) =>
          secrets.some((secret) => s.includes(secret)),
        ),
      };
    },
    [sendou, stat, password],
  );
}

export async function checkWebCredentials(browser, hosted) {
  const errors = [],
    requests = [];
  const page = await webPage(
    browser,
    hosted,
    async (route, req, url) => {
      const headers = await req.allHeaders();
      const body = req.postData();
      const auth = headers.authorization;
      const kind = headers["x-matchstamp-kind"];
      if (
        headers.cookie ||
        headers.referer ||
        headers["x-matchstamp-local-key"] ||
        body ||
        [stat, sendou, password].some((v) => req.url().includes(v)) ||
        JSON.stringify(headers).includes(password)
      )
        errors.push("unexpected request data");
      const path = url.pathname + url.search;
      const reply = (json, status = 200) =>
        route.fulfill({
          json,
          status,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      requests.push([req.method(), url.host, path, kind]);
      if (
        req.method() === "GET" &&
        url.host === "sendou.ink" &&
        auth === "Bearer " + sendou &&
        !kind
      ) {
        if (path === "/api/user/42") return reply({ id: 42, name: "测试选手" });
        if (path === "/api/user/43") return reply({ message: sendou }, 403);
        if (path === "/api/user/42/active-match")
          return reply({ lobby: "sendouq", matchId: 7 });
        if (path === "/api/sendouq/match/7")
          return reply({
            teamAlpha: { id: 1, score: 2 },
            teamBravo: { id: 2, score: 1 },
            mapList: [],
          });
        if (path === "/api/tournament-match/8")
          return reply({ teamOne: null, teamTwo: null, mapList: null });
      }
      if (
        req.method() === "POST" &&
        url.origin === new URL(page.url()).origin &&
        path === "/api/stat-uploads" &&
        headers.origin === url.origin &&
        auth === "Bearer " + stat &&
        ["vs", "coop"].includes(kind)
      )
        return reply([id]);
      if (url.host === "stat.ink" && req.method() === "GET" && !auth && !kind) {
        if (path === "/@tester/salmon3.json?page=1") return reply([]);
        if (path === "/@tester/spl3/index.json?page=1")
          return reply([
            { ...battle, uuid: id },
            { ...battle, id: "other-match", uuid: "different-upload" },
          ]);
      }
      errors.push("unexpected credential route");
      return route.abort();
    },
    errors,
  );
  const modal = page.locator("dialog.dt-modal[open]");
  const button = (name, root = modal) =>
    root.getByRole("button", { name, exact: true }).first();
  const enter = async (site) => {
    await button("导入", page).click();
    await button(site).click();
  };
  const expectFit = async () => {
    expect(
      await modal
        .locator(".dt-body")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  };
  const save = async (name, value) => {
    await modal.getByLabel(name, { exact: true }).fill(value);
    await button("加密保存到此浏览器").click();
    await expect(modal).toContainText("自动清理");
    await modal.getByLabel("设置独立口令").fill(password);
    const repeat = modal.getByLabel("确认口令");
    await repeat.fill(password);
    await expectFit();
    await repeat.press("Enter");
    await expect(modal.getByText(/已解锁/)).toBeVisible();
    await expect(modal.locator("input[type=password]")).toHaveCount(0);
  };
  const unlock = async () => {
    await modal.getByLabel("解锁口令").fill(password);
    await button("解锁").click();
    await expect(button("锁定")).toBeVisible();
  };
  await page.setViewportSize({ width: 320, height: 760 });
  await enter("Sendou 查询");
  await modal.getByLabel("站内选手 ID").fill("42");
  await save("Sendou 读取令牌", sendou);
  expect(requests).toHaveLength(0);
  await button("查询").click();
  await expect(modal).toContainText("测试选手");
  await button("锁定").click();
  await expect(modal).not.toContainText("测试选手");
  await expectFit();
  await modal.getByLabel("解锁口令").fill("wrong example");
  await button("解锁").click();
  await expect(modal.getByRole("alert")).toContainText("无法解锁");
  expect(requests).toHaveLength(1);
  await unlock();
  await modal.getByLabel("查询类型").selectOption("active");
  await button("查询").click();
  await expect(modal).toContainText("选手 #42 · SendouQ #7");
  await modal.getByLabel("查询类型").selectOption("tournament");
  await modal.getByLabel("单场比赛 ID").fill("8");
  await button("查询").click();
  await expect(modal).toContainText("赛事对阵 #8");
  await button("stat.ink 同步").click();
  await expect(modal.locator("input[type=password]")).toHaveCount(0);
  await expect(modal).toContainText("经本站只读接口转给");
  await button("使用密钥核对").click();
  await save("stat.ink API 密钥", stat);
  expect(requests).toHaveLength(4);
  await button("检查密钥").click();
  await expect(modal).toContainText("密钥有效");
  expect(requests.at(-1).at(-1)).toBe("vs");
  await button("打工").click();
  await button("检查密钥").click();
  await expect(modal).toContainText("密钥有效");
  expect(requests.at(-1).at(-1)).toBe("coop");
  await button("改用公开列表").click();
  await modal.getByLabel("stat.ink 用户名").fill("tester");
  await modal.getByLabel("读取范围").selectOption("1");
  await button("同步预览").click();
  await expect.poll(() => requests.at(-1)[1]).toBe("stat.ink");
  await expect(button("同步预览")).toBeEnabled();
  await button("关闭").click();
  await page.setViewportSize({ width: 1280, height: 850 });
  expect(await inspectStorage(page)).toEqual({ count: 2, plain: false });
  await page.reload(webNavigation(hosted));
  await enter("stat.ink 同步");
  await expect(modal.locator("input[type=password]")).toHaveCount(0);
  await button("使用密钥核对").click();
  await expect(button("检查密钥")).toBeDisabled();
  await unlock();
  await modal.getByLabel("stat.ink 用户名").fill("tester");
  await button("检查密钥").click();
  await expect(modal).toContainText("密钥有效");
  await button("同步预览").click();
  await expect(modal).toContainText("近期上传匹配 1 / 1");
  await expect(modal).toContainText("新增 1");
  expect(requests.slice(-2).map((r) => r[2])).toEqual([
    "/api/stat-uploads",
    "/@tester/spl3/index.json?page=1",
  ]);
  await button("调整同步").click();
  await button("Sendou 查询").click();
  await unlock();
  await modal.getByLabel("站内选手 ID").fill("43");
  await button("查询").click();
  await expect(modal.getByRole("alert")).toContainText("请求被拒绝");
  await expect(modal).not.toContainText(sendou);
  await button("关闭").click();
  await button("资料与设置", page).click();
  const download = page.waitForEvent("download");
  await button("备份当前档案", page).click();
  const backup = await readFile(await (await download).path(), "utf8");
  for (const sensitive of [stat, sendou, password, "ciphertext", "测试选手"])
    expect(backup).not.toContain(sensitive);
  await enter("Sendou 查询");
  await button("删除凭证").click();
  await expect(modal.getByLabel("Sendou 读取令牌")).toHaveValue("");
  await button("关闭").click();
  expect(await inspectStorage(page)).toEqual({ count: 1, plain: false });
  await page.evaluate(async () => {
    const open = indexedDB.open("matchstamp-community");
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = reject;
    });
    const tx = db.transaction("credentials", "readwrite");
    const store = tx.objectStore("credentials");
    const request = store.openCursor();
    request.onsuccess = () => {
      const { key: [profile], value } = request.result;
      store.put(value, [profile, "custom-source"]);
      store.put(value, ["separate-profile", "custom-source"]);
    };
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = reject;
    });
    db.close();
  });
  expect(await inspectStorage(page)).toEqual({ count: 3, plain: false });
  await page.locator(".profile").click();
  await button("创建档案", page).click();
  await expect(page.locator(".profile")).toContainText("第二个档案");
  await enter("stat.ink 同步");
  await button("使用密钥核对").click();
  await expect(modal.getByLabel("stat.ink API 密钥")).toHaveValue("");
  await button("关闭").click();
  await page.locator(".profile").click();
  await page
    .getByRole("dialog", { name: "本地档案" })
    .getByRole("button", { name: "删除", exact: true })
    .click();
  await expect
    .poll(() => inspectStorage(page))
    .toEqual({ count: 1, plain: false });
  await page.keyboard.press("Escape");
  await page.addInitScript(() => {
    let calls = 0;
    Object.defineProperties(navigator.storage, {
      persisted: { value: async () => false },
      persist: {
        value: async () => {
          if (++calls === 2)
            throw new DOMException("Unavailable", "SecurityError");
          return calls === 3;
        },
      },
    });
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, ...args) => {
      if (name === "matchstamp-community")
        throw new DOMException("Unavailable", "SecurityError");
      return open(name, ...args);
    };
  });
  await page.reload(webNavigation(hosted));
  await button("资料与设置", page).click();
  await button("软件设置", page).click();
  const limits = page.getByRole("region", { name: "网页版功能与限制" });
  await button("申请持久存储", limits).click();
  const result = page.getByRole("dialog", { name: "持久存储" });
  await expect(result).toContainText("未批准");
  await button("知道了", result).click();
  await button("申请持久存储", limits).click();
  await expect(result).toContainText("申请失败");
  await page.keyboard.press("Escape");
  await button("申请持久存储", limits).click();
  await expect(result).toContainText("已启用持久存储");
  await button("知道了", result).click();
  await expect(limits).toContainText("已启用持久存储");
  await expect(button("申请持久存储", limits)).toHaveCount(0);
  await enter("Sendou 查询");
  await expect(modal).toContainText("只能临时使用");
  await modal.getByLabel("Sendou 读取令牌").fill(sendou);
  await modal.getByLabel("站内选手 ID").fill("42");
  await button("查询").click();
  await expect(modal).toContainText("测试选手");
  await button("关闭").click();
  await enter("Sendou 查询");
  await expect(modal.getByLabel("Sendou 读取令牌")).toHaveValue("");
  expect(errors).toEqual([]);
  await page.close();
  console.log("通过浏览器凭证保存、解锁、隔离、只读核对、备份排除和删除检查。");
}

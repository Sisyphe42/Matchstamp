import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { chromium, expect, type Page } from "@playwright/test";
import { backup, blank } from "../src/core";
import { backupV2, migrateVaultV1ToV2 } from "../src/host/vault/migrate";
import { storeKey, type Vault } from "../src/storage";
import { validateBackup } from "../src/validation";
import { readExport } from "./download";
import { desktop, waitForWorkspace } from "./test-host";

const work = await mkdtemp(join(tmpdir(), "matchstamp-migration-"));
process.env.MATCHSTAMP_AI_SETTINGS_DIR = work;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
const app = await desktop();
const errors: string[] = [];
const historical: Vault = JSON.parse(
  await readFile("tests/fixtures/vault-0.1.0.json", "utf8"),
);
const profile = historical.profiles[0];
const custom = {
  ...blank("长期档案"),
  id: "league",
  game: { id: "cards", name: "牌局", style: "tactics" as const },
};
const old: Vault = {
  current: custom.id,
  profiles: [profile, custom],
  rev: 8,
  commit: "before",
  lastProfiles: { cards: custom.id },
  plugins: {
    cards: {
      saved: {
        kit: {
          game: {},
          profiles: {},
          personal: { league: { read: true, state: "private" } },
        },
      },
    },
  },
  pluginState: { removedBuiltins: ["missing"] },
};

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).first();
}
async function home() {
  const context = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(20_000);
  await page.goto(app.origin);
  await expect(page.locator(".pluginSetup h1")).toHaveText("选择游戏");
  return page;
}
async function database(page: Page, seed?: unknown) {
  return page.evaluate(
    async ({ key, seed }) => {
      const { read } = {
        read<T>(req: IDBRequest<T>) {
          return new Promise<T>((ok, fail) => {
            req.onsuccess = () => ok(req.result);
            req.onerror = () => fail(req.error);
          });
        },
      };
      const db = await read(indexedDB.open("keyval-store"));
      const store = db
        .transaction("keyval", seed ? "readwrite" : "readonly")
        .objectStore("keyval");
      if (seed) await read(store.put(seed, key));
      const vault: Vault | undefined = await read(store.get(key));
      const keys = await read(store.getAllKeys());
      const copies = keys.filter((k) =>
        String(k).startsWith(key + ".before-migration."),
      );
      db.close();
      return { vault, copies };
    },
    { key: storeKey, seed },
  );
}

try {
  const legacyContext = await browser.newContext({ reducedMotion: "reduce" });
  const legacy = await legacyContext.newPage();
  const address = app.origin + "/previous";
  await legacy.route(address, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await legacy.goto(address);
  await legacy.evaluate(({ key, vault }) => new Promise<void>((done, fail) => {
    const request = indexedDB.open("keyval-store", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("keyval");
    request.onerror = () => fail(request.error);
    request.onsuccess = () => {
      const db = request.result;
      // Keep the v1 connection alive until the user closes this tab.
      Object.assign(window, { legacyConnection: db });
      const tx = db.transaction("keyval", "readwrite");
      tx.objectStore("keyval").put(vault, key);
      tx.oncomplete = () => done();
      tx.onabort = () => fail(tx.error);
    };
  }), { key: storeKey, vault: old });
  const waiting = await legacyContext.newPage();
  await waiting.goto(app.origin);
  await expect(waiting.getByRole("alert")).toContainText("请关闭其他运行旧版");
  await waiting.locator("#app-language").selectOption("en");
  await expect(waiting.getByRole("alert")).toContainText("Close other windows");
  await waiting.locator("#app-language").selectOption("zh-CN");
  await legacy.close();
  await button(waiting, "重新载入").click();
  await waitForWorkspace(waiting);
  const retried = await database(waiting);
  assert.equal(retried.vault?.rev, old.rev + 1);
  assert.deepEqual(retried.vault.profiles, old.profiles);
  assert.equal(retried.copies.length, old.profiles.length);
  await legacyContext.close();
  console.log("旧窗口占用数据库时提示关闭，重新载入后完整迁移一次。");

  const page = await home();
  await database(page, old);
  const other = await page.context().newPage();
  await Promise.all([page.reload(), other.goto(app.origin)]);
  for (const tab of [page, other]) {
    await waitForWorkspace(tab);
    await expect(tab.locator(".shell .profile")).toContainText(custom.name);
    await expect(tab.locator(".gameButton")).toHaveAttribute(
      "title",
      custom.game.name,
    );
  }
  const migrated = await database(page);
  assert.equal(migrated.vault?.schemaVersion, 2);
  assert.equal(migrated.vault.rev, old.rev + 1);
  assert.notEqual(migrated.vault.commit, old.commit);
  assert.deepEqual(migrated.vault.profiles, old.profiles);
  assert.deepEqual(migrated.vault.plugins, old.plugins);
  assert.deepEqual(migrated.vault.pluginState, old.pluginState);
  assert.equal(migrated.copies.length, 2);
  await other.close();
  await page.reload();
  await waitForWorkspace(page);
  await expect(page.locator(".profile")).toContainText(custom.name);
  assert.deepEqual(await database(page), migrated);
  await button(page, "资料与设置").click();
  const fileCopy = await readExport(
    button(page, "下载副本"),
    "Matchstamp-升级前-" + custom.id + ".json",
  );
  const json = fileCopy.toString("utf8");
  assert.deepEqual(validateBackup(json), custom);
  assert.doesNotMatch(json, /private|removedBuiltins/);
  page.once("dialog", (dialog) => dialog.accept());
  await button(page, "删除副本").click();
  await expect(button(page, "删除副本")).toBeDisabled();
  assert.equal((await database(page)).copies.length, 1);
  await page.reload();
  await waitForWorkspace(page);
  await expect(page.locator(".profile")).toContainText(custom.name);
  assert.deepEqual((await database(page)).vault?.profiles, old.profiles);
  await page.close();
  console.log(
    "两个窗口只迁移一次，保留当前档案和插件状态，副本可单独下载与清理。",
  );

  const cleanup = await home();
  const second = { ...custom, id: "second", name: "另一份档案" };
  await database(cleanup, { ...old, profiles: [custom, second] });
  await cleanup.reload();
  await button(cleanup, "资料与设置").click();
  await button(cleanup, "管理档案").click();
  cleanup.once("dialog", (dialog) => dialog.accept());
  await button(cleanup, "删除").click();
  await expect
    .poll(async () => (await database(cleanup)).copies.length)
    .toBe(1);
  const saved = await database(cleanup);
  assert.deepEqual(saved.vault?.profiles, [custom]);
  assert.equal(saved.copies[0], storeKey + ".before-migration." + custom.id);
  await cleanup.close();

  const writes = await home();
  const start: Vault = { ...old, schemaVersion: 2, profiles: [custom, second] };
  await database(writes, start);
  const bundle = await build({
    entryPoints: ["src/storage.ts"],
    bundle: true,
    globalName: "vaultTest",
    write: false,
    logLevel: "silent",
  });
  await writes.addScriptTag({ content: bundle.outputFiles[0].text });
  const report = await writes.evaluate(async (snapshot) => {
    const { Writer, storeKey } = (window as typeof window & {
      vaultTest: typeof import("../src/storage");
    }).vaultTest;
    const writer = new Writer();
    let parent: Vault = snapshot;
    const commits: number[] = [];
    const done: number[] = [];
    let reads = 0;
    const get = IDBObjectStore.prototype.get;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.get = function (...args) {
      if (args[0] === storeKey) reads++;
      return get.apply(this, args);
    };
    IDBObjectStore.prototype.put = function (...args) {
      if (args[1] === storeKey) {
        const rev = args[0].rev;
        const complete = this.transaction.oncomplete;
        this.transaction.oncomplete = function (event) {
          commits.push(rev);
          complete?.call(this, event);
        };
      }
      return put.apply(this, args);
    };
    const { save } = {
      save(combine: boolean) {
        return new Promise<void>((resolve, reject) => {
          const rev = parent.rev + 1;
          const next = { ...parent, rev, commit: crypto.randomUUID() };
          writer.enqueue(parent, next, () => {
            done.push(commits.at(-1) ?? -1);
            resolve();
          }, reject, combine);
          parent = next;
        });
      },
    };
    await Promise.all([save(true), save(true), save(false), save(true), save(true)]);
    IDBObjectStore.prototype.get = get;
    IDBObjectStore.prototype.put = put;
    return { commits, done, reads };
  }, start);
  assert.deepEqual(report, {
    commits: [10, 11, 13],
    done: [10, 10, 11, 13, 13],
    reads: 0,
  });
  assert.equal((await database(writes)).vault?.rev, 13);
  await writes.reload();
  await button(writes, "资料与设置").click();
  const rival = { ...start, rev: 13, commit: "other-tab" };
  await database(writes, rival);
  writes.once("dialog", (dialog) => dialog.accept("已过期"));
  await button(writes, "重命名").click();
  await expect(writes.getByRole("alert")).toContainText("另一窗口已保存更新");
  assert.deepEqual((await database(writes)).vault, rival);
  await writes.close();
  console.log("索引核对修订号，连续写入合并，单独确认与同修订冲突均受保护。");

  const stale = await home();
  await database(stale, { ...old, schemaVersion: 2 });
  await stale.reload();
  await button(stale, "资料与设置").click();
  const upgraded = { ...old, schemaVersion: 99 };
  await database(stale, upgraded);
  stale.once("dialog", (dialog) => dialog.accept("另一窗口修改后"));
  await button(stale, "重命名").click();
  await expect(stale.getByRole("alert")).toContainText("先更新软件");
  assert.deepEqual(await database(stale), { vault: upgraded, copies: [] });
  await stale.close();

  const full = await home();
  await database(full, old);
  await full.addInitScript((key) => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.transaction.db.name === "keyval-store" && args[1] === key)
        throw new DOMException("full", "QuotaExceededError");
      return put.apply(this, args);
    };
  }, storeKey);
  await full.reload();
  await expect(full.getByRole("alert")).toContainText("空间不足");
  assert.deepEqual(await database(full), { vault: old, copies: [] });
  await full.close();

  const future = await home();
  const newer = { ...old, schemaVersion: 99 };
  await database(future, newer);
  await future.reload();
  await expect(future.getByRole("alert")).toContainText("先更新软件");
  await expect(button(future, "检查更新")).toBeVisible();
  await expect(future.locator(".shell")).toHaveCount(0);
  assert.deepEqual(await database(future), { vault: newer, copies: [] });
  await future.close();

  const sdk = await home();
  await database(sdk, migrateVaultV1ToV2({ ...old, current: profile.id }));
  await sdk.reload();
  await waitForWorkspace(sdk);
  await expect(sdk.getByLabel("缺少游戏插件")).toBeVisible();
  await expect(button(sdk, "备份 " + profile.name)).toBeVisible();
  assert.deepEqual((await database(sdk)).vault?.profiles, old.profiles);
  await sdk.close();
  console.log("空间不足时回滚，较新版数据不写入，缺少插件时保留 SDK 快照。");

  const batch = await home();
  const file = (name: string, json: string) => ({
    name: name + ".json",
    mimeType: "application/json",
    buffer: Buffer.from(json),
  });
  const input = batch.getByLabel("导入旧版备份");
  const one = file("league", backup(custom));
  const two = file("personal", backupV2(profile));
  await input.setInputFiles([one, file("wrong", "{}")]);
  await expect(batch.getByRole("status")).toContainText("无效");
  assert.equal((await database(batch)).vault, undefined);
  batch.once("dialog", (dialog) => dialog.dismiss());
  await input.setInputFiles([one, two]);
  assert.equal((await database(batch)).vault, undefined);
  batch.once("dialog", (dialog) => dialog.accept());
  await input.setInputFiles([one, two, file("repeat", backup(custom))]);
  await expect(batch.locator(".shell .profile")).toContainText(
    custom.name + " · 恢复",
  );
  await expect(batch.locator(".local")).toHaveText("已保存到本地");
  const imported = (await database(batch)).vault!;
  assert.equal(imported.profiles.length, 2);
  assert.equal(imported.profiles[0].game?.id, custom.game.id);
  assert.ok(
    imported.profiles.every((p) => p.id !== custom.id && p.id !== profile.id),
  );
  await batch.reload();
  await waitForWorkspace(batch);
  await expect(batch.locator(".shell .profile")).toContainText(
    custom.name + " · 恢复",
  );
  await button(batch, "资料与设置").click();
  batch.once("dialog", (dialog) => dialog.accept());
  await batch.getByLabel("从备份恢复").setInputFiles([one]);
  await expect
    .poll(async () => (await database(batch)).vault?.profiles.length)
    .toBe(3);
  assert.deepEqual(
    (await database(batch)).vault?.profiles.slice(0, 2),
    imported.profiles,
  );
  assert.deepEqual(errors, []);
  console.log(
    "跨来源导入 v1 与 v2，整批校验、取消与重试通过，已有档案未被覆盖。",
  );
} finally {
  await browser.close();
  await app.stop();
  await rm(work, { recursive: true, force: true });
}

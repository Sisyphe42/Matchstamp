import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import { transform } from "esbuild";
import {
  packPluginPackage,
  unpackPluginPackage,
  type GamePluginManifestV3,
} from "../sdk/v3";
import { pluginTagPrefix } from "../server/catalogUpdates";
import { releaseAsset } from "../server/catalogDownload";
import type { CatalogEntry } from "../src/host/registry/catalog";
import { storeKey, type Vault } from "../src/storage";
import { createRuntimeServer, host, originFor } from "../mcp/server";
import { installClientPlugin, waitForWorkspace } from "./test-host";

const folder = "test-results/desktop";
const html = await readFile(join(folder, "index.html"));
const [item]: CatalogEntry[] = JSON.parse(
  await readFile(join(folder, "catalog.json"), "utf8"),
);
const original = await readFile(join("dist-plugins", item.file));
const unpacked = await unpackPluginPackage(original);
const base = unpacked.manifest;
assert.ok(base.apiVersion === 3 && base.runtime === "module");
const domain = ["https:", "", "updates.invalid", ""].join("/");
const prefix = pluginTagPrefix(item.id);
const encoding = new TextEncoder();

async function official(
  manifest: GamePluginManifestV3,
  broken: boolean | "invalid-profile" = false,
) {
  const next = {
    ...manifest,
    network: {
      ...manifest.network,
      direct: [...(manifest.network?.direct ?? []), domain],
    },
  };
  const definition = JSON.stringify(next);
  let script: string;
  if (broken) {
    script =
      "export default {manifest:" +
      definition +
      (broken === "invalid-profile"
        ? ',data:{upgradeLegacyProfile(p){p.id="changed";return p}}}'
        : ',mount(){throw Error("fixture mount failed")}}');
  } else {
    const transformed = await transform(unpacked.files[manifest.entry], {
      format: "cjs",
      minify: true,
      target: "es2022",
    });
    script =
      "const previous=(()=>{const module={exports:{}};" +
      transformed.code +
      "\nreturn module.exports.default;})();\n" +
      "export default {...previous,manifest:" +
      definition +
      "};";
  }
  const pkg = await packPluginPackage(
    next,
    broken
      ? { [manifest.entry]: encoding.encode(script) }
      : { ...unpacked.files, [manifest.entry]: encoding.encode(script) },
  );
  return asRelease(manifest, pkg, definition);
}

function asRelease(
  manifest: GamePluginManifestV3,
  pkg: { sha256: string; bytes: Uint8Array },
  definition = JSON.stringify(manifest),
) {
  const version = manifest.version;
  const name = manifest.id + "-" + version + ".mspkg";
  const sums = Buffer.from(pkg.sha256 + "  " + name + "\n");
  const asset = (file: string, bytes: Uint8Array) => ({
    name: file,
    state: "uploaded",
    size: bytes.byteLength,
    digest: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
  });
  const release = {
    tag_name: prefix + version,
    draft: false,
    prerelease: false,
    assets: [asset(name, pkg.bytes), asset("SHA256SUMS.txt", sums)],
  };
  return { release, pkg, name, sums, version, definition };
}

async function sandbox(version: string, id = "source-check") {
  const manifest: GamePluginManifestV3 = {
    id,
    apiVersion: 3,
    runtime: "sandbox",
    entry: "index.html",
    name: "来源测试",
    version,
    permissions: version === "1.0.0" ? [] : ["records:read"],
  };
  return packPluginPackage(manifest, {
    "index.html": encoding.encode("<p>test</p>"),
  });
}

const major = Number(item.version.split(".")[0]) + 1;
const newer = await official({ ...base, version: major + ".0.0" });
const broken = await official({ ...base, version: major + ".1.0" }, true);
const badAdapter = await official(
  { ...base, version: major + ".1.1" },
  "invalid-profile",
);
const future = await official(
  {
    ...base,
    version: major + ".2.0",
    compatibility: { minHost: "1000000.0.0", vaultVersions: [2] },
  },
  true,
);
const futureData = await official(
  {
    ...base,
    version: major + ".3.0",
    compatibility: { minHost: "0.0.0", vaultVersions: [99] },
  },
  true,
);
const futureState = await official(
  {
    ...base,
    version: major + ".4.0",
    compatibility: { minHost: "0.0.0", vaultVersions: [2], stateVersion: 2 },
  },
  true,
);
const initial = asRelease(base, { sha256: item.sha256, bytes: original });
const archived = {
  ...initial,
  release: { ...initial.release, tag_name: "v1.0.1" },
};
let release = archived;
let urlPackage = await sandbox("1.0.0");
let corrupt = false;
let pause = false;
let pending: AbortSignal | undefined;
const requested: string[] = [];
const remote = domain + "latest.mspkg";
const mock: typeof fetch = async (input, options) => {
  const url = new URL(String(input));
  requested.push(url.href);
  if (url.hostname === "updates.invalid" && url.pathname === "/latest.mspkg") {
    assert.equal(options?.redirect, "error");
    assert.equal(options?.credentials, "omit");
    assert.equal(options?.referrerPolicy, "no-referrer");
    return new Response(Buffer.from(urlPackage.bytes));
  }
  if (url.hostname === "api.github.com") {
    if (release && url.pathname.includes("/contents/") && url.searchParams.get("ref") === release.release.tag_name)
      return Response.json({ encoding:"base64", content:Buffer.from(release.definition).toString("base64") });
    if (url.pathname.endsWith("/git/matching-refs/tags/" + prefix))
      return Response.json(
        release !== archived ? [{ ref: "refs/tags/" + release.release.tag_name }] : [],
      );
    if (
      release &&
      url.pathname.endsWith("/releases/tags/" + release.release.tag_name)
    )
      return Response.json(release.release);
    if (url.pathname.includes("/releases/tags/v"))
      return new Response(null, { status: 404 });
  }
  if (release && url.hostname === "github.com") {
    if (url.pathname.endsWith("/SHA256SUMS.txt"))
      return new Response(release.sums);
    if (url.pathname.endsWith("/" + release.name)) {
      if (pause) {
        const signal = options?.signal;
        assert.ok(signal);
        pending = signal;
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new Uint8Array(200));
              signal.addEventListener(
                "abort",
                () => controller.error(signal.reason),
                { once: true },
              );
            },
          }),
        );
      }
      return new Response(
        corrupt
          ? Buffer.alloc(release.pkg.bytes.byteLength)
          : Buffer.from(release.pkg.bytes),
      );
    }
  }
  throw new Error("unexpected fixture request");
};

async function inspect(page: Page, seed = false) {
  return page.evaluate(
    async ({ key, id, seed }) => {
      const { read } = {
        read<T>(request: IDBRequest<T>) {
          return new Promise<T>((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
        },
      };
      const plugins = await read(indexedDB.open("matchstamp-plugins"));
      const pkg = await read(
        plugins.transaction("packages").objectStore("packages").get(id),
      );
      plugins.close();
      const db = await read(indexedDB.open("keyval-store"));
      const store = db
        .transaction("keyval", seed ? "readwrite" : "readonly")
        .objectStore("keyval");
      const vault: Vault = await read(store.get(key));
      if (seed) {
        const personal = Object.fromEntries(
          vault.profiles.map((p) => [
            p.id,
            { read: true, state: '{"keep":true}' },
          ]),
        );
        vault.plugins = {
          test: {
            active: id,
            saved: { [id]: { game: {}, profiles: {}, personal } },
          },
        };
        await read(store.put(vault, key));
      }
      db.close();
      const data = Object.values(vault.plugins!.test.saved[id].personal!);
      return {
        installedAt: pkg.installedAt,
        sha: pkg.sha256,
        version: pkg.manifest.version,
        profiles: vault.profiles.map((p) => p.id),
        state: data.map((value) => value.state),
        grants: data.filter((value) => value.read).length,
      };
    },
    { key: storeKey, id: item.id, seed },
  );
}

const app = createRuntimeServer(html, { entries: [item] }, undefined, mock);
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  app.server.listen(0, host);
  await once(app.server, "listening");
  const address = app.server.address();
  assert.ok(address && typeof address !== "string");
  const origin = originFor(address.port);
  const firstRun = await browser.newPage();
  await installClientPlugin(firstRun, origin);
  await firstRun.reload();
  await waitForWorkspace(firstRun);
  await expect(
    firstRun.locator("#matchstamp-plugin-style-" + item.id),
  ).toBeAttached();
  assert.ok(
    requested.at(-1)?.endsWith("/releases/download/v1.0.1/" + item.file),
  );
  await firstRun.close();
  console.log("独立标签为空时，已从历史正式附件安装插件并重新加载。");
  release = initial;
  requested.length = 0;
  const page = await browser.newPage({
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 840 },
  });
  page.setDefaultTimeout(30_000);
  const problems: string[] = [];
  let staged = 0;
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("request", (req) => {
    const target = new URL(req.url());
    if (req.method() === "PUT" && target.pathname.includes("/plugins/bundle/"))
      staged++;
    if (/^https?:$/.test(target.protocol) && target.origin !== origin)
      problems.push("Unexpected browser origin: " + target.origin);
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const row = page.locator('[data-plugin-entry="' + item.id + '"]');
  const check = row.getByRole("button", { name: "检查更新 " + item.name });
  const offer = page.getByRole("dialog", { name: "发现插件更新" });
  const review = page.getByRole("dialog", { name: "审查插件更新" });
  const confirm = review.getByRole("button", { name: "确认更新" });
  const upload = page.getByRole("dialog", { name: "审查并安装插件" });
  const notice = page.locator(".pluginManagerNotice");
  const style = page.locator("#matchstamp-plugin-style-" + item.id);
  const openManager = async () => {
    await waitForWorkspace(page);
    if (!(await row.isVisible())) {
      await button("资料与设置").click();
      await button("软件设置").click();
    }
    await expect(row).toBeVisible();
  };
  await installClientPlugin(page, origin);
  await button("退出演示").click();
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  const before = await inspect(page, true);
  assert.ok(before.grants >= 2);
  await page.reload();
  await openManager();
  assert.equal(requested.length, 5);
  assert.ok(requested[0].endsWith("/git/matching-refs/tags/" + prefix));
  assert.equal(requested.at(-1), releaseAsset(item).href);
  if (base.compatibility?.beforeHost) {
    const route = "**/__matchstamp/updates/check";
    await page.route(route, (request) =>
      request.fulfill({
        json: {
          version: base.compatibility!.beforeHost,
          bytes: 1024,
          token: "test",
        },
      }),
    );
    await button("检查更新").click();
    const hostUpdate = page.getByRole("dialog", { name: "软件更新" });
    await expect(hostUpdate).toContainText("暂停加载");
    await expect(hostUpdate).toContainText(item.name);
    await page.keyboard.press("Escape");
    await page.unroute(route);
  }

  release = newer;
  const showOffer = async () => {
    await check.click();
    await expect(offer).toContainText(
      "v" + item.version + " → v" + release!.version,
    );
  };
  const download = async () => {
    await showOffer();
    await offer.getByRole("button", { name: "下载并审查" }).click();
  };
  await showOffer();
  assert.equal(requested.length, 8);
  await offer.getByRole("button", { name: "取消" }).click();
  assert.deepEqual(await inspect(page), before);
  pause = true;
  await download();
  await expect.poll(() => pending?.aborted).toBe(false);
  await offer.getByRole("button", { name: "取消" }).click();
  await expect.poll(() => pending?.aborted).toBe(true);
  await expect(review).toHaveCount(0);
  assert.deepEqual(await inspect(page), before);
  pause = false;
  corrupt = true;
  await download();
  await expect(notice).toContainText("校验失败", { timeout: 30_000 });
  await expect(review).toHaveCount(0);
  assert.deepEqual(await inspect(page), before);
  corrupt = false;
  const priorStaging = staged;
  for (const [candidate, message] of [
    [future, "请先更新软件"],
    [futureData, "不支持档案格式"],
    [futureState, "原数据已保留"],
  ] as const) {
    release = candidate;
    if (candidate === futureState) await download();
    else await check.click();
    await expect(notice).toContainText(message, { timeout: 30_000 });
    await expect(review).toHaveCount(0);
    assert.deepEqual(await inspect(page), before);
    assert.equal(staged, priorStaging);
    await expect(button("日程")).toBeVisible();
  }
  console.log("拦截软件、档案和插件设置不兼容的更新，未暂存或执行新脚本。");
  for (const [candidate, message] of [
    [broken, "fixture mount failed"],
    [badAdapter, "原档案已保留"],
  ] as const) {
    release = candidate;
    await download();
    await expect(review).toContainText("新增联网域名", { timeout: 30_000 });
    await expect(confirm).toBeEnabled();
    await expect(review.getByRole("checkbox")).toHaveCount(0);
    await confirm.click();
    await expect(review).toContainText(message, { timeout: 30_000 });
    await expect(style).toHaveCount(1);
    assert.deepEqual(await inspect(page), before);
    await review.getByRole("button", { name: "取消" }).click();
    await expect(button("日程")).toBeVisible();
  }
  await page.reload();
  await openManager();
  await expect(button("日程")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await check.scrollIntoViewIfNeeded();
  const bounds = await check.boundingBox();
  release = newer;
  await download();
  await expect(review).toContainText(newer.pkg.sha256, { timeout: 30_000 });
  await expect(review).toContainText("兼容范围");
  await expect(review).toContainText(
    "v" + item.version + " → v" + newer.version,
  );
  await expect(confirm).toBeEnabled();
  assert.deepEqual(await inspect(page), before);
  assert.equal(
    await page.evaluate(() =>
      [
        ...document.querySelectorAll("dialog[open],.sheetBody,.settingsCard"),
      ].some((el) => el.scrollWidth > el.clientWidth + 1),
    ),
    false,
  );
  await review.getByRole("button", { name: "取消" }).click();
  assert.deepEqual(await check.boundingBox(), bounds);
  await download();
  await expect(review.getByRole("checkbox")).toHaveCount(0);
  await confirm.click();
  await expect(review).toHaveCount(0, { timeout: 30_000 });
  await expect(row).toContainText("v" + newer.version);
  await expect(page.locator("[data-catalog-entry]")).toHaveCount(0);
  await expect(page.locator(".local")).toHaveText("已保存到本地");
  const after = {
    ...before,
    version: newer.version,
    sha: newer.pkg.sha256,
    grants: 0,
  };
  assert.deepEqual(await inspect(page), after);
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.reload();
  await openManager();
  await expect(row).toContainText("v" + newer.version);
  await expect(style).toHaveCount(1);
  await expect(button("日程")).toBeVisible();
  assert.deepEqual(await inspect(page), after);
  release = initial;
  await check.click();
  await expect(
    page.getByText(item.name + " 暂无适用于此客户端的新版。"),
  ).toBeVisible();
  await expect(page.locator("[data-catalog-entry]")).toHaveCount(0);
  console.log(
    "发行插件通过摘要拒绝、启动失败恢复、取消、跨档案授权清理、数据保留和重载检查。",
  );

  const first = urlPackage;
  const sourceRow = page.locator('[data-plugin-entry="source-check"]');
  const update = sourceRow.getByRole("button", { name: "检查更新 来源测试" });
  await page
    .getByLabel("插件包 HTTPS 链接")
    .fill(remote + "?temporary=one#discard");
  await button("拉取并校验").click();
  await expect(upload).toContainText(remote);
  await expect(upload).not.toContainText("temporary");
  await upload.getByRole("button", { name: "确认安装" }).click();
  await expect(sourceRow).toContainText("v1.0.0");
  const calls = requested.length;
  await page.reload();
  await openManager();
  await expect(update).toBeVisible();
  assert.equal(requested.length, calls);
  urlPackage = await sandbox("1.2.0", "other-source");
  await update.click();
  await expect(notice).toContainText("ID 不一致");
  assert.equal(requested.at(-1), remote);
  await expect(page.locator('[data-plugin-entry="other-source"]')).toHaveCount(
    0,
  );
  urlPackage = await sandbox("1.2.0");
  await update.click();
  await expect(review).toContainText("新增权限");
  await expect(review).toContainText("读取对局");
  await expect(review.locator("details")).toContainText("records:read");
  await expect(confirm).toBeEnabled();
  await page.evaluate(async () => {
    const open = indexedDB.open("matchstamp-plugins");
    await new Promise<void>((resolve, reject) => {
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("packages", "readwrite");
        const store = tx.objectStore("packages");
        const read = store.get("source-check");
        read.onsuccess = () =>
          store.put(
            { ...read.result, updatedAt: read.result.updatedAt + 1 },
            "source-check",
          );
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      open.onerror = () => reject(open.error);
    });
  });
  await confirm.click();
  await expect(review).toContainText("其他窗口变更");
  await review.getByRole("button", { name: "取消" }).click();
  await update.click();
  await confirm.click();
  await expect(sourceRow).toContainText("v1.2.0");
  await update.click();
  await expect(
    page.getByText("来源测试 已是当前来源的最新版本。"),
  ).toBeVisible();
  urlPackage = first;
  await update.click();
  await expect(notice).toContainText("不高于当前版本");
  const uploadBytes = (bytes: Uint8Array) => ({
    name: "test.mspkg",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(bytes),
  });
  await page
    .getByLabel("选择 .mspkg 插件包")
    .setInputFiles(uploadBytes(first.bytes));
  await expect(upload).toContainText("将替换已安装");
  await upload.getByRole("button", { name: "确认安装" }).click();
  await expect(sourceRow).toContainText("本地上传");
  const file = page.getByLabel("选择新版插件 来源测试");
  const count = requested.length;
  await file.setInputFiles(
    uploadBytes((await sandbox("1.1.0", "other-source")).bytes),
  );
  await expect(notice).toContainText("ID 不一致");
  await file.setInputFiles(uploadBytes((await sandbox("1.10.0")).bytes));
  await expect(review).toContainText("v1.0.0 → v1.10.0");
  await confirm.click();
  await expect(sourceRow).toContainText("v1.10.0");
  await page.reload();
  await openManager();
  await expect(sourceRow).toContainText("v1.10.0");
  assert.equal(requested.length, count);
  const cold = await unpackPluginPackage(future.pkg.bytes);
  await page.evaluate(
    ({ manifest, bytes, sha256 }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("matchstamp-plugins");
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("packages", "readwrite");
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
          tx.objectStore("packages").put(
            {
              id: manifest.id,
              manifest,
              packageBytes: new Uint8Array(bytes),
              sha256,
              source: "upload",
              installedAt: 1,
              updatedAt: 2,
            },
            manifest.id,
          );
        };
        req.onerror = () => reject(req.error);
      }),
    {
      manifest: cold.manifest,
      bytes: Array.from(future.pkg.bytes),
      sha256: cold.sha256,
    },
  );
  const stagedBeforeReload = staged;
  await page.goto(origin);
  await page.reload();
  await waitForWorkspace(page);
  await expect(page.getByLabel("缺少游戏插件")).toBeVisible();
  await button("前往插件管理安装").click();
  await expect(row).toContainText("请先更新软件");
  assert.equal(staged, stagedBeforeReload);
  const blocked = await inspect(page);
  assert.equal(blocked.sha, cold.sha256);
  assert.deepEqual(blocked.profiles, after.profiles);
  assert.deepEqual(blocked.state, after.state);
  await page.locator("[data-catalog-entry] button").first().click();
  await expect(upload).toContainText("兼容范围");
  await expect(upload.getByRole("checkbox")).toHaveCount(0);
  await upload.getByRole("button", { name: "确认安装" }).click();
  await expect(button("日程")).toBeVisible({ timeout: 30_000 });
  assert.equal((await inspect(page)).sha, before.sha);
  assert.deepEqual(problems, []);
  console.log(
    "网址、文件更新通过原地址清理、权限增量、跨窗口冲突、标识不符和防降级检查。",
  );
} finally {
  app.stop();
  await browser.close();
}

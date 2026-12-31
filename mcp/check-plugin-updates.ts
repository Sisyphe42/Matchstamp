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
import { createRuntimeServer, host, originFor } from "./server";
import { installClientPlugin } from "./test-host";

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

async function official(manifest: GamePluginManifestV3, broken = false) {
  const version = manifest.version;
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
      ',mount(){throw Error("fixture mount failed")}}';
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
  return { release, pkg, name, sums, version };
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
let release: typeof newer | undefined;
let urlPackage = await sandbox("1.0.0");
let corrupt = false;
let pause = false;
let pending: AbortSignal | undefined;
const requested: string[] = [];
const remote = domain + "latest.mspkg";
const mock: typeof fetch = async (input, options) => {
  const url = new URL(String(input));
  requested.push(url.href);
  if (url.href === releaseAsset(item).href) return new Response(original);
  if (url.hostname === "updates.invalid" && url.pathname === "/latest.mspkg") {
    assert.equal(options?.redirect, "error");
    assert.equal(options?.credentials, "omit");
    assert.equal(options?.referrerPolicy, "no-referrer");
    return new Response(Buffer.from(urlPackage.bytes));
  }
  if (url.hostname === "api.github.com") {
    if (url.pathname.endsWith("/git/matching-refs/tags/" + prefix))
      return Response.json(
        release ? [{ ref: "refs/tags/" + release.release.tag_name }] : [],
      );
    if (
      release &&
      url.pathname.endsWith("/releases/tags/" + release.release.tag_name)
    )
      return Response.json(release.release);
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
  const page = await browser.newPage({
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 840 },
  });
  page.setDefaultTimeout(30_000);
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("request", (req) => {
    const target = new URL(req.url());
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
  assert.deepEqual(requested, [releaseAsset(item).href]);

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
  assert.equal(requested.length, 3);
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
  release = broken;
  await download();
  await expect(review).toContainText("新增联网域名");
  await expect(confirm).toBeDisabled();
  await review.getByRole("checkbox").check();
  await confirm.click();
  await expect(review).toContainText("fixture mount failed", {
    timeout: 30_000,
  });
  await expect(style).toHaveCount(1);
  assert.deepEqual(await inspect(page), before);
  await review.getByRole("button", { name: "取消" }).click();
  await page.reload();
  await openManager();
  await expect(button("日程")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await check.scrollIntoViewIfNeeded();
  const bounds = await check.boundingBox();
  release = newer;
  await download();
  await expect(review).toContainText(newer.pkg.sha256, { timeout: 30_000 });
  await expect(review).toContainText(
    "v" + item.version + " → v" + newer.version,
  );
  await expect(confirm).toBeDisabled();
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
  await review.getByRole("checkbox").check();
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
  release = undefined;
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
  await expect(review).toContainText("records:read");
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
  assert.deepEqual(problems, []);
  console.log(
    "网址、文件更新通过原地址清理、权限增量、跨窗口冲突、标识不符和防降级检查。",
  );
} finally {
  app.stop();
  await browser.close();
}

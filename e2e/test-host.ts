import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer as reservePort } from "node:net";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { createServer, preview } from "vite";
import { catalogPath } from "../src/host/registry/catalog";
import { buildClient, buildRuntime, desktopExecutable } from "../scripts/desktop/build";
import { createRuntimeServer, host, originFor } from "../mcp/server";

export async function availablePort() {
  const probe = reservePort().listen(0, host);
  await once(probe, "listening");
  const addr = probe.address();
  if (!addr || typeof addr === "string") throw new Error("未分配端口");
  probe.close();
  await once(probe, "close");
  return addr.port;
}

export async function desktop(
  port = 0,
  directory: string | null = resolve("dist-plugins"),
  executable = desktopExecutable,
) {
  if (!port) port = await availablePort();
  const args = ["--no-open", "--port", String(port)];
  if (directory !== null) args.push("--plugin-dir", directory);
  const child = spawn(executable, args, {
    windowsHide: true,
    env: { ...process.env, MATCHSTAMP_TEST_HEADLESS: "1" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const exit = once(child, "exit");
  const stop = async () => {
    child.kill();
    await exit;
  };
  try {
    const started = await Promise.race([
      once(child.stdout, "data", { signal: AbortSignal.timeout(15000) }).then(
        () => true,
      ),
      exit.then(() => false),
    ]);
    if (!started) throw new Error("本机版启动失败");
    return { origin: originFor(port), stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

export async function waitForWorkspace(page: Page) {
  await expect(page.locator(".shell .profile")).toBeAttached({
    timeout: 30_000,
  });
}

export async function installClientPlugin(
  page: Page,
  origin: string,
  online = false,
) {
  await page.goto(origin);
  const button = page.locator("[data-catalog-entry] button").first();
  const review = page.getByRole("dialog", { name: "审查并安装插件" });
  if (online) {
    await expect(button).toBeVisible({ timeout: 30_000 });
    const [response] = await Promise.all([
      page.waitForResponse(origin + catalogPath + "/check", {
        timeout: 40_000,
      }),
      button.click(),
    ]);
    const offer = await response.json();
    expect(offer.published, offer.error).toBe(true);
    await expect(review).toContainText(offer.entry.sha256, {
      timeout: 110_000,
    });
    console.log("已核对公开插件包", offer.entry.file, offer.entry.sha256);
  } else {
    await button.click({ timeout: 30_000 });
    await expect(review).toBeVisible({ timeout: 30_000 });
  }
  const submit = review.getByRole("button", { name: "确认安装" });
  await expect(review).toContainText(online ? "已核对正式发行包" : /已核对正式发行包|与软件内置清单一致/);
  await expect(review.getByRole("checkbox")).toHaveCount(0);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.locator(".shell .profile")).toBeVisible({
    timeout: 30_000,
  });
}

export async function testHost(mode?: string) {
  if (mode === "--app") return desktop();
  if (mode === "--dev" || mode === "--preview") {
    const dev = mode === "--dev";
    const options = {
      host,
      port: dev ? await availablePort() : 0,
      strictPort: true,
      open: false,
    };
    if (!dev) await buildRuntime();
    const vite = dev
      ? await (
          await createServer({
            server: { ...options, watch: null },
            define: { "import.meta.env.DEMO_FILMS": "[]" },
            logLevel: "error",
          })
        ).listen()
      : await preview({ mode: "runtime", preview: options, logLevel: "error" });
    const address = vite.httpServer?.address();
    if (!address || typeof address === "string") {
      await vite.close();
      throw new Error("本机前端未启动");
    }
    return { origin: originFor(address.port), stop: () => vite.close() };
  }
  if (mode && mode !== "--client")
    throw new Error("可选 --app、--client、--dev 或 --preview");
  const client = mode === "--client" ? await buildClient() : undefined;
  const { server, stop } = client
    ? createRuntimeServer(client.html, {
        entries: client.catalog,
        directory: resolve("dist-plugins"),
      })
    : createRuntimeServer(await buildRuntime());
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("未分配端口");
  return { origin: originFor(address.port), stop };
}

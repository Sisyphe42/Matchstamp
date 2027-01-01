import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer as reservePort } from "node:net";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { createServer, preview } from "vite";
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
  directory = resolve("dist-plugins"),
  executable = desktopExecutable,
) {
  if (!port) port = await availablePort();
  const child = spawn(
    executable,
    ["--no-open", "--port", String(port), "--plugin-dir", directory],
    {
      windowsHide: true,
      env: { ...process.env, MATCHSTAMP_TEST_HEADLESS: "1" },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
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

export async function installClientPlugin(page: Page, origin: string) {
  await page.goto(origin);
  await page
    .locator("[data-catalog-entry] button")
    .first()
    .click({ timeout: 30_000 });
  const review = page.getByRole("dialog", { name: "审查并安装插件" });
  await expect(review).toBeVisible({ timeout: 30_000 });
  const submit = review.getByRole("button", { name: "确认安装" });
  await expect(submit).toBeDisabled();
  await review.getByRole("checkbox").check();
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

import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer as reservePort } from "node:net";
import { resolve } from "node:path";
import { createServer, preview } from "vite";
import { buildRuntime } from "./build";
import { createRuntimeServer, host, originFor } from "./server";

async function availablePort() {
  const probe = reservePort().listen(0, host);
  await once(probe, "listening");
  const addr = probe.address();
  if (!addr || typeof addr === "string") throw new Error("未分配端口");
  probe.close();
  await once(probe, "close");
  return addr.port;
}

async function desktop() {
  const port = await availablePort();
  const app = resolve(
    "dist-app",
    process.platform === "win32" ? "局刻.exe" : "局刻",
  );
  const child = spawn(app, ["--no-open", "--port", String(port)], {
    windowsHide: true,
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
  if (mode) throw new Error("可选 --app、--dev 或 --preview");
  const { server, stop } = createRuntimeServer(await buildRuntime());
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("未分配端口");
  return { origin: originFor(address.port), stop };
}

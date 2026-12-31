import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import type { CatalogSource } from "../server/catalogDownload";
import { parseArgs } from "node:util";
import { defaultPort, host, originFor } from "../src/runtime/address";
import { createRuntimeServer } from "./server";
import { desktopTarget } from "../distribution/platform";
import { scoopManaged } from "./scoop";
import { desktopInstaller } from "./update-install";
import { UpdateError } from "./update-release";
import { acceptHandoff, restartDesktop } from "./update-restart";
import { desktopUpdates, type UpdateHandler } from "./update-server";

function openBrowser(url: string) {
  const opener =
    process.platform === "win32"
      ? join(process.env.SystemRoot ?? "C:\\Windows", "explorer.exe")
      : process.platform === "darwin"
        ? "open"
        : "xdg-open";
  const child = spawn(opener, [url], { windowsHide: true, stdio: "ignore" });
  child.once("error", () => console.error("请在浏览器中打开", url));
  child.unref();
}

export function launch(html: Buffer, desktop: boolean, catalog: CatalogSource) {
  const { values } = parseArgs({
    allowNegative: true,
    options: {
      port: { type: "string", default: String(defaultPort) },
      open: { type: "boolean", default: desktop },
      "plugin-dir": { type: "string" },
      "update-handoff": { type: "boolean" },
    },
  });
  const port = Number(values.port);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
    throw new Error("请使用 1 至 65535 之间的端口号。");
  const directory = values["plugin-dir"]
    ? resolve(values["plugin-dir"])
    : undefined;
  const source = directory ? { ...catalog, directory } : catalog;
  const handoff = values["update-handoff"];
  const platform = process.platform === "win32" ? "windows" : "macos";
  const target =
    desktop && (process.platform === "win32" || process.platform === "darwin")
      ? desktopTarget(platform, process.arch)
      : undefined;
  let updates: UpdateHandler | undefined;
  let running: ReturnType<typeof createRuntimeServer>;
  if (target === "windows-x64" && scoopManaged(process.execPath)) {
    if (handoff) throw new Error("请使用 Scoop 升级 Matchstamp。");
    html = Buffer.from(
      html.toString().replace("<html ", '<html data-update-manager="scoop" '),
    );
    updates = desktopUpdates(target, undefined);
  } else if (target) {
    const background = handoff
      ? { token: randomUUID(), stop: () => running.stop() }
      : undefined;
    if (background) {
      html = Buffer.from(
        html
          .toString()
          .replace(
            "<html ",
            '<html data-update-session="' + background.token + '" ',
          ),
      );
    }
    const install = desktopInstaller(process.execPath, (version, previousId) =>
      restartDesktop(port, directory, version, previousId, running.suspend),
    );
    updates = desktopUpdates(
      target,
      async (...args) => {
        try {
          await install(...args);
        } catch (error) {
          if (!running.server.listening) {
            running = await running.resume(port).catch(() => {
              throw new UpdateError(
                "无法恢复原端口，请检查端口占用并重新启动 Matchstamp。",
              );
            });
          }
          throw error;
        }
      },
      fetch,
      background,
    );
  }
  running = createRuntimeServer(html, source, updates);
  const { server } = running;
  const url = originFor(port) + "/";
  server.on("error", (error: NodeJS.ErrnoException) => {
    console.error(
      error.code === "EADDRINUSE"
        ? "端口 " + port + " 已占用。若已启动 Matchstamp，请返回原来的窗口。"
        : "无法启动 Matchstamp。" + error.message,
    );
    process.exitCode = 1;
    if (handoff) process.exit(1);
    if (desktop && process.stdin.isTTY) {
      console.error("按回车退出。");
      process.stdin.once("data", () => process.stdin.pause());
    }
  });
  const listen = (ready?: () => void) =>
    server.listen(port, host, () => {
      console.log("Matchstamp", url);
      console.log("在资料与设置 → 软件设置中连接内置 AI 或开启 MCP。");
      console.log("保持本窗口打开，按 Ctrl+C 退出。");
      if (values.open && !handoff) openBrowser(url);
      ready?.();
    });
  if (handoff && target) acceptHandoff(listen);
  else listen();
  const stop = () => running.stop();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

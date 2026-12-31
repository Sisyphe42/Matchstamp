import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import type { CatalogSource } from "../server/catalogDownload";
import { parseArgs } from "node:util";
import { defaultPort, host, originFor } from "../src/runtime/address";
import { createRuntimeServer } from "./server";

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
    },
  });
  const port = Number(values.port);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
    throw new Error("请使用 1 至 65535 之间的端口号。");
  const directory = values["plugin-dir"];
  const { server, stop } = createRuntimeServer(html, {
    ...catalog,
    ...(directory ? { directory: resolve(directory) } : {}),
  });
  const url = originFor(port) + "/";
  server.on("error", (error: NodeJS.ErrnoException) => {
    console.error(
      error.code === "EADDRINUSE"
        ? "端口 " + port + " 已占用。若已启动 Matchstamp，请返回原来的窗口。"
        : "无法启动 Matchstamp。" + error.message,
    );
    process.exitCode = 1;
    if (desktop && process.stdin.isTTY) {
      console.error("按回车退出。");
      process.stdin.once("data", () => process.stdin.pause());
    }
  });
  server.listen(port, host, () => {
    console.log("Matchstamp", url);
    console.log("在资料与设置 → 软件设置中连接内置 AI 或开启 MCP。");
    console.log("保持本窗口打开，按 Ctrl+C 退出。");
    if (values.open) openBrowser(url);
  });
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

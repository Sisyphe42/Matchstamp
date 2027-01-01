import { spawn } from "node:child_process";
import { once } from "node:events";
import packageInfo from "../package.json" with { type: "json" };
import { removePrevious } from "./update-install";

export async function restartDesktop(
  port: number,
  directory: string | undefined,
  version: string,
  previousId: string,
  suspend: () => void,
  graphical = false,
) {
  const args = [
    "--update-handoff",
    graphical ? "--open" : "--no-open",
    "--port",
    String(port),
  ];
  if (directory) args.push("--plugin-dir", directory);
  const child = spawn(process.execPath, args, {
    detached: true,
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    windowsHide: true,
  });
  const controller = new AbortController();
  const signal = AbortSignal.any([
    controller.signal,
    AbortSignal.timeout(30_000),
  ]);
  const exited = once(child, "exit", { signal }).then(() => {
    throw new Error("新版提前退出");
  });
  const receive = async (expected: string) => {
    const [message] = await Promise.race([
      once(child, "message", { signal }),
      exited,
    ]);
    if (message !== expected + version) throw new Error("新版响应无效");
  };
  try {
    await receive("prepared:");
    suspend();
    const listening = receive("listening:");
    child.send("listen");
    await listening;
    child.send({ previousId });
    child.disconnect();
    child.unref();
  } catch (error) {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, "exit", { signal: AbortSignal.timeout(5000) }).catch(
        () => {},
      );
    }
    throw error;
  } finally {
    controller.abort();
  }
}

export function acceptHandoff(
  listen: (ready: () => void) => void,
  show: () => void,
) {
  if (!process.send || !process.connected)
    throw new Error("缺少更新进程连接。");
  const timeout = setTimeout(() => process.exit(1), 35_000);
  process.once("message", (request) => {
    if (request !== "listen") process.exit(1);
    listen(() => {
      clearTimeout(timeout);
      process.once("message", (commit) => {
        if (
          commit &&
          typeof commit === "object" &&
          "previousId" in commit &&
          typeof commit.previousId === "string"
        ) {
          show();
          void removePrevious(process.execPath, commit.previousId).catch(() => {
            console.warn("旧程序暂时无法清理。");
          });
        }
      });
      process.send!("listening:" + packageInfo.version);
    });
  });
  process.send("prepared:" + packageInfo.version);
}

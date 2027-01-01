import { BrowserAccess } from "./browser-access";
import { desktopDirectory } from "./directories";
import { openWindow } from "./window";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { CatalogSource } from "../server/catalogDownload";
import { parseArgs } from "node:util";
import { defaultPort, host } from "../src/runtime/address";
import { createRuntimeServer } from "./server";
import { desktopTarget } from "../distribution/platform";
import { scoopManaged } from "./scoop";
import { desktopInstaller } from "./update-install";
import { UpdateError } from "./update-release";
import { acceptHandoff, restartDesktop } from "./update-restart";
import { desktopUpdates, type UpdateHandler } from "./update-server";

export function launch(
  html: Buffer,
  desktop: boolean,
  catalog: CatalogSource,
  browserHtml: Buffer,
) {
  const { values } = parseArgs({
    allowNegative: true,
    options: {
      port: { type: "string", default: String(defaultPort) },
      open: { type: "boolean", default: desktop },
      "plugin-dir": { type: "string" },
      "update-handoff": { type: "boolean" },
    },
  });
  const graphical =
    desktop && (values.open || process.env.MATCHSTAMP_TEST_HEADLESS !== "1");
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
  let desktopWindow: ReturnType<typeof openWindow> | undefined;
  let updates: UpdateHandler | undefined;
  let running: ReturnType<typeof createRuntimeServer>;
  if (target === "windows-x64" && scoopManaged(process.execPath)) {
    if (handoff) throw new Error("请使用 Scoop 升级 Matchstamp。");
    html = Buffer.from(
      html.toString().replace("<html ", '<html data-update-manager="scoop" '),
    );
    updates = desktopUpdates(target, undefined);
  } else if (target) {
    const background =
      handoff && !graphical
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
      restartDesktop(
        port,
        directory,
        version,
        previousId,
        running.suspend,
        graphical,
      ),
    );
    updates = desktopUpdates(
      target,
      async (...args) => {
        try {
          await install(...args);
          desktopWindow?.close();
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
  const access = graphical
    ? new BrowserAccess(port, desktopDirectory(), browserHtml, source)
    : undefined;
  if (access) {
    const directoryAttribute = platform === "windows"
      ? 'data-desktop-directory="' + encodeURIComponent(desktopDirectory()) + '" '
      : "";
    html = Buffer.from(
      html.toString().replace("<html ", '<html data-desktop="true" ' + directoryAttribute),
    );
  }
  running = createRuntimeServer(html, source, updates, fetch, access);
  const { server } = running;
  const stop = () => {
    running.stop();
    desktopWindow?.close();
    desktopWindow = undefined;
  };
  server.on("error", (error: NodeJS.ErrnoException) => {
    const message =
      error.code === "EADDRINUSE"
        ? "端口 " + port + " 已占用。若已启动 Matchstamp，请返回原来的窗口。"
        : "无法启动 Matchstamp。请检查监听端口和本机权限。";
    process.exitCode = 1;
    if (handoff) process.exit(1);
    if (graphical) openWindow("error " + message, () => {});
  });
  function show() {
    if (graphical)
      desktopWindow = openWindow(
        access!.windowURL(),
        () => {
          desktopWindow = undefined;
          running.stop();
        },
        () => running.releaseBundles(),
      );
    else if (!handoff) process.stdout.write("ready\n");
  }
  const listen = (ready?: () => void) =>
    server.listen(port, host, async () => {
      await access?.restore();
      if (!handoff) show();
      ready?.();
    });
  if (handoff && target)
    acceptHandoff(listen, show, () => desktopWindow?.cleanupWarning());
  else listen();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

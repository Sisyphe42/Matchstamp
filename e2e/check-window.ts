import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { chromium, expect } from "@playwright/test";
import {
  availablePort,
  desktop,
  installClientPlugin,
  waitForWorkspace,
} from "./test-host";

const work = await mkdtemp(join(tmpdir(), "matchstamp-window-"));
const windows = process.platform === "win32";
const port = await availablePort();
const debug = ["http:", "", "127.0.0.1:" + port].join("/");
const app = await desktop();
const dir = resolve("test-results/desktop");
const shell = spawn(
  join(dir, windows ? "Matchstamp.Window.exe" : "Matchstamp.Window"),
  [],
  {
    windowsHide: true,
    cwd: dir,
    env: {
      ...process.env,
      MATCHSTAMP_DESKTOP_DIR: work,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=" + port,
    },
  },
);
const done = once(shell, "exit");
const output = createInterface({ input: shell.stdout });
async function send(command: string, expected: string) {
  const response = once(output, "line", { signal: AbortSignal.timeout(45000) });
  shell.stdin.write(command + "\n");
  expect((await response)[0]).toBe(expected);
}
try {
  await send(app.origin + "/\n" + work, "ready");
  if (windows) {
    const browser = await chromium.connectOverCDP(debug);
    const page = browser.contexts()[0].pages()[0];
    await page.setViewportSize({ width: 1280, height: 800 });
    await installClientPlugin(page, app.origin);
    await page.waitForFunction(
      () =>
        (
          window as Window & { matchstampCanClose?: () => boolean }
        ).matchstampCanClose?.(),
      undefined,
      { timeout: 30000 },
    );
    await page.evaluate(() => localStorage.setItem("verification", "saved"));
  }
  await send("light", "light");
  if (windows)
    await expect
      .poll(
        async () =>
          fetch(debug + "/json/list").then(
            () => false,
            () => true,
          ),
        { timeout: 15000 },
      )
      .toBe(true);
  await send("open", "ready");
  if (windows) {
    const browser = await chromium.connectOverCDP(debug);
    const page = browser.contexts()[0].pages()[0];
    await waitForWorkspace(page);
    expect(
      await page.evaluate(() => localStorage.getItem("verification")),
    ).toBe("saved");
  }
  shell.stdin.write("exit\n");
  await expect.poll(() => shell.exitCode, { timeout: 15000 }).toBe(0);
  console.log("独立窗口、轻量模式、缓存释放和重新打开通过。");
} finally {
  if (shell.exitCode === null) shell.kill();
  await done;
  await app.stop();
  await rm(work, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 250,
  });
}

import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { getRawAsset } from "node:sea";

export function desktopDirectory() {
  if (process.env.MATCHSTAMP_DESKTOP_DIR)
    return process.env.MATCHSTAMP_DESKTOP_DIR;
  return process.platform === "win32" && process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, "Matchstamp")
    : join(homedir(), "Library", "Application Support", "Matchstamp");
}

export function openWindow(address: string, onClose: () => void) {
  const root = desktopDirectory();
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(root, "window-"));
  const windows = process.platform === "win32";
  const files = windows
    ? [
        "Matchstamp.Window.exe",
        "Microsoft.Web.WebView2.Core.dll",
        "Microsoft.Web.WebView2.WinForms.dll",
        "WebView2Loader.dll",
      ]
    : ["Matchstamp.Window", "icon.png"];
  const cleanup = () =>
    void rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(
      () => {},
    );
  try {
    for (const file of files)
      writeFileSync(join(dir, file), Buffer.from(getRawAsset(file)), {
        flag: "wx",
        mode: 0o700,
      });
    const child = spawn(join(dir, files[0]), [], {
      cwd: dir,
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    child.stdout.resume();
    child.stdin.on("error", () => {});
    child.once("error", () => {
      process.exitCode = 1;
    });
    child.once("close", () => {
      cleanup();
      onClose();
    });
    child.stdin.write(address + "\n" + join(root, "WebView2") + "\n");
    return () => child.stdin.end("quit\n");
  } catch (error) {
    cleanup();
    throw error;
  }
}

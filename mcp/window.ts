import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { getRawAsset } from "node:sea";
import packageInfo from "../package.json" with { type: "json" };

export function desktopDirectory() {
  if (process.env.MATCHSTAMP_DESKTOP_DIR)
    return process.env.MATCHSTAMP_DESKTOP_DIR;
  return process.platform === "win32" && process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, "Matchstamp")
    : join(homedir(), "Library", "Application Support", "Matchstamp");
}

export function openWindow(address: string, onClose: () => void) {
  const root = desktopDirectory();
  let dir: string;
  try {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    dir = mkdtempSync(join(root, "window-"));
  } catch {
    address = "error 无法创建 Matchstamp 数据目录。请检查目录权限和可用空间。";
    dir = mkdtempSync(join(tmpdir(), "matchstamp-window-"));
    process.exitCode = 1;
  }
  const windows = process.platform === "win32";
  const files = windows
    ? [
        "Matchstamp.Window.exe",
        "Microsoft.Web.WebView2.Core.dll",
        "Microsoft.Web.WebView2.WinForms.dll",
        "WebView2Loader.dll",
      ]
    : ["Matchstamp.Window", "icon.png"];
  files.push("lockup-en.png", "lockup-en-inverse.png");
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
    child.stdin.write(
      [address, join(root, "WebView2"), packageInfo.version, ""].join("\n"),
    );
    return {
      close: () => child.stdin.end("quit\n"),
      cleanupWarning: () => child.stdin.write("cleanup-warning\n"),
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}

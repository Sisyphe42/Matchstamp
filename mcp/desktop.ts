import { dirname } from "node:path";
import { getAsset, getRawAsset } from "node:sea";
import { openWindow } from "./window";
import { launch } from "./launch";

process.chdir(dirname(process.execPath));
try {
  launch(
    Buffer.from(getRawAsset("index.html")),
    true,
    {
      entries: JSON.parse(getAsset("catalog.json", "utf8")),
    },
    Buffer.from(getRawAsset("browser.html")),
  );
} catch {
  process.exitCode = 1;
  if (
    !process.argv.includes("--no-open") &&
    !process.argv.includes("--update-handoff")
  )
    openWindow(
      "error 无法启动 Matchstamp，请检查端口、启动参数和目录权限。",
      () => {},
    );
}

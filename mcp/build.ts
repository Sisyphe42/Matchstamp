import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";

export const desktopProduct = "Matchstamp";
export const desktopExecutable = resolve(
  "dist-app",
  process.platform === "win32" ? desktopProduct + ".exe" : desktopProduct,
);

export async function buildRuntime() {
  await build({ mode: "runtime", logLevel: "warn" });
  return readFile("test-results/runtime/index.html");
}

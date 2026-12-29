import { readFile } from "node:fs/promises";
import { build } from "vite";

export async function buildRuntime() {
  await build({ mode: "runtime", logLevel: "warn" });
  return readFile("test-results/runtime/index.html");
}

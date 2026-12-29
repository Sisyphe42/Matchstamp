import { readFile } from "node:fs/promises";
import { build } from "vite";

export async function buildRuntime() {
  await build({
    mode: "runtime",
    logLevel: "warn",
    build: {
      rollupOptions: {
        onwarn(warning, defaultHandler) {
          if (
            warning.code === "INVALID_ANNOTATION" &&
            warning.id
              ?.replaceAll("\\", "/")
              .includes("/node_modules/zod/v4/core/")
          )
            return;
          defaultHandler(warning);
        },
      },
    },
  });
  return readFile("test-results/runtime/index.html");
}

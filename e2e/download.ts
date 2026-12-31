import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Locator } from "@playwright/test";

export async function readExport(button: Locator, name: string) {
  const timeout = 30_000;
  const [download] = await Promise.all([
    button.page().waitForEvent("download", { timeout }),
    button.click({ noWaitAfter: true, timeout }),
  ]);
  assert.equal(download.suggestedFilename(), name);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const path = await Promise.race([
      download.path(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          void download.cancel().catch(() => {});
          reject(new Error("浏览器已开始下载，但未在 30 秒内写完 " + name));
        }, timeout);
      }),
    ]);
    return await readFile(path);
  } finally {
    clearTimeout(timer);
  }
}

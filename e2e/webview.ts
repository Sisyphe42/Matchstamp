import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect, type Browser } from "@playwright/test";
import { originFor } from "../src/runtime/address";

export const webViewTestEnv = {
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=0",
};

export async function connectWebView(profile: string, origin: string) {
  const file = join(profile, "EBWebView", "DevToolsActivePort");
  let connection: Browser | undefined;
  await expect(async () => {
    const [port, path] = (await readFile(file, "utf8")).trim().split(/\r?\n/);
    expect(port).toMatch(/^\d{1,5}$/);
    expect(path).toMatch(/^\/devtools\/browser\/[\da-f-]+$/i);
    const endpoint = new URL(originFor(Number(port)));
    endpoint.protocol = "ws:";
    endpoint.pathname = path;
    connection = await chromium.connectOverCDP(endpoint.href, { timeout: 3000 });
  }).toPass({ timeout: 30000 });

  const browser = connection!;
  const current = () => browser.contexts()[0]?.pages().find(
    (page) => page.url().startsWith(origin + "/"),
  );
  try {
    await expect.poll(() => !!current(), { timeout: 15000 }).toBe(true);
    return { browser, page: current()! };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

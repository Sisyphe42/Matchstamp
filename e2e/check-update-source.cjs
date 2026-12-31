// Included only in the temporary older launcher used by update:test.
(() => {
  const { readFileSync, writeFileSync, existsSync } = require("node:fs");
  const { dirname, join } = require("node:path");
  const source = (name) => join(dirname(process.execPath), name);
  globalThis.fetch = async (input, options) => {
    const { hostname, pathname } = new URL(input);
    if (hostname === "api.github.com" && pathname.endsWith("/releases/latest"))
      return Response.json(
        JSON.parse(readFileSync(source("latest.json"), "utf8")),
      );
    if (hostname !== "github.com") throw new Error("Unexpected update origin");
    if (pathname.endsWith("/SHA256SUMS.txt"))
      return new Response(readFileSync(source("SHA256SUMS.txt")));
    if (!pathname.endsWith(".zip")) throw new Error("Unexpected update asset");
    const bytes = readFileSync(source("asset.zip"));
    if (existsSync(source("pause-download"))) {
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(bytes.subarray(0, Math.ceil(bytes.length / 2)));
            options.signal.addEventListener(
              "abort",
              () => controller.error(options.signal.reason),
              { once: true },
            );
          },
        }),
      );
    }
    return new Response(bytes);
  };

  const processes = require("node:child_process");
  const spawn = processes.spawn;
  processes.spawn = (executable, args, options) => {
    const child = spawn(executable, args, options);
    if (args?.includes("--update-handoff")) {
      writeFileSync(source("child.pid"), String(child.pid));
      if (existsSync(source("refuse-port"))) {
        const send = child.send.bind(child);
        child.send = (message) =>
          send(message === "listen" ? "refuse" : message);
      }
    }
    return child;
  };
})();

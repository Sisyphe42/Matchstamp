import { parseArgs } from "node:util";
import { buildRuntime } from "./build";
import { createRuntimeServer, host, originFor } from "./server";

const { values } = parseArgs({
  options: { port: { type: "string", default: "4175" } },
});
const port = Number(values.port);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error("请使用 1 至 65535 之间的端口号。");
const html = await buildRuntime();
const { server, stop } = createRuntimeServer(html);
server.on("error", (error) => {
  console.error(
    "启动失败。请检查端口，或运行 npm run mcp -- --port 端口号。",
    error.message,
  );
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log("回场", originFor(port) + "/");
  console.log("MCP ", originFor(port) + "/mcp");
  console.log("在资料与设置 → 软件设置 → 外部 AI 中开启共享，保持该窗口打开。");
});
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

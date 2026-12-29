# 回场的本机 MCP 服务

`npm run mcp` 构建运行时前端，并用一个 Node 进程在 `127.0.0.1:4175` 提供回场和 `/mcp`。用 `npm run mcp -- --port 4180` 指定其他端口。程序不会自动换端口。浏览器按来源隔离 IndexedDB，换端口会打开另一份存储。

## 服务边界

根路径只返回构建好的单页。原有的社区读取和静态素材接口保留原权限，MCP 没有转发任意请求或读取磁盘的工具。常规 `npm run build` 仍生成禁止联网的离线版本。

外部客户端通过 Streamable HTTP 连接。每个获得授权的浏览器窗口单独持有一条 WebSocket，服务器用随机 Bearer 令牌找到该窗口。服务只在内存保存连接和待处理请求，令牌最多有效 30 分钟。关闭连接后立即撤销。服务器只监听 IPv4 回环，核对 Host 和浏览器 Origin。不接受查询参数里的令牌。

## 依据

- [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http.md) 规定了 HTTP 传输和来源校验。为了让同一进程同时接待浏览器和 MCP 客户端，使用独立路径并校验请求来源。
- [TypeScript SDK 的 Node.js 适配器](https://raw.githubusercontent.com/modelcontextprotocol/typescript-sdk/main/packages/middleware/node/README.md) 说明了 `toNodeHandler` 如何接入已有 HTTP 服务。使用它来共用端口和请求限制。
- [MCP Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md) 说明了工具输入、结构化结果和图片内容。查询同时返回结构化数据和文本，静帧单独作为图片块返回。
- [ws 的共享 HTTP 服务示例](https://github.com/websockets/ws/blob/master/README.md) 说明了 `noServer` 与 `handleUpgrade`。在升级前检查路径和来源，省去额外的监听端口。

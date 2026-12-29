# 内置 AI 复盘

局刻在提供页面的同一端口转发一次复盘请求。它不安装模型，不扫描档案目录，也不需要打开 MCP。局刻本机版、开发页和本机预览使用同一套接入逻辑。

## 模型设置

默认使用本机正在运行的 Ollama（`127.0.0.1:11434`）。先在 Ollama 下载适合本机内存的生成模型并启动服务。局刻只在连接时查询已安装模型和所选模型的能力，不触发下载。默认尝试列表中第一个符合本地模型条件的条目。如果选中了向量模型或想指定其他模型，设置 `MATCHSTAMP_AI_MODEL` 后重新连接。需要严格限制 Ollama 只在本地运行时，在启动 Ollama 前设置 `OLLAMA_NO_CLOUD=1`。

也可使用支持 Chat Completions 的服务。在 `局刻.exe` 旁放置 `.env`，从源码运行时放在仓库根目录。已有文件只需追加对应项。进程环境变量优先，连接时读取配置。更改环境变量后重启进程，更改文件后断开再连接。

| 变量 | 含义 |
| --- | --- |
| `MATCHSTAMP_AI_BASE_URL` | API 根地址，包含服务所需的版本路径，例如 `https://api.openai.com/v1`。局刻追加 `/chat/completions`。本机回环地址可用 HTTP，其他地址须用 HTTPS。 |
| `MATCHSTAMP_AI_MODEL` | 自定义接口必填，填写服务商给出的模型 ID。使用默认 Ollama 时可省略。 |
| `MATCHSTAMP_AI_API_KEY` | 自定义接口所需的 Bearer 密钥。免密服务可省略。只配置密钥不会自动选择云端服务。 |
| `MATCHSTAMP_AI_VISION` | 自定义接口填 `1` 才允许附图。默认 Ollama 按模型能力决定。 |

不要把密钥放进页面参数、`VITE_` 变量、插件、游戏档案或版本库。外部服务的用量、计费和数据保留由服务商决定。本机地址也可能是转发服务，请先核对实际数据去向。

## 接入约定

`POST /__matchstamp/ai` 仅接受本机同源、`application/json`、带 `X-Matchstamp-AI: 1` 的页面请求。浏览器不传接口地址、凭证、模型标识或任意消息列表。服务端固定目标，不跟随重定向。外部 MCP 的 Bearer 凭证不能用于这里。

1. `connect` 读取服务端配置，返回模型、主机、画面能力以及 30 分钟有效的临时会话。自定义服务在首次生成时才会收到请求。
2. `draft` 校验会话与[资料结构](../src/ai/protocol.ts)，将本次资料组织为单次请求，仅返回到 4000 字的纯文本建议。每个会话同时限一条，生成限时 120 秒，不自动重试。
3. `disconnect` 立即撤销会话并中止上游请求。服务端仅在内存中维护连接，不写入复盘或档案文件。已经发送给服务商的数据无法撤回。

## 参考

- [OpenAI · Create chat completion](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create/) 和 [Images and vision](https://developers.openai.com/api/docs/guides/images-vision) 用于核对单次消息、结果字段与 JPEG 数据格式。选择这套请求格式可以在多种兼容服务之间复用相同的复盘流程。
- [Ollama · OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility)、[List models](https://docs.ollama.com/api/tags) 和 [Show model details](https://docs.ollama.com/api-reference/show-model-details) 用于确定本机生成接口、枚举范围和画面能力。先检查已安装模型的能力可减少无效的图片传输。
- [Ollama · Local FAQ](https://docs.ollama.com/faq) 说明如何关闭 Ollama 的云功能，适用于仅允许本机处理的环境。

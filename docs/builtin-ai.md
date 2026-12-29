# 内置 AI 复盘

局刻在提供页面的同一端口转发一次复盘请求。它不安装模型，不扫描档案目录，也不需要打开 MCP。局刻本机版、开发页和本机预览使用同一套接入逻辑。

## 复盘一局

1. 在局刻本机版选择要复盘的档案。打开 **资料与设置 → 软件设置 → 内置 AI**，点 **连接内置 AI**。使用默认端口时也可以[直接打开设置](http://127.0.0.1:4175/#ai)。打开页面不会连接模型。
2. 核对接口所在主机、模型和画面能力，点 **发起复盘**。也可以在对局、打工、媒体详情或 **复盘** 页直接点 **AI 复盘**。选择器只列最近 30 条记录和前 20 份图片或录像，其他记录可从详情打开。
3. 写下想解决的问题，也可采用框内的默认问题。展开资料清单，确认要附带的统计、笔记和画面，然后点 **生成建议**。等待时可取消。未开启画面输入的模型可以分析文字、录像事件或你对画面的描述。
4. 核对原始资料，按需修改标题和正文。点 **保存建议** 后可从 **复盘** 页或原记录查看。录像建议带时间点，点击可跳转播放。放弃草稿、关闭弹窗都不会新增建议。

草稿中出现资料清单和已附笔记里没有的阿拉伯数字时，局刻会在本机提示核对。画面里的数字和训练目标也可能触发提示。这个检查只比较数字，不能验证数字对应的指标、因果关系或模型结论。

连接仅对当前窗口和档案有效。可在软件设置断开连接。切换档案、进入练习、刷新或关闭窗口会结束本次连接。再次连接不会恢复未保存的草稿。浏览器异常退出导致断开请求未送达时，服务端会话到期后释放。普通离线 HTML 和练习档案不提供生成入口。

## 每次发送的资料

| 对象 | 默认内容 | 按需勾选 |
| --- | --- | --- |
| 对局和打工 | 游戏名、问题、模式、场地、结果、已记录的个人或团队数据 | 当前档案同类记录最近 10 场的汇总、该条记录已保存的笔记 |
| 图片 | 游戏名、问题、素材类型 | 一张缩放预览、关联对局、已保存的笔记 |
| 录像 | 游戏名、问题、时长、播放位置。若有本机解析结果，会默认勾选解析线索，可取消 | 播放点附近最多 3 张静帧、当前位置关联的对局、已保存的笔记 |

笔记最多取前 2000 字，画面在浏览器中重编码为长边不超过 1280 像素的 JPEG。勾选后先在本机显示预览。录像解析线索包括整段事件与切镜数量、播放点前后 15 秒内最近的 10 个候选事件和所在候选片段。它们由[本机规则](video-analysis.md)产生。局刻不会向内置模型提供原文件、音轨、玩家名单、档案名、文件名、回放码、同步凭证或已有建议。问题、笔记、自定义名称和画面本身可能包含个人信息，提交前请核对。

只有确认保存的建议进入当前档案的 `aiReviews`。与外部建议一样，建议随档案备份，删除目标记录时一并清理。内置建议记录 `source: "builtin"` 和模型名，外部建议保持 `source: "external"`。临时会话、问题、画面和密钥不随备份导出。模型可能将你提交的信息写进正文，备份前请检查已保存的内容。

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

`POST /__matchstamp/ai` 仅接受本机同源、`application/json`、带 `X-Matchstamp-AI: 1` 的页面请求。外部 MCP 的 Bearer 凭证不能用于这里。服务端不跟随重定向。

[模型设置协议](../src/ai/settings.ts)和[本机存储](../mcp/preferences.ts)负责模型选择。`get_settings` 只返回地址、模型、能力开关、密钥状态和配置版本等非机密字段。只有 `list_models`、`test_model` 和 `save_settings` 接收显式填写的接口和新密钥。沿用密钥要求规范化后的完整 API 根地址一致，包含路径。`test_model` 只发一条固定文字，丢弃回复内容。保存和 `reset_settings` 会使旧连接失效。操作携带读取时的配置版本，其他窗口已修改时返回 409。

复盘请求不能更改接口、凭证和模型，也不接受任意消息列表。

1. `connect` 读取服务端配置，返回模型、主机、画面能力以及 30 分钟有效的临时会话。连接自定义服务时不进行额外的模型调用。
2. `draft` 校验会话与[资料结构](../src/ai/protocol.ts)，将本次资料组织为单次请求，仅返回最多 4000 字的纯文本建议。每个会话同时限一条，生成限时 120 秒，不自动重试。
3. `disconnect` 立即撤销会话并中止上游请求。服务端仅在内存中维护连接，不写入复盘或档案文件。已经发送给服务商的数据无法撤回。

浏览器用[运行时摘要](../src/runtime/records.ts)和[媒体读取](../src/runtime/media.ts)准备资料，使用[同一套写入校验](../src/runtime/write.ts)检查目标、录像时间和重复提交。保存仍由宿主的档案写入队列完成。模型没有工具调用或写入权限，页面收到持久化确认后才显示成功。冲突时按页面提示备份本次变更，再重新载入。

## 验证

`npm test` 覆盖私密字段、参数校验、会话、模型错误、取消和备份。`npm run ai:test` 使用回环临时端口、模拟模型、隔离浏览器和 FFmpeg 合成素材，覆盖生成与取消、手动保存、刷新回读、跨游戏与练习隔离、录像时间跳转和多窗口写入冲突。测试使用进程内配置，不读取真实模型来生成建议。

- 开发页运行 `npm run ai:test -- --dev`，本机预览运行 `npm run ai:test -- --preview`。
- Windows 本机版使用 Node.js 26 运行 `npm run build:app`，再运行 `npm run ai:test -- --app`。
- 离线版先运行 `npm run build`，再运行 `node e2e/settings.mjs`，确认网络策略和入口隔离。

## 参考

- [OpenAI · List models](https://developers.openai.com/api/reference/resources/models/methods/list/) 用于核对兼容服务的模型列表路径和 ID 字段。部分服务未开放列表接口，因此保留手动输入。
- [Microsoft · ProtectedData.Protect](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.protecteddata.protect?view=netframework-4.8.1) 和 [DataProtectionScope](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.dataprotectionscope?view=netframework-4.8.1) 用于核对 Windows 数据保护的附加参数和用户范围。选择当前用户范围并绑定接口地址，避免在配置文件中保存明文密钥。

- [OpenAI · Create chat completion](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create/) 和 [Images and vision](https://developers.openai.com/api/docs/guides/images-vision) 用于核对单次消息、结果字段与 JPEG 数据格式。选择这套请求格式可以在多种兼容服务之间复用相同的复盘流程。
- [Ollama · OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility)、[List models](https://docs.ollama.com/api/tags) 和 [Show model details](https://docs.ollama.com/api-reference/show-model-details) 用于确定本机生成接口、枚举范围和画面能力。先检查已安装模型的能力可减少无效的图片传输。
- [Ollama · Local FAQ](https://docs.ollama.com/faq) 说明如何关闭 Ollama 的云功能，适用于仅允许本机处理的环境。

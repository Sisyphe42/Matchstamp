# 内置 AI 复盘

Matchstamp 在提供页面的同一端口转发一次复盘请求。它不安装模型，不扫描档案目录，也不需要打开 MCP。Matchstamp 本机版、开发页和本机预览使用同一套接入逻辑。

[公开网页版](vercel.md)和离线 HTML 不提供模型配置或请求转发。需要 AI 时，先备份档案，再到本机版恢复并设置模型。模型配置单独迁移，密钥不会随档案上传或恢复。

从 [Windows 或 macOS 发行包](release.md#选择发行包)首次启动时，先安装所需的游戏插件或创建自建游戏。软件升级会断开当前模型连接，已保存的复盘建议随档案保留。换设备时请分别迁移[档案](../README.md#备份与迁移)和[模型配置](#导出和导入模型配置)。

## 复盘一局

1. 在 Matchstamp 本机版选择要复盘的档案。打开 **资料与设置 → 软件设置 → 内置 AI**，按需调整[模型设置](#模型设置)，再点 **连接内置 AI**。使用默认端口时也可以[直接打开设置](http://127.0.0.1:4175/#ai)。打开页面不会连接模型。
2. 核对接口所在主机、模型和画面能力，点 **发起复盘**。也可以在对局、打工、媒体详情或 **复盘** 页直接点 **AI 复盘**。选择器只列最近 30 条记录和前 20 份图片或录像，其他记录可从详情打开。
3. 写下想解决的问题，也可采用框内的默认问题。展开资料清单，确认要附带的统计、笔记和画面，然后点 **生成建议**。等待时可取消。未开启画面输入的模型可以分析文字、录像事件或你对画面的描述。
4. 核对原始资料，按需修改标题和正文。点 **保存建议** 后可从 **复盘** 页或原记录查看。录像建议带时间点，点击可跳转播放。放弃草稿、关闭弹窗都不会新增建议。

草稿中出现资料清单和已附笔记里没有的阿拉伯数字时，Matchstamp 会在本机提示核对。画面里的数字和训练目标也可能触发提示。这个检查只比较数字，不能验证数字对应的指标、因果关系或模型结论。

连接仅对当前窗口和档案有效。可在软件设置断开连接。切换档案、进入练习、刷新或关闭窗口会结束本次连接。再次连接不会恢复未保存的草稿。浏览器异常退出导致断开请求未送达时，服务端会话到期后释放。普通离线 HTML 和练习档案不提供生成入口。

## 每次发送的资料

| 对象 | 默认内容 | 按需勾选 |
| --- | --- | --- |
| 对局和打工 | 游戏名、问题、模式、场地、结果、已记录的个人或团队数据 | 当前档案同类记录最近 10 场的汇总、该条记录已保存的笔记 |
| 图片 | 游戏名、问题、素材类型 | 一张缩放预览、关联对局、已保存的笔记 |
| 录像 | 游戏名、问题、时长、播放位置。若有本机解析结果，会默认勾选解析线索，可取消 | 播放点附近最多 3 张静帧、当前位置关联的对局、已保存的笔记 |

笔记最多取前 2000 字，画面在浏览器中重编码为长边不超过 1280 像素的 JPEG。勾选后先在本机显示预览。录像解析线索包括整段事件与切镜数量、播放点前后 15 秒内最近的 10 个候选事件和所在候选片段。它们由[本机规则](video-analysis.md)产生。Matchstamp 不会向内置模型提供原文件、音轨、玩家名单、档案名、文件名、回放码、同步凭证或已有建议。问题、笔记、自定义名称和画面本身可能包含个人信息，提交前请核对。

只有确认保存的建议进入当前档案的 `aiReviews`。与外部建议一样，建议随档案备份，删除目标记录时一并清理。内置建议记录 `source: "builtin"` 和模型名，外部建议保持 `source: "external"`。临时会话、问题、画面和密钥不随备份导出。模型可能将你提交的信息写进正文，备份前请检查已保存的内容。

## 模型设置

在 **软件设置 → 内置 AI → 模型设置** 选择接口。未连接时，也可以从 **AI 复盘** 弹窗打开。所有游戏和档案共用本机当前系统用户的配置。无需编辑文件或重启 Matchstamp。

接口地址填 API 根地址，包含服务要求的版本路径，例如 `https://api.openai.com/v1` 或 `https://api.anthropic.com/v1`。Matchstamp 按所选模式追加路径。只填密钥本身，免密服务可以留空。

| 接口模式 | 复盘路径 | 认证 |
| --- | --- | --- |
| OpenAI（默认） | `/chat/completions` | Bearer 密钥，适用于 Chat Completions 兼容服务 |
| Responses | `/responses` | Bearer 密钥，使用 Responses 输入和输出格式 |
| Anthropic | `/messages` | `x-api-key` 和 `anthropic-version` 版本头 |

想用本地模型时，选择 **OpenAI → 本机 Ollama**。默认地址为 `http://127.0.0.1:11434`，只接受本机根地址。先在 Ollama 下载生成模型并启动服务，Matchstamp 不会触发下载。模型 ID 留空时尝试列表中的第一个本地模型。未保存任何配置也未设置环境变量时，直接点 **连接内置 AI** 仍会尝试本机 Ollama。如需限制 Ollama 只在本地运行，在启动 Ollama 前设置 `OLLAMA_NO_CLOUD=1`。

1. 点 **获取模型**，从列表选择支持对话的模型。三个接口模式均通过 `/models` 查询，服务未提供列表时可手填模型 ID。本机 Ollama 单独查询已安装模型。
2. 需要视觉输入且模型支持时，勾选 **允许附带图片和录像静帧**。Ollama 会自动检测画面能力。每次复盘仍需另行选择画面。
3. 可选 **测试模型**。Matchstamp 用当前表单中的地址、凭证和模型发一条固定短消息，不发送档案资料。测试只检查文字回复，服务商可能计费。测试和获取列表都不会保存设置。
4. 点 **保存配置**，再点 **连接内置 AI**。每个模式独立保留上一次保存的配置，保存时只更新并启用当前选择。保存、导入或恢复默认会结束本机服务的旧模型连接，已有 MCP 授权保持不变。遇到窗口间的修改冲突请重新打开模型设置。

### 配置和密钥的保存范围

前端保存的配置优先于环境配置。Windows 默认保存在 `%LOCALAPPDATA%\Matchstamp\ai.json`，其他系统默认保存在 `~/.config/matchstamp/ai.json`。测试进程可通过 `MATCHSTAMP_AI_SETTINGS_DIR` 指定独立目录。文件不会随档案备份或删除，浏览器不把密钥写入应用存储。

- Windows 本机版默认勾选 **记住密钥**，使用当前 Windows 用户的数据保护功能加密保存。取消勾选或在其他系统使用时，密钥只保留在本次服务进程内，重启后需重新输入或移除。
- 再次打开时，密钥框只显示保存状态。留空沿用已有密钥，输入新值可替换。点击 **移除密钥** 后保存可改为免密。切换模式、修改 API 根地址或版本路径时，Matchstamp 不会转发原密钥。旧版的 OpenAI 兼容配置继续使用 `compatible` 标识和原加密密钥。
- **恢复默认** 会在确认后删除所有模式的本机配置和已保存密钥，重新采用环境配置。保存、导入、移除和恢复均不修改 `.env` 文件。

### 导出和导入模型配置

在 **模型设置** 点 **导出配置**。文件包含上次保存的接口、模型、画面选项与启用状态。未保存的修改、档案、环境变量及临时密钥不会导出。

- 默认下载不含密钥的 JSON 文件。接口地址和模型名可见，请按需分享。
- 要迁移密钥，勾选 **包含密钥**，设置并确认至少 12 个字符的独立口令。文件内容会整体加密。口令无法找回，请与文件分开保管。仅有已加密保存在软件中的密钥可以随配置导出。
- 在目标电脑点 **导入配置**，选择文件，加密文件需输入原口令。点 **预览配置** 核对每个接口的地址、模型、密钥变化和将启用的模式。点 **确认导入** 后，密钥用当前 Windows 用户重新加密，导入期间不会访问模型。
- 文件未包含的模式保持不变。导入的模式若未携带密钥，只有本机保存过同一模式和完整地址时才保留原密钥。地址变更会移除该模式原有的密钥。口令错误、文件损坏或配置版本冲突时不会写入。

### 可选的环境配置

如需预设默认值，可在 `Matchstamp.exe` 旁放置 `.env`，从源码运行时放在仓库根目录。进程环境变量优先于文件。更改进程环境变量后重启进程，更改文件后断开再连接。如果已在前端保存配置，可通过 **恢复默认** 切回环境配置。

| 变量 | 含义 |
| --- | --- |
| `MATCHSTAMP_AI_MODE` | `openai`（默认）、`responses` 或 `anthropic`。 |
| `MATCHSTAMP_AI_BASE_URL` | API 根地址，包含服务所需的版本路径。本机回环地址可用 HTTP，其他地址须用 HTTPS。 |
| `MATCHSTAMP_AI_MODEL` | 自定义接口必填，填写服务商给出的模型 ID。使用默认 Ollama 时可省略。 |
| `MATCHSTAMP_AI_API_KEY` | 所选模式的密钥。免密服务可省略。只配置密钥不会自动选择云端服务。 |
| `MATCHSTAMP_AI_VISION` | 自定义接口填 `1` 才允许附图。默认 Ollama 按模型能力决定。 |

不要把密钥放进页面参数、`VITE_` 变量、插件、游戏档案或版本库。外部服务的用量、计费和数据保留由服务商决定。本机地址也可能是转发服务，请先核对实际数据去向。

## 接入约定

`POST /__matchstamp/ai` 仅接受本机同源、`application/json`、带 `X-Matchstamp-AI: 1` 的页面请求。外部 MCP 的 Bearer 凭证不能用于这里。服务端不跟随重定向。

[模型设置协议](../src/ai/settings.ts)和[本机存储](../mcp/preferences.ts)负责模型选择。`get_settings` 只返回地址、模型、能力开关、密钥状态和配置版本等非机密字段。只有 `list_models`、`test_model` 和 `save_settings` 接收表单中填写的接口和新密钥。沿用密钥要求模式及规范化后的完整 API 根地址一致，包含路径。`test_model` 只发一条固定文字，丢弃回复内容。

[配置文件协议](../src/ai/transfer.ts)区分普通文件与口令加密文件。`export_settings` 要求明确选择是否包含密钥。`preview_settings` 返回可见配置和密钥变更类型。`import_settings` 在[服务端](../mcp/settings-file.ts)重新校验文件，用当前系统用户重新加密后再替换配置。预览和导出不改变连接。保存、导入和 `reset_settings` 会使旧连接失效。操作携带读取时的配置版本，其他窗口已修改时返回 409。

复盘请求不能更改接口、凭证和模型，也不接受任意消息列表。

1. `connect` 读取服务端配置，返回模式、模型、主机、画面能力以及 30 分钟有效的临时会话。连接自定义服务时不进行额外的模型调用。
2. `draft` 校验会话与[资料结构](../src/ai/protocol.ts)，将本次资料组织为单次请求，仅返回最多 4000 字的纯文本建议。每个会话同时限一条，生成限时 120 秒，不自动重试。
3. `disconnect` 立即撤销会话并中止上游请求。服务端仅在内存中维护连接，不写入复盘或档案文件。已经发送给服务商的数据无法撤回。

浏览器用[运行时摘要](../src/runtime/records.ts)和[媒体读取](../src/runtime/media.ts)准备资料，使用[同一套写入校验](../src/runtime/write.ts)检查目标、录像时间和重复提交。保存仍由宿主的档案写入队列完成。模型没有工具调用或写入权限，页面收到持久化确认后才显示成功。冲突时按页面提示备份本次变更，再重新载入。

## 验证

`npm test` 覆盖旧版升级、三种模式的文字与图片格式、密钥隔离、临时密钥失效、Windows 加密读写、文件损坏与口令错误、会话撤销和备份。`npm run ai:test` 使用临时端口和配置目录、模拟模型、隔离浏览器和 FFmpeg 合成素材。它检查模式选择、实际复盘请求、普通及加密配置文件的下载与恢复、测试和取消、手动保存、刷新回读、跨游戏与练习隔离、录像时间跳转和多窗口冲突。测试不会向真实外部模型发送资料。

- 开发页运行 `npm run ai:test -- --dev`，本机预览运行 `npm run ai:test -- --preview`。
- Windows 本机版使用 Node.js 26 运行 `npm run build:app`，再运行 `npm run ai:test -- --app`。
- 离线版先运行 `npm run build`，再运行 `node e2e/settings.mjs`，确认网络策略和入口隔离。

## 参考

- [Node.js · Crypto](https://nodejs.org/api/crypto.html)、[OWASP · Cryptographic Storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html) 和 [Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) 用于核对认证加密、随机盐和口令派生参数。含密钥的配置文件使用 scrypt（N=32768、r=8、p=3）和 AES-256-GCM，便于跨设备转移并在导入前发现口令错误或文件损坏。
- [OpenAI · Create a model response](https://developers.openai.com/api/reference/resources/responses/methods/create) 用于核对 Responses 请求的 `input`、`instructions`、`store` 和 `output`。Matchstamp 关闭结果存储，只读取已完成消息中的文字，避免把推理过程或工具调用当成复盘。
- [Claude · API overview](https://platform.claude.com/docs/en/api/overview)、[API versions](https://platform.claude.com/docs/en/api/versioning) 和 [List Models](https://platform.claude.com/docs/en/api/models/list) 用于核对密钥头、版本头和模型列表。Anthropic 模式使用 `2023-06-01` 版本头以兼容沿用这一版本的网关。
- [Claude · Create a Message](https://platform.claude.com/docs/en/api/messages/create) 和 [Vision](https://platform.claude.com/docs/en/build-with-claude/vision) 用于核对顶层系统指令、图片块和停止原因。按内容块提取文字并检查停止原因，可以拒绝截断结果和工具调用。
- [OpenAI · List models](https://developers.openai.com/api/reference/resources/models/methods/list/) 用于核对兼容服务的模型列表路径和 ID 字段。部分服务未开放列表接口，因此保留手动输入。
- [Microsoft · ProtectedData.Protect](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.protecteddata.protect?view=netframework-4.8.1) 和 [DataProtectionScope](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.dataprotectionscope?view=netframework-4.8.1) 用于核对 Windows 数据保护的附加参数和用户范围。选择当前用户范围并绑定接口地址，避免在配置文件中保存明文密钥。

- [OpenAI · Create chat completion](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create/) 和 [Images and vision](https://developers.openai.com/api/docs/guides/images-vision) 用于核对单次消息、结果字段与 JPEG 数据格式。选择这套请求格式可以在多种兼容服务之间复用相同的复盘流程。
- [Ollama · OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility)、[List models](https://docs.ollama.com/api/tags) 和 [Show model details](https://docs.ollama.com/api-reference/show-model-details) 用于确定本机生成接口、枚举范围和画面能力。先检查已安装模型的能力可减少无效的图片传输。
- [Ollama · Local FAQ](https://docs.ollama.com/faq) 说明如何关闭 Ollama 的云功能，适用于仅允许本机处理的环境。

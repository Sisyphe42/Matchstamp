# Matchstamp 开发约定

以下约定适用于整个 Matchstamp 仓库。

## 品牌

- 用户明确指定其他名称之前，产品名只用 Matchstamp。界面、文档、辅助文本、导出文件名和发布产物均遵守这项约定。保留已有存储键与协议标识，兼容历史档案。
- 界面和项目首页统一使用[英文标志](brand/README.md)。Mlogo 包含 M 和上方橙色标记。英文标志为 Mlogo 加 `atchstamp`，首字母只出现一次。仅在方形图标、收起的侧栏等紧凑位置使用 Mlogo。中文标志保留在品牌包中，暂不展示。界面与文档不加标语。

## 版本

- 应用版本统一取自根目录 [package.json](package.json) 的 `version`。[前端构建](vite.config.ts)只注入版本字符串，[软件设置](src/AppSettings.tsx)显示时添加 `v` 前缀。[MCP 服务](mcp/tools.ts)握手和 [Windows 文件属性](mcp/windows.ts)使用原始版本号。修改后重新构建各版本，保持档案、模型配置和插件协议各自的版本标识。

## 游戏接入

- 《斯普拉遁 3》作为 SDK v3 `module` 插件位于 [plugins/splatoon3/](plugins/splatoon3/plugin.json)。公开预装版、离线版和开发预览通过 [src/bootstrap.ts](src/bootstrap.ts) 加载，Node 测试通过 [src/bootstrapCore.ts](src/bootstrapCore.ts) 注册。桌面客户端仅携带[发行包清单](docs/game-plugins.md#桌面版插件列表)，用户确认后安装独立插件。宿主注册表 [src/host/registry/builtins.ts](src/host/registry/builtins.ts) 不静态引用具体游戏插件。预装版保持 2B 严格移除，仅能通过外部 `.mspkg` 上传、开发目录同步或 HTTPS URL 重新安装。各版均保留已有档案和媒体并显示缺失提示。
- 宿主核心、设置、引导、媒体库和 AI/MCP 适配层保持与具体游戏解耦，通过 [sdk/v3/](sdk/v3/index.ts) 契约与 [HostRuntimeShared](src/host/registry/loader.ts) 共享运行时协作。静态边界由 [架构守卫测试](tests/architecture-boundary.test.ts) 自动校验。
- 内置游戏、自建游戏、插件摘要和外部助手按需复用[分析函数](sdk/analysis.ts)。档案未设置 `Profile.game` 时，[`gameId()`](src/games.ts) 返回 `splatoon3`。保留该标识、`VaultV2` 迁移（兼容 v1/v2 备份）及 Hash 路由 `#/g/<gameId>/p/<profileId>/<page>`，不能用游戏名、皮肤或插件 ID 判断档案归属。
- 给自建游戏增加专属页面、手记默认值或入门引导时，优先使用[游戏插件 SDK](docs/game-plugins.md)。插件可以自定页面内容和交互。侧栏、总览入口、随页讲解和引导目标通过清单接入。
- 如果插件缺少必要能力，先分清哪些操作由宿主完成，哪些数据可以按权限提供。可复用的能力通过公开接口扩展，避免在宿主里按某个插件的 ID 写特例。

## 设置与数据

- 档案资料只管理当前档案，游戏设置管理同一游戏的共用项，软件设置管理所有游戏共用的偏好。插件设置独立展示，按「当前档案」和「游戏共用」分组。切换到自建游戏后，检查各入口都没有沿用《斯普拉遁 3》的同步、打工和专属引导。
- 插件读取对局摘要需要清单声明和当前档案授权。练习只使用临时档案。新增持久化字段时明确归属、删除时机和备份范围，保持插件本机数据与档案备份分离。

## 内置 AI、外部 AI 和 MCP

- [本机版](docs/runtime-mcp.md)、开发页、演示页和本机预览共用[同端口接入](mcp/endpoint.ts)，在软件设置启停 MCP。启动页面、打开 `#mcp` 或启用插件均不授权。最后一个窗口停止共享时停用 `/mcp`。普通离线构建继续禁止联网。游戏插件授权、外部助手会话和社区同步凭证相互独立。
- 增加工具时同步[输入协议](src/runtime/protocol.ts)、[工具注册](mcp/tools.ts)、[浏览器分发](src/runtime/session.ts)、权限界面和开发文档。参数在服务端和浏览器分别校验。只操作当前窗口授权的档案，逐字段构造响应。使用浏览器现有保存队列，收到持久化确认再返回成功。
- 录像事件和统计仍由本机确定性规则生成。AI 建议单独标明来源，不覆盖手记、原始检测和结算。图片预览、录像静帧、原文件、添加素材和写入各自检查授权。使用临时端口、合成素材和隔离浏览器执行 `npm run mcp:test`，验收切换档案、进入练习、撤销权限和写入冲突。
- 改动启动入口时，按需用 `npm run mcp:test -- --dev` 和 `npm run mcp:test -- --preview` 验证本机页面。Windows 本机版用 `npm run build:app` 打包，再运行 `npm run mcp:test -- --app`。离线页面用 `node e2e/settings.mjs` 检查断网限制。
- [内置 AI](docs/builtin-ai.md)与 MCP 共用端口，连接、授权和凭证相互独立。打开 `#ai` 只进入设置。浏览器逐字段准备[复盘资料](src/ai/evidence.ts)，生成前可核对。笔记与画面默认关闭，不发送原件、音轨、既有建议或档案标识。模型只返回草稿，用户确认后复用[建议写入](src/runtime/write.ts)和档案保存队列。
- [模型设置](src/ai/ModelSettings.tsx)由本机所有档案共用。按[设置协议](src/ai/settings.ts)区分 OpenAI（默认，旧标识 `compatible`）、Responses、Anthropic 三种模式。本机 Ollama 通过 OpenAI 模式接入。只有模式和完整 API 根地址都一致才可沿用密钥。列表、测试、生成使用同一模式的认证与请求格式。测试只发固定文字。连接和复盘请求不得覆盖接口、模型或密钥。
- 密钥由[本机服务](mcp/preferences.ts)加密保存，禁止回传明文、写入前端存储或档案备份。只有用户明确选择包含密钥且提供独立口令时，[配置导出](src/ai/transfer.ts)才可包含已持久化的密钥，整个文件内容必须[加密并验证完整性](mcp/settings-file.ts)。不导出环境密钥和临时密钥。导入先预览，确认后重新加密并一次写入。保存、导入或重置配置使旧连接失效。
- 更改内置 AI 时同步[双端协议](src/ai/protocol.ts)、配置界面、资料预览和测试。`npm run ai:test` 使用隔离浏览器、临时配置目录、模拟模型和合成素材，支持 `-- --dev`、`-- --preview`、`-- --app`。验证页面和请求时避免向真实外部模型发送数据。

## 公开网页版

- [Vercel 发布](docs/vercel.md)与 [Cloudflare Workers 发布](docs/cloudflare-workers.md)并行使用 `npm run build:web`。静态产物只有 `dist-web/index.html`，另部署[日程共享缓存函数](api/schedules.ts)与[只读上传编号函数](api/stat-uploads.ts)（Cloudflare Workers 经 [`worker/index.ts`](worker/index.ts) 与 [`wrangler.json`](wrangler.json) 复用同一处理逻辑，并关闭观测日志）。各版本共用仓库[内置图片](plugins/splatoon3/assets/previewImages.ts)、[纹理](plugins/splatoon3/assets/previewTextures.css)与[字体版权文件](plugins/splatoon3/licenses/SplatoonFonts.txt)。本机扩展包 `splat-assets/`、个人录像和本地构建产物不得上传。新增素材时同步[署名与范围](ASSETS.md#公开网页版)、[产物校验](scripts/check-web.mjs)（含三处 CSP 一致性与 Cloudflare 25 MiB 单文件上限）和 [CLI 上传清单](.vercelignore)。
- 网页版支持长期记录。不得读取本机插件、环境密钥、演示录像或运行时配置。用户选择的本地录像可在浏览器内播放和解析，原件不上传。界面与 README 明示缓存和网站数据可能被自动清理，说明持久存储及备份范围。
- 公开战绩由用户主动从 stat.ink 和 Splashcat 匿名直读。Sendou 令牌只发往官方查询接口。仅用户阅读说明并选择密钥核对后，才可经同站函数把 stat.ink 密钥转给两个固定的上传编号接口。禁止保存、记录或回显密钥。页面和 Vercel 的连接白名单同步更新，未知路径返回 404。
- 网页社区凭证默认临时使用，明确保存时按档案与来源[在浏览器加密](src/webCredentials.ts)。口令不持久化、不上传，凭证不进档案或备份。关闭窗口、切换来源后锁定，删除档案时清除对应密文。普通离线版保持断网。改动公开入口时执行 `node e2e/web.mjs`，发布后带正式地址复测。跨版本共用界面仍按本机流程回归。

## 修改 SDK

- 软件、插件和档案按[版本兼容约定](docs/compatibility.md)分别演进。新插件在 `plugin.json` 声明 `compatibility`，包括自定义沙箱插件。使用 [SDK 版本检查](sdk/v3/compatibility.ts)和[宿主设置检查](src/host/registry/compatibility.ts)，禁止按插件名或软件版本号猜测数据结构。改动存储格式先增加旧样本、迁移和拒绝未来版本写入的测试，保留已有样本。
- 修改软件版本、插件清单或档案时运行 `npm run test:compat`。涉及加载、升级或持久化时，构建客户端并执行 `npm run migration:test`、`npm run plugin:update:test` 与 `npm run update:test`。Windows 发行变更另用 `npm run scoop:test` 验证。

- 清单变更同步类型、校验、Schema 和脚手架示例。页面 API 变更同步[类型声明](sdk/matchstamp.d.ts)、[页面运行时](sdk/runtime.js)和[宿主校验](src/plugins/bridge.ts)。同时更新开发指南和相关测试，检查 v1 清单与已有引导进度的兼容性。
- [强制要求](docs/game-plugins.md#强制要求)写明执行位置和失败行为。没有 CI 时也应能在本机复现。把风格和交互建议放在[可选设计建议](docs/game-plugin-guidance.md)，保持 `npm run plugin:advice` 的建议不阻断验收。
- 验证范围随改动选择。`npm test` 覆盖数据与接口，`npm run plugin:verify` 验收插件。改动共用导航、设置或引导时，先构建，再按[开发和验证](README.md#开发和验证)复测内置游戏和自建游戏。

# Matchstamp 开发约定

以下约定适用于整个 Matchstamp 仓库。

## 品牌

- 用户明确指定其他名称之前，产品名只用 Matchstamp。界面、文档、辅助文本、导出文件名和发布产物均遵守这项约定。保留已有存储键与协议标识，兼容历史档案。
- 界面和项目首页统一使用[英文标志](brand/README.md)。Mlogo 包含 M 和上方橙色标记。英文标志为 Mlogo 加 `atchstamp`，首字母只出现一次。仅在方形图标、收起的侧栏等紧凑位置使用 Mlogo。中文标志保留在品牌包中，暂不展示。界面与文档不加标语。

## 版本

- 应用版本统一取自根目录 [package.json](package.json) 的 `version`。[前端构建](vite.config.ts)只注入版本字符串，[软件设置](src/AppSettings.tsx)显示时添加 `v` 前缀。[MCP 服务](mcp/tools.ts)握手和 [Windows 文件属性](scripts/desktop/windows.ts)使用原始版本号。修改后重新构建各版本，保持档案、模型配置和插件协议各自的版本标识。
- [软件](.github/workflows/release.yml)、[内置插件](.github/workflows/plugin-release.yml)与 [SDK](.github/workflows/sdk-release.yml) 独立发布。软件只含桌面包、无预装插件的 web.zip、Scoop 清单和摘要。插件按自身版本独立建稿，清单声明宿主范围。SDK 版本来自 [SDK 包](sdk/package.json)，只发 GitHub Packages。
- [发行工作流](docs/release.md#github-release)始终构建已验证的标签提交。软件或插件标签通过验收后自动创建草稿，只有取得单独的正式发布授权才可手动选择 `publish`。从 `main` [补建或核对草稿](docs/release.md#从主分支恢复发布)时指定已有标签，不移动标签、不覆盖已有说明或附件。发布任务只处理经过校验的附件和远端附注，独立插件发布保留 `--latest=false`。联网首装和更新优先使用独立发布的兼容插件，缺少可用版本时只允许[拆分前的已发布附件](docs/release.md#独立发布插件)作为过渡来源。本地验收镜像的版本不能限制线上选包。修改流程时同步运行[发布回归](tests/release-workflow.test.ts)和版本检查。

## 单仓库的依赖边界

- 代码在同一个仓库维护，仍按独立模块开发。先确定改动的所有者。宿主、插件、数据集、SDK、发行格式和构建工具各管一层。禁止相对路径、类型引用、别名、动态导入、样式或资源路径绕过这些边界。
- 宿主负责窗口、档案、权限、设置、安装、通用媒体与分析。前端 `src/` 不能导入具体插件、本机服务或构建脚本。本机适配层 `mcp/`、`server/` 只通过审核后的服务清单连接插件。需要新能力时先扩展 [SDK](sdk/AGENTS.md)，再由宿主注入，禁止按游戏或供应商写特例。
- [插件](plugins/AGENTS.md)只依赖自身、允许的第三方依赖和公开 SDK。清单、声明、文档、测试说明、专用工具和许可随插件维护。原始数据、字典及素材只能由所属插件解释。禁止宿主、通用工具或其他插件跨目录借用数据。
- [构建与发行工具](scripts/AGENTS.md)只通过清单和显式入口选择插件。`distribution/` 保存发行格式和完整性校验，不依赖应用、插件或脚本。业务代码不得反向导入工具、示例或测试。跨层集成仅放在组合入口、`tests/` 和 `e2e/`。
- [架构守卫](tests/architecture-boundary.test.ts)检查依赖方向、数据集和历史读取范围。修改模块边界运行 `npm run test:boundaries`、`npm run test:compat`。新增入口必须说明用途、更新测试并验证拒绝越界的用例。不要扩大旧版兼容例外来接入新代码。

## 文档归属

- 根 README 只在插件列表列名称与链接。根目录、`docs/`、SDK 和工具说明只介绍通用行为、契约和流程。使用抽象示例，具体玩法、接口、凭证、迁移差异、数据来源、截图、授权与版权说明放进插件自己的目录。示例的操作步骤随示例维护。
- 站点文档只说明平台设置、接入方式和通用验收。插件的服务路由、处理器名称、专用域名和运行时选项随插件维护。[文档测试](tests/documentation.test.ts)从发行插件和服务清单读取检查项，修改接线时一并复验。
- 新增或移动文档时更新相对链接、插件入口、许可文件清单和适用的 `AGENTS.md`。文档使用当前产品名。历史存储键和协议别名只保留在兼容实现及其回归测试中。

## 游戏接入

- 预装网页、离线版和开发预览通过 [引导模块](src/bootstrap.ts) 加载，Node 集成测试通过 [测试入口](tests/bootstrapCore.ts) 注册。桌面客户端仅携带[发行清单](docs/game-plugins.md#桌面版插件列表)和审核过的服务，用户确认后再安装模块。预装插件移除后只能通过外部 `.mspkg`、开发目录同步或 HTTPS 地址重装。保留档案和媒体，显示缺失提示。
- [宿主注册表](src/host/registry/builtins.ts)不静态引用具体游戏。由[共享运行时](src/host/registry/sharedModules.ts)提供 SDK 和服务，既有二进制兼容别名不能用于新插件。
- 内置游戏、自建游戏、插件摘要和外部助手按需复用[分析函数](sdk/analysis.ts)。未设置 `Profile.game` 的旧档案按[兼容契约](sdk/compat/games.ts)归属。保留历史标识、`VaultV2` 迁移、v1/v2 备份以及 Hash 路由 `#/g/<gameId>/p/<profileId>/<page>`，禁止用显示名、主题或插件 ID 推断档案归属。
- 给自建游戏增加专属页面、手记默认值或入门引导时，优先使用[游戏插件 SDK](docs/game-plugins.md)。插件可以自定页面内容和交互。侧栏、总览入口、随页讲解和引导目标通过清单接入。

## 设置与数据

- 档案资料只管理当前档案，游戏设置管理同一游戏的共用项，软件设置管理所有游戏共用的偏好。插件设置独立展示，按「当前档案」和「游戏共用」分组。切换到自建游戏后，检查各入口都没有残留其他游戏的同步、专属记录或引导。
- 插件读取对局摘要需要清单声明和当前档案授权。练习只使用临时档案。新增持久化字段时明确归属、删除时机和备份范围，保持插件本机数据与档案备份分离。

## 内置 AI、外部 AI 和 MCP

- 发行程序使用独立桌面窗口，Windows 必须是 GUI 子系统，macOS 使用应用包。启动和升级均不得拉起控制台或自动打开浏览器。轻量模式释放视图及缓存，保留档案和安装记录。更新原生入口时运行 `npm run window:test`。
- Windows 的模型设置、浏览器访问、WebView2、插件与缓存遵守[同一渠道的数据目录](docs/release.md#windows-数据目录)。普通版保留本机目录，Scoop 使用清单持久链接。切换渠道不隐式复制档案或凭证。调整后运行 `npm run scoop:test` 检查真实窗口和升级。
- 托盘保持紧凑的自绘文字菜单，软件版本和插件管理列表中的已安装数量放在同一行。桌面页面通过[托盘状态](src/desktopTray.ts)只传递数量、语言和配色，不能发送窗口命令。轻量模式打开托盘不得重建 WebView。首次启动和恢复默认设置时跟随系统配色，保留用户明确选择的浅色或深色。
- [浏览器访问](docs/runtime-mcp.md#浏览器访问与本机权限)默认关闭。桌面窗口独占管理接口，本机和局域网入口仅提供已授权的页面和插件目录下载，禁止转发本机凭证、模型、MCP、更新安装和本机文件接口。保留旧浏览器的同源档案，切换访问范围、端口、密钥或重启后使旧会话失效。更改时执行 `npm run browser:test`。
- [本机版](docs/runtime-mcp.md)、开发页、演示页和本机预览共用[同端口接入](mcp/endpoint.ts)，在软件设置启停 MCP。启动页面、打开 `#mcp` 或启用插件均不授权。最后一个窗口停止共享时停用 `/mcp`。普通离线构建继续禁止联网。游戏插件授权、外部助手会话和社区同步凭证相互独立。
- 增加工具时同步[输入协议](src/runtime/protocol.ts)、[工具注册](mcp/tools.ts)、[浏览器分发](src/runtime/session.ts)、权限界面和开发文档。参数在服务端和浏览器分别校验。只操作当前窗口授权的档案，逐字段构造响应。使用浏览器现有保存队列，收到持久化确认再返回成功。
- 录像事件和统计仍由本机确定性规则生成。AI 建议单独标明来源，不覆盖手记、原始检测和结算。图片预览、录像静帧、原文件、添加素材和写入各自检查授权。使用临时端口、合成素材和隔离浏览器执行 `npm run mcp:test`，验收切换档案、进入练习、撤销权限和写入冲突。
- 改动启动入口时，按需用 `npm run mcp:test -- --dev` 和 `npm run mcp:test -- --preview` 验证本机页面。Windows 本机版用 `npm run build:app` 打包，再运行 `npm run mcp:test -- --app`。离线页面用 `node e2e/settings.mjs` 检查断网限制。
- [内置 AI](docs/builtin-ai.md)与 MCP 共用端口，连接、授权和凭证相互独立。打开 `#ai` 只进入设置。浏览器逐字段准备[复盘资料](src/ai/evidence.ts)，生成前可核对。笔记与画面默认关闭，不发送原件、音轨、既有建议或档案标识。模型只返回草稿，用户确认后复用[建议写入](src/runtime/write.ts)和档案保存队列。
- [模型设置](src/ai/ModelSettings.tsx)由本机所有档案共用。按[设置协议](src/ai/settings.ts)区分 OpenAI（默认，旧标识 `compatible`）、Responses、Anthropic 三种模式。本机 Ollama 通过 OpenAI 模式接入。只有模式和完整 API 根地址都一致才可沿用密钥。列表、测试、生成使用同一模式的认证与请求格式。测试只发固定文字。连接和复盘请求不得覆盖接口、模型或密钥。
- 密钥由[本机服务](mcp/preferences.ts)加密保存，禁止回传明文、写入前端存储或档案备份。只有用户明确选择包含密钥且提供独立口令时，[配置导出](src/ai/transfer.ts)才可包含已持久化的密钥，整个文件内容必须[加密并验证完整性](mcp/settings-file.ts)。不导出环境密钥和临时密钥。导入先预览，确认后重新加密并一次写入。保存、导入或重置配置使旧连接失效。
- 更改内置 AI 时同步[双端协议](src/ai/protocol.ts)、配置界面、资料预览和测试。`npm run ai:test` 使用隔离浏览器、临时配置目录、模拟模型和合成素材，支持 `-- --dev`、`-- --preview`、`-- --app`。验证页面和请求时避免向真实外部模型发送数据。

## 公开网页版

- [Vercel 开发站](docs/vercel.md)跟随 `main`。[Cloudflare 正式站](docs/cloudflare-workers.md)在软件成为 Latest 或内置插件稳定版发布后[自动部署](.github/workflows/cloudflare.yml)。使用 Latest 软件与各插件最高兼容正式标签的对应目录，部署前重验来源。草稿、预发布、SDK 和普通分支推送不切换正式站。保留现有域名和存储位置。正式环境凭据只在上传已打包的 Worker 时使用。
- GitHub Deployments 分别记录开发和正式环境。核对目标提交、软件和插件版本、插件声明的同站匿名请求后才标为成功。修改发布入口时覆盖 GitHub 网页发布和仓库工作流发布两条路径，运行[发布回归](tests/release-workflow.test.ts)。补部署前再次核对 Latest 和标签，不移动已有标签。
- 网页版支持长期记录。不得读取本机插件、环境密钥、演示录像或运行时配置。用户选择的本地录像可在浏览器内播放和解析，原件不上传。界面与 README 明示缓存和网站数据可能被自动清理，说明持久存储及备份范围。
- 两站共用 `npm run build:web` 和 `dist-web/index.html`。同站服务经 [Vercel 入口](api/)、[Worker 入口](worker/index.ts)和[已审核清单](plugins/webServices.ts)接入。未知路径返回 404。服务只允许声明的路径、请求和来源。禁止记录、持久化、回显密钥或隐式转发凭证。关闭 Worker 观测日志。变更服务或素材时复核 [CSP 与 25 MiB 上限](scripts/check-web.mjs)、[构建清单](.vercelignore)和[许可范围](ASSETS.md)。
- 网页社区凭证默认临时使用，明确保存时按档案与来源[在浏览器加密](src/webCredentials.ts)。口令不持久化、不上传，凭证不进档案或备份。关闭窗口、切换来源后锁定，删除档案时清除对应密文。普通离线版保持断网。改动公开入口时执行 `node e2e/web.mjs`，发布后带正式地址复测。跨版本共用界面仍按本机流程回归。

## 修改 SDK

- 软件、插件和档案按[版本兼容约定](docs/compatibility.md)分别演进。新插件在 `plugin.json` 声明 `compatibility`，包括自定义沙箱插件。使用 [SDK 版本检查](sdk/v3/compatibility.ts)和[宿主设置检查](src/host/registry/compatibility.ts)，禁止按插件名或软件版本号猜测数据结构。改动存储格式先增加旧样本、迁移和拒绝未来版本写入的测试，保留已有样本。
- 修改软件版本、插件清单或档案时运行 `npm run test:compat`。涉及加载、升级或持久化时，构建客户端并执行 `npm run migration:test`、`npm run plugin:update:test` 与 `npm run update:test`。Windows 发行变更另用 `npm run scoop:test` 验证。

- 清单变更同步类型、校验、Schema 和脚手架示例。页面 API 变更同步[类型声明](sdk/matchstamp.d.ts)、[页面运行时](sdk/runtime.js)和[宿主校验](src/plugins/bridge.ts)。同时更新开发指南和相关测试，检查 v1 清单与已有引导进度的兼容性。
- [强制要求](docs/game-plugins.md#强制要求)写明执行位置和失败行为。没有 CI 时也应能在本机复现。把风格和交互建议放在[可选设计建议](docs/game-plugin-guidance.md)，保持 `npm run plugin:advice` 的建议不阻断验收。
- 验证范围随改动选择。`npm test` 覆盖数据与接口，`npm run plugin:verify` 验收插件。改动共用导航、设置或引导时，先构建，再按[开发和验证](README.md#开发和验证)复测内置游戏和自建游戏。

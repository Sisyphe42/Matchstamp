# Matchstamp 宿主与游戏插件架构

## 1. 目标与边界

Matchstamp 的宿主管理游戏选择、档案、权限、插件安装与共享工具。具体游戏按 [SDK v3](../sdk/v3/index.ts) 独立打包。自建游戏使用通用模块，旧版沙箱清单通过适配器接入。

桌面版按[发行清单](../package.json)列出可用游戏，用户确认后才安装。预装网页、开发入口和普通离线版由[引导模块](../src/bootstrap.ts)加载游戏。基础网页不预装游戏。构建差异见[发行包](release.md#选择发行包)。

- **网页加载与下载**：离线单文件构建保持 `connect-src 'none'`；本机版由同源本机服务代理下载并同源加载；公开网页版开放 `script-src 'unsafe-inline' blob:` 与 `connect-src 'self' https:`，允许用户主动上传 / 目录同步 / 粘贴 HTTPS 链接安装插件，安装前必须展示权限与 SHA-256 审查确认（v3 模块插件额外高亮宿主完全访问权限风险），不发送 Cookie、不添加服务端转发。
- **预装移除和恢复**　预装版移除后从界面隐藏，不提供内置一键恢复目录，可通过外部 `.mspkg` 本地上传、开发目录同步或 URL 下载重装。桌面版只提供[独立发行包列表](game-plugins.md#桌面版插件列表)。该游戏的历史档案与素材关联原样保留，访问时显示缺失插件提示页并提供备份、切换游戏与前往插件安装入口。

## 2. 分层拓扑

| 目录 | 负责什么 | 依赖边界 |
| --- | --- | --- |
| [软件](../src/)与[本机服务](../mcp/) | 权限、安装、窗口、存储、复盘 | 调用 SDK 和发行格式。宿主实现 [模块服务](../sdk/v3/services.ts)，在注册时注入 |
| [SDK](../sdk/) | 契约、兼容校验、通用算法、包格式 | 独立编译，不读取宿主、插件或工具源码 |
| [插件](../plugins/) | 工作区、数据解释、接口与说明 | 通过公开 SDK 和受限的站点接线与宿主协作，只读本插件资源 |
| 插件下的 `data/` 和 `assets/` | 字典、素材及来源 | 不引用模型和 UI，解释与展示由上层完成 |
| [发行格式](../distribution/) | 文件名、归档和平台校验 | 同时供安装器与打包器使用，不依赖两者 |
| [构建工具](../scripts/) | 生成清单、构建、校验和打包 | 不加载业务实现，按显式入口选入模块 |

[本机清单](../plugins/localServices.ts)、[站点清单](../plugins/webServices.ts)与 [Vercel 入口](../api/)只接入源代码审查过的服务。桌面打包器检查真实依赖，发现插件字典或素材就拒绝生成启动器。[预装构建](../scripts/plugin-catalog.ts)从发行清单创建入口，基础网页与桌面页面使用空列表。

- **宿主核心 `src/host/`**：游戏无关。负责 Hash URL 路由器、IndexedDB 存储与迁移引擎（`VaultV2` / `ProfileV2`）、插件注册表与包管理器、通用工作区 Shell、媒体库与播放器、通用引导/随页讲解引擎、MCP 运行时与内置 AI 复盘框架、声明式联网与凭证加密层。
- **统一 SDK `sdk/v3/`**：定义模块级插件契约（`manifest`、`model`、`router`、`workspace`、`media`、`onboarding`、`ai`、`network`、`host`）与自包含 `.mspkg` 打包/解包完整性校验工具（`package`）。保留 `sdk/analysis.ts`、`sdk/matchstamp.d.ts`、`sdk/runtime.js` 兼容现有 v1/v2 沙箱插件。
- **内置与动态插件**：
  - `src/host/generic/`：未绑定插件的自建游戏默认实现。
  - `src/host/sandbox/`：将现有 v1/v2 `plugin.json` + iframe 沙箱插件适配为 `GamePluginModule`（`apiVersion: 3, runtime: "sandbox"`）。
  - `plugins/<id>/` 包含模块清单、源代码、数据集、许可和维护说明。插件之间不共享私有路径。
  - 动态安装插件：存放在独立 IndexedDB 库 `matchstamp-plugins`（object store `packages`），与个人档案库完全隔离。

## 3. URL 路由规范

统一使用 Hash 路径编码，兼容离线单文件 `file://`、严格 404 的公开网页版与本机服务：

```text
#/g/<gameId>/p/<profileId>/<page>[/<subpath>...][?<query>]
```

- 核心工作区页：`home`、`battles`、`analysis`、`media`、`notes`、`settings`（设置子路径 `profile` / `game` / `plugin` / `app`）。
- 扩展工作区页：插件声明的顶级页面（如 `rotations`）或 `tab/<tabId>/*`。
- 旧快捷入口兼容：`#mcp`、`#ai`、`#watch`、`#demo-media` 自动解析并规范化为 `#/g/:gameId/p/:profileId/...`。
- 引导练习期间暂停改写真实 URL，退出后恢复原路由。
- 畸形编码、非法路径段及原型键（`__proto__`、`prototype`、`constructor`）一律回退为 `invalid`，不抛未捕获异常。
- 访问已移除插件的档案时返回 `missing-plugin` 状态，由宿主渲染缺失插件页；访问不存在的档案时返回 `missing-profile` 状态。

## 4. 存储格式演进（`VaultV2` / `ProfileV2`）

- 继续沿用 IndexedDB 键 `inkarchive.v1` 保存数据，以无损保留既有用户数据与文件句柄键（`<profileId>:<mediaId>`）。
- 新增 `schemaVersion: 2`、`games: Record<string, Game>`、`pluginState: { removedBuiltins?: string[] }`。
- `ProfileV2` 显式携带 `gameId: string`，`battles` 采用通用核心字段 + `ext?: Record<string, unknown>`，二级集合统一存入 `collections?: Record<string, PluginRecord[]>`。
- [本机存储](../src/storage.ts)使用扁平档案和游戏索引。[启动检查](../src/host/vault/open.ts)兼容旧版和 SDK 快照，拒绝向未来格式写入。发生格式升级时在同一事务保存旧副本。[备份](../src/core.ts)按扩展数据选择 v1 或 v2，两种封装均可恢复。
- 插件被移除后，未知 `ext` 与 `collections` 载荷仍完整保留在档案与备份中，重装后恢复专属视图。

## 5. `.mspkg` 插件包格式与安装通道

- 二进制格式：7 字节魔数 `MSPKG1\0` + `pako.deflate(utf8(JSON))`。
- 载荷结构：`{ formatVersion: 1, manifest, integrity, files }`，其中 `files` 为规范相对 POSIX 路径到 Base64 的映射，`integrity` 为相对路径到原始字节小写 hex SHA-256 的映射。
- 校验规则：校验魔数、压缩/解压大小上限（默认 32 MiB / 64 MiB）、文件数上限（1024）、禁止 `..` / 前导 `/` / `\` / 控制字符 / 原型键、逐文件复算 SHA-256 并比对、拒绝多出或缺失文件、按 `apiVersion` 校验清单（支持 v1/v2 与 v3）。
- 独立打包 CLI：`npm run plugin:pack -- <pluginIdOrDir> [--out <dir>]`，生成 `.mspkg` 与 `.SHA256SUMS.txt` 并立即自校验。
- 桌面版的[发行列表](../src/host/registry/catalog.ts)只包含确认过的版本、大小、文件名和摘要。[联网选包](../server/catalogUpdates.ts)优先选择独立插件正式版，必要时核对[拆分前的公开附件](release.md#独立发布插件)。[本机镜像](../server/catalogDownload.ts)只从指定目录读取并校验。
- 三个外部安装通道
  1. **本地上传**：文件选择器读取 `.mspkg` → 审查弹窗（权限、联网域名、SHA-256）→ 确认写入 `matchstamp-plugins`。
  2. **开发目录同步**：浏览器支持 `showDirectoryPicker()` 目录句柄同步与变更检测；本机服务提供 `POST /__matchstamp/plugins/dev-sync` 监听/打包返回并支持热重载。
  3. **URL 网络下载**：离线单文件版禁用；本机版经 `POST /__matchstamp/plugins/fetch` 代理拉取；网页版直接 `fetch(..., { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" })` 流式读取并限制 32 MiB。仅接受 `https:`（本机开发模式允许 loopback `http:`）。

## 6. 升级与自动验收

- **软件和插件分别发版**　[SDK](../sdk/v3/compatibility.ts)校验宿主范围和档案格式，[宿主](../src/host/registry/compatibility.ts)同时检查已保存的插件设置版本。[版本声明](compatibility.md)适用于仓库预装、自定义沙箱和独立模块。
- **安装与回滚**　[安装器](../src/host/registry/installers.ts)先验证包和兼容性，再展示权限。升级前重新核对安装记录，加载失败尝试恢复旧包。[档案升级](../src/host/vault/upgrade.ts)在副本上运行，验证身份和记录完整性后再提交。
- **数据和代码分开保留**　移除预装插件只记录移除状态。移除手动安装的包会删除包记录。档案和媒体关联继续保留，恢复插件时重新验证清单。模块插件能访问宿主页面，安装者需要独立判断来源是否可信。
- **静态与运行验证**　[架构测试](../tests/architecture-boundary.test.ts)检查导入、类型、资源和层间依赖。`npm run test:sdk` 验证移除和重装。[自定义插件升级](../e2e/web-base.mjs)和[桌面升级](../e2e/check-plugin-updates.ts)验证运行行为。执行入口见[本地测试与 CI](release.md#本地测试与-ci)。

# Matchstamp 架构解耦与统一 Game Plugin SDK（RFC）

## 1. 目标与边界

将《斯普拉遁 3》（`splatoon3`）从宿主代码中彻底解耦，使其与未来深度游戏插件、默认通用游戏以及现有 v1/v2 声明式沙箱插件统一运行在 **Game Plugin SDK v3** 契约之上。

已确认决策：

- **1A（网页版动态加载与 URL 下载安全边界）**：离线单文件构建保持 `connect-src 'none'`；本机版由同源本机服务代理下载并同源加载；公开网页版开放 `script-src 'unsafe-inline' blob:` 与 `connect-src 'self' https:`，允许用户主动上传 / 目录同步 / 粘贴 HTTPS 链接安装插件，安装前必须展示权限与 SHA-256 审查确认（v3 模块插件额外高亮宿主完全访问权限风险），不发送 Cookie、不添加服务端转发。
- **2B（预装可移除与恢复策略）**　预装版移除后从界面隐藏，不提供内置一键恢复目录，可通过外部 `.mspkg` 本地上传、开发目录同步或 URL 下载重装。桌面版只提供[独立发行包列表](game-plugins.md#桌面版插件列表)。该游戏的历史档案与素材关联原样保留，访问时显示缺失插件提示页并提供备份、切换游戏与前往插件安装入口。

## 2. 分层拓扑

- **宿主核心 `src/host/`**：游戏无关。负责 Hash URL 路由器、IndexedDB 存储与迁移引擎（`VaultV2` / `ProfileV2`）、插件注册表与包管理器、通用工作区 Shell、媒体库与播放器、通用引导/随页讲解引擎、MCP 运行时与内置 AI 复盘框架、声明式联网与凭证加密层。
- **统一 SDK `sdk/v3/`**：定义模块级插件契约（`manifest`、`model`、`router`、`workspace`、`media`、`onboarding`、`ai`、`network`、`host`）与自包含 `.mspkg` 打包/解包完整性校验工具（`package`）。保留 `sdk/analysis.ts`、`sdk/matchreel.d.ts`、`sdk/runtime.js` 兼容现有 v1/v2 沙箱插件。
- **内置与动态插件**：
  - `src/host/generic/`：未绑定插件的自建游戏默认实现。
  - `src/host/sandbox/`：将现有 v1/v2 `plugin.json` + iframe 沙箱插件适配为 `GamePluginModule`（`apiVersion: 3, runtime: "sandbox"`）。
  - `plugins/splatoon3/`（里程碑 2–3 迁入）：完整采用 SDK v3 的独立可打包插件。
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
- `ProfileV2` 显式携带 `gameId: string`，`battles` 采用通用核心字段 + `ext?: Record<string, unknown>`，二级集合统一存入 `collections?: Record<string, PluginRecord[]>`（`splatoon3` 打工迁入 `collections.coop`）。
- 备份导入兼容 `version: 1` 与 `version: 2`；过渡期支持将 `ProfileV2` 无损投影回既有 `Profile` 视图，保证里程碑 1 零功能回归。
- 插件被移除后，未知 `ext` 与 `collections` 载荷仍完整保留在档案与备份中，重装后恢复专属视图。

## 5. `.mspkg` 插件包格式与三大安装通道

- 二进制格式：7 字节魔数 `MSPKG1\0` + `pako.deflate(utf8(JSON))`。
- 载荷结构：`{ formatVersion: 1, manifest, integrity, files }`，其中 `files` 为规范相对 POSIX 路径到 Base64 的映射，`integrity` 为相对路径到原始字节小写 hex SHA-256 的映射。
- 校验规则：校验魔数、压缩/解压大小上限（默认 32 MiB / 64 MiB）、文件数上限（1024）、禁止 `..` / 前导 `/` / `\` / 控制字符 / 原型键、逐文件复算 SHA-256 并比对、拒绝多出或缺失文件、按 `apiVersion` 校验清单（支持 v1/v2 与 v3）。
- 独立打包 CLI：`npm run plugin:pack -- <pluginIdOrDir> [--out <dir>]`，生成 `.mspkg` 与 `.SHA256SUMS.txt` 并立即自校验。
- 三大安装通道：
  1. **本地上传**：文件选择器读取 `.mspkg` → 审查弹窗（权限、联网域名、SHA-256）→ 确认写入 `matchstamp-plugins`。
  2. **开发目录同步**：浏览器支持 `showDirectoryPicker()` 目录句柄同步与变更检测；本机服务提供 `POST /__matchstamp/plugins/dev-sync` 监听/打包返回并支持热重载。
  3. **URL 网络下载**：离线单文件版禁用；本机版经 `POST /__matchstamp/plugins/fetch` 代理拉取；网页版直接 `fetch(..., { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" })` 流式读取并限制 32 MiB。仅接受 `https:`（本机开发模式允许 loopback `http:`）。

## 6. 三阶段里程碑路线图

1. **里程碑 1（当前）**：落地 `sdk/v3/` 契约、`.mspkg` 打包校验与 CLI、Hash URL 路由器、`VaultV2`/`ProfileV2` 及 `v1 → v2` 迁移与双向备份校验、插件注册表、v1/v2 沙箱适配、通用插件实现、三大安装通道、`server/pluginServer.ts`、`MissingPluginView` / `PluginManager`、1A CSP 六处同步与 2B 移除行为。
2. **里程碑 2**：将斯普拉遁数据模型、术语本地化、演示数据/升级迁移、导入与自动同步、社区代理路由、录像解析与演示样片、MCP/AI 适配迁入 `plugins/splatoon3/`。
3. **里程碑 3**：将 UI 工作区、设置扩展、24 步实操引导、随页讲解、主题样式/字体/453 张 PNG 迁入 `plugins/splatoon3/`；构建与产物校验改为按预装清单驱动；补充静态边界守卫测试 `tests/architecture-boundary.test.ts`，验证 `splatoon3` 独立 `.mspkg` 打包、移除与重装闭环。

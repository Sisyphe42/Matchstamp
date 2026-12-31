<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-en-inverse.svg">
  <img src="brand/lockup-en.svg" alt="Matchstamp" width="310">
</picture>

[打开网页版](https://matchstamp.forsisyphe.xyz/) · [备用站点](https://matchstamp.vercel.app/) · [下载 Windows 和 macOS 客户端](https://github.com/Sisyphe42/Matchstamp/releases/latest) · [开发游戏插件](docs/game-plugins.md)

Matchstamp 把对局记录、统计、截图和录像放在同一份游戏档案里。比如，你可以找出上周在同一张地图上输掉的比赛，打开其中一局，从书签跳到录像里的失误，再记下下次想试的打法。

《斯普拉遁 3》插件支持对战、打工、轮换日程和社区战绩导入。玩其他游戏时可以直接自建游戏，手记对局、关联素材，也可以用插件添加专属页面。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img src="docs/images/overview-light.png" alt="《斯普拉遁 3》演示档案的总览，显示所选 30 局的胜率、逐局结果和常用武器" width="100%">
</picture>

## 开始使用

**想先体验**，打开网页版，在演示档案里点选逐局结果，或用「随页讲解」熟悉操作。准备保存自己的记录时，点 **退出演示**，切到个人档案。

**想使用本机 AI、外部助手或按需安装游戏**，从[发行页](https://github.com/Sisyphe42/Matchstamp/releases/latest)下载对应的 ZIP 并解压。桌面程序会启动本机服务，在浏览器里打开 Matchstamp，无需另装 Node.js。

| 系统 | 下载文件名包含 | 启动方法 |
| --- | --- | --- |
| Windows x64 | `windows-x64` | 双击 `Matchstamp.exe` |
| Mac 搭载 Apple 芯片 | `macos-arm64` | 在解压目录打开终端，运行 `./Matchstamp` |
| Mac 搭载 Intel 处理器 | `macos-x64` | 在解压目录打开终端，运行 `./Matchstamp` |

保持启动窗口打开。默认地址为 [127.0.0.1:4175](http://127.0.0.1:4175/)，结束使用后在终端按 Ctrl+C。Windows 程序未签名，macOS 程序使用临时签名、未经公证。请从发行页获取文件，按 [SHA-256 核验说明](docs/release.md#合并与核验)检查下载内容。

Windows 也可用 Scoop 安装。升级前停止本机服务，运行 `scoop update matchstamp` 后再启动。

```powershell
scoop install https://github.com/Sisyphe42/Matchstamp/releases/latest/download/matchstamp.json
matchstamp
```

### 选择和更新游戏

- 桌面版首次打开时，在 **选择游戏** 点 **下载并安装**，核对插件来源、版本和权限。下载受限时，可从同一发行页获取 `.mspkg`，通过 **上传插件包** 安装。也可在 **自建游戏** 一栏点 **添加游戏** 直接开始记录。
- 以后从 **资料与设置 → 软件设置 → 插件管理** 安装、更新或移除插件。模块插件可访问宿主页面和数据，只安装信任的包。移除插件会保留档案和素材关联。
- 在 **关于 Matchstamp → 检查更新** 更新桌面程序或刷新网页。Scoop 用户用 Scoop 升级程序。游戏插件单独检查更新，具体步骤见[各安装渠道](docs/game-plugins.md#检查插件更新)。

## 个人战绩导入与同步

使用《斯普拉遁 3》插件时，在个人档案点 **导入**，选择来源，核对玩家身份、对局和重复记录后再保存。没有外部数据时，可以从 **手记一局** 开始。

| 手头的数据 | 可以做什么 |
| --- | --- |
| stat.ink 用户名、单局链接或 JSON | 读取公开对战和打工，增量同步、补录历史或核对缺项 |
| Splashcat 用户名或支持的单场文件 | 导入公开对战，与已有来源核对 |
| s3si.ts、s3s、nxapi 导出文件 | 从包含逐局详情的文件读取对战或打工 |
| Sendou 令牌 | 查询选手、当前比赛、SendouQ 和赛事单场，结果留在查询窗口 |

Matchstamp 读取已经保存的结算，无需提供 Nintendo 账号。详见[来源及字段覆盖](docs/import-coverage.md)、[个人战绩来源](docs/personal-sync.md)和[日程](docs/rotations.md)。

### 网页版社区凭证

公开列表可匿名读取。Sendou 令牌由浏览器直发官方查询接口。只有在阅读说明并主动选择密钥核对后，stat.ink 密钥才会经本站只读函数转发，限于查询对战和打工的近期上传编号，服务端不保存密钥。

默认只在当前导入窗口使用凭证。选择保存后，凭证按档案和来源加密保存在当前浏览器，解锁口令不上传、不保存。本机配置不会带到公开站点。切换来源或关闭窗口后需要重新解锁。

## 录像和复盘

在 **媒体** 选择本地截图或录像，与对局关联。在时间轴保存书签，或用[录像解析](docs/video-analysis.md)定位值得回看的片段。自动识别的事件可能有误，请以原片和结算为准。

桌面版可在 **软件设置** 选择两种互相独立的方式使用 AI。

- [内置 AI](docs/builtin-ai.md)由你配置模型。生成前可查看将要发送的资料，笔记和画面默认关闭。返回的草稿经确认后才保存。
- [外部 AI · MCP](docs/runtime-mcp.md)只共享当前窗口授权的档案。读取原件、添加素材和写入各自需要授权。关闭共享或切换档案后，原会话失效。

## 备份与迁移

**档案保存在当前浏览器，浏览器可能自动清理缓存和网站数据。** 请定期从 **资料与设置 → 档案资料 → 备份当前档案** 下载 JSON。网页版可在软件设置申请持久存储，仍需保留独立备份。

- **原地升级**　使用同一浏览器配置、协议、主机和端口打开新版，旧版 Matchstamp 档案会自动迁移。发生格式转换时，档案资料中会保留迁移前副本。若提示缺少插件，装回对应插件即可继续使用。
- **换设备、浏览器、域名或端口**　在原入口逐份备份，到新入口选择 **导入旧版备份** 或 **档案资料 → 从备份恢复**。恢复会新建档案。两个在线站点、桌面版和离线文件各自存储数据。
- **另行保管**　档案备份含记录、私密笔记、书签和素材关联。原始录像与截图需要另存并重新连接。插件包、插件本机设置、授权、社区凭证和模型配置须另行处理。

## 网页版功能与限制

网页版支持长期记录、社区查询和本地录像解析。原片由浏览器读取，解析过程不上传原片。刷新页面后可能需要重新选择文件。网页不读取本机环境密钥，不提供内置 AI 或 MCP 服务。

[发行页](https://github.com/Sisyphe42/Matchstamp/releases/latest)提供两种可自行托管的网页。`web` 已预装游戏，`web-base` 从自建游戏或手动安装开始。解压后将 `index.html` 部署到 HTTPS 站点即可使用本地记录和插件。插件保存在浏览器，无需插件数据库。共享日程缓存和上传编号核对另需部署站点函数，见 [Cloudflare Workers](docs/cloudflare-workers.md) 或 [Vercel](docs/vercel.md)。

## 开发和验证

安装 Node.js 26 和 npm，在仓库根目录运行以下命令。

```sh
npm ci
npm run dev
```

| 目标 | 命令 |
| --- | --- |
| 生成断网可用的 `dist/index.html` | `npm run build` |
| 构建预装版或基础网页版 | `npm run build:web` 或 `npm run build:web:base` |
| 打包当前系统的桌面程序和插件 | `npm run build:app` |
| 用本机插件包体验桌面安装流程 | `npm run mcp` |
| 运行单元测试与兼容性专项 | `npm test`、`npm run test:compat` |
| 检查插件清单和示例页面 | `npm run plugin:verify` |
| 完整验收 SDK、离线版、网页和当前桌面平台 | `npm run test:local` |

浏览器测试默认使用 Edge。使用 Chrome 时将 `BROWSER_CHANNEL` 设为 `chrome`。完整验收还需要支持 `libx264` 的 FFmpeg。构建后可用 `node e2e/games.mjs` 和 `node e2e/onboarding.mjs` 单独复测跨游戏隔离与引导。

[打包、CI 与发行](docs/release.md) · [插件开发指南](docs/game-plugins.md) · [版本兼容约定](docs/compatibility.md) · [架构](docs/architecture-sdk-rfc.md) · [维护入口](HANDOFF.md)

## 素材与许可

Matchstamp 的原创代码和文档采用 [MIT 许可](LICENSE)。[品牌、第三方组件和字体](ASSETS.md)及各插件的数据集与素材另有权利声明。再分发前请核对对应插件目录中的说明。
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-en-inverse.svg">
  <img src="brand/lockup-en.svg" alt="Matchstamp" width="310">
</picture>

[English quick start](README.en.md) · [正式站 · Cloudflare](https://matchstamp.forsisyphe.xyz/) · [开发站 · Vercel](https://matchstamp.vercel.app/) · [下载 Windows 和 macOS 客户端](https://github.com/Sisyphe42/Matchstamp/releases/latest) · [开发游戏插件](docs/game-plugins.md)

Matchstamp 把对局记录、统计、截图和录像放在同一份游戏档案里。比如，你可以找出上周在同一张地图上输掉的比赛，打开其中一局，从书签跳到录像里的失误，再记下下次想试的打法。

你可以直接自建游戏，手记对局、关联素材，也可以安装插件添加专属页面。

## 插件

- [斯普拉遁 3](plugins/splatoon3/README.md)
- [联赛手记（沙箱示例）](examples/game-plugin/README.md)

## 开始使用

Matchstamp 默认使用简体中文。首次打开时，可在入门指南里点 **English**。也可以在 **资料与设置 → 软件设置 → 软件语言** 选择 **English**，或在首次选择游戏的页面直接切换。切回中文时，打开 **Settings → App settings → App language**，选择 **简体中文**。

同一浏览器、同一站点的所有档案共用软件语言。切换立即生效，已打开的窗口会同步。偏好保存在浏览器 `localStorage` 的 `matchstamp:language` 中，不随档案备份或删除。清除站点数据后恢复简体中文。浏览器禁止保存时，选择只在当前窗口生效。插件可以有自己的语言设置，档案名称、笔记和已有建议保留原文。

**想先体验**，打开网页版，在演示档案里点选逐局结果，或用「随页讲解」熟悉操作。准备保存自己的记录时，点 **退出演示**，切到个人档案。

**想使用本机 AI、外部助手或按需安装游戏**，从[发行页](https://github.com/Sisyphe42/Matchstamp/releases/latest)下载对应的 ZIP 并解压。桌面程序会启动本机服务，打开独立窗口，无需另装 Node.js。

| 系统 | 下载文件名包含 | 启动方法 |
| --- | --- | --- |
| Windows x64 | `windows-x64` | 双击 `Matchstamp.exe` |
| Mac 搭载 Apple 芯片 | `macos-arm64` | 双击 `Matchstamp.app` |
| Mac 搭载 Intel 处理器 | `macos-x64` | 双击 `Matchstamp.app` |

关闭窗口可收至托盘或菜单栏。右键点击图标可查看软件版本和已安装插件数量。开启 **轻量模式** 会释放网页缓存和视图，保留档案和插件。选择 **打开主窗口** 恢复窗口，选择 **退出 Matchstamp** 停止本机服务。

界面默认跟随系统切换深浅色。在 **资料与设置 → 软件设置 → 颜色模式** 可固定深色或浅色。托盘面板与主窗口使用相同的颜色模式和语言。

Windows 程序未签名，macOS 程序使用临时签名、未经公证。请从发行页获取文件，按 [SHA-256 核验说明](docs/release.md#合并与核验)检查下载内容。

在 **软件设置 → 全局存储与维护** 可复制 [Windows 数据目录](docs/release.md#windows-数据目录)。普通版使用 `%LOCALAPPDATA%\Matchstamp`，Scoop 使用其根目录下的 `persist\matchstamp\data`。两者分别保存档案、插件、缓存和配置。

Windows 也可用 Scoop 安装。升级前停止本机服务，运行 `scoop update matchstamp` 后再启动。

```powershell
scoop install https://github.com/Sisyphe42/Matchstamp/releases/latest/download/matchstamp.json
matchstamp
```

### 选择和更新游戏

- 桌面版首次打开时，在 **选择游戏** 点 **下载并安装**，Matchstamp 自动校验发行包和兼容性，查看权限后确认安装。下载受限时，可从[插件独立发行页](https://github.com/Sisyphe42/Matchstamp/releases)获取 `.mspkg`，通过 **上传插件包** 安装。也可在 **自建游戏** 一栏点 **添加游戏** 直接开始记录。
- 以后从 **资料与设置 → 软件设置 → 插件管理** 安装、更新或移除插件。模块插件可访问宿主页面和数据，只安装信任的包。移除插件会保留档案和素材关联。
- 在 **关于 Matchstamp → 检查更新** 更新桌面程序或刷新网页。Scoop 用户用 Scoop 升级程序。游戏插件单独检查更新，具体步骤见[各安装渠道](docs/game-plugins.md#检查插件更新)。

## 录像和复盘

在 **媒体** 选择本地截图或录像，与对局关联。在时间轴保存书签，或用[录像解析](docs/video-analysis.md)定位值得回看的片段。自动识别的事件可能有误，请以原片和结算为准。

桌面版可在 **软件设置** 选择两种互相独立的方式使用 AI。

- [内置 AI](docs/builtin-ai.md)由你配置模型。生成前可查看将要发送的资料，笔记和画面默认关闭。返回的草稿经确认后才保存。
- [外部 AI · MCP](docs/runtime-mcp.md)只共享当前窗口授权的档案。读取原件、添加素材和写入各自需要授权。关闭共享或切换档案后，原会话失效。

## 备份与迁移

**桌面档案保存在独立窗口中，浏览器档案保存在各自的网站数据中。浏览器可能自动清理缓存和网站数据。** 请定期从 **资料与设置 → 档案资料 → 备份当前档案** 下载 JSON。网页版可在软件设置申请持久存储，仍需保留独立备份。

- **原地升级**　使用同一浏览器配置、协议、主机和端口打开新版，旧版 Matchstamp 档案会自动迁移。发生格式转换时，档案资料中会保留迁移前副本。若提示缺少插件，装回对应插件即可继续使用。
- **换设备、浏览器、域名或端口**　在原入口逐份备份，到新入口选择 **导入旧版备份** 或 **档案资料 → 从备份恢复**。恢复会新建档案。两个在线站点、桌面版和离线文件各自存储数据。
- **另行保管**　档案备份含记录、私密笔记、书签和素材关联。原始录像与截图需要另存并重新连接。插件包、插件本机设置、授权、社区凭证和模型配置须另行处理。

### 从浏览器访问桌面版

在「选择游戏」页点击地球图标，或进入 **资料与设置 → 软件设置 → 浏览器访问**。默认关闭。选择 **本机** 后复制链接到当前电脑的浏览器。选择 **局域网** 后，给同一可信网络中的设备复制对应网卡的链接。HTTP 传输未加密，请妥善保管完整链接。更换密钥、切换范围、应用新端口或重启软件都会使旧链接和会话失效。

**找回旧版档案** 时，在原浏览器配置里打开本机链接，使用原来的端口（默认 4175）。要转到独立窗口，在浏览器备份后到窗口中导入。各入口分别保存档案和已安装插件，浏览器入口不开放桌面模型配置、MCP、软件更新或本机目录。详见[浏览器访问与本机权限](docs/runtime-mcp.md#浏览器访问与本机权限)。

## 网页版功能与限制

网页版支持长期记录和本地录像解析。原片由浏览器读取，解析过程不上传原片。刷新页面后可能需要重新选择文件。网页不读取本机环境密钥，不提供内置 AI 或 MCP 服务。

[发行页](https://github.com/Sisyphe42/Matchstamp/releases/latest)只提供一份自行托管的 `web.zip`，从自建游戏或手动安装开始。预装插件的页面由两个站点直接部署。解压后将 `index.html` 部署到 HTTPS 站点即可使用本地记录和插件。插件保存在浏览器，无需插件数据库。插件如需同站服务，请按插件文档单独部署对应函数，见 [Cloudflare Workers](docs/cloudflare-workers.md) 或 [Vercel](docs/vercel.md)。

正式站使用 Cloudflare，开发站跟随主分支，在 Vercel 上运行。两个站点的档案、插件和凭证独立保存。网页凭证默认临时使用，主动保存后按档案与来源在浏览器中加密，解锁口令不会上传或持久保存。

## 开发和验证

安装 Node.js 26 和 npm，在仓库根目录运行以下命令。

```sh
npm ci
npm run dev
```

| 目标 | 命令 |
| --- | --- |
| 生成断网可用的 `dist/index.html` | `npm run build` |
| 打包独立 [SDK](sdk/README.md) | `npm run package:sdk` |
| 构建预装版或基础网页版 | `npm run build:web` 或 `npm run build:web:base` |
| 打包当前系统的桌面程序和插件 | `npm run build:app` |
| 用本机插件包体验桌面安装流程 | `npm run mcp` |
| 检查模块依赖和 SDK 独立编译 | `npm run test:boundaries` |
| 运行单元测试与兼容性专项 | `npm test`、`npm run test:compat` |
| 检查插件清单和示例页面 | `npm run plugin:verify` |
| 完整验收 SDK、离线版、网页和当前桌面平台 | `npm run test:local` |

浏览器测试默认使用 Edge。使用 Chrome 时将 `BROWSER_CHANNEL` 设为 `chrome`。完整验收还需要支持 `libx264` 的 FFmpeg。构建后可用 `node e2e/games.mjs`、`node e2e/onboarding.mjs` 和 `node e2e/app-i18n.mjs` 单独复测跨游戏隔离、引导和软件语言。

宿主文案按功能放在 `src/i18n/`，以简体中文为键，用 `msg()` 读取。动态值使用 `{0}`、`{1}` 等占位符，英文可用 `{0:s}` 或 `{0:es}` 表示复数词尾。相同中文在不同场景有不同译法时，在键末尾加 `|` 和场景名。新增词典文件时同步 `src/i18n/index.ts` 和 `.vercelignore`。插件自行维护文案，用户输入和协议标识保留原值。

[打包、CI 与发行](docs/release.md) · [插件开发指南](docs/game-plugins.md) · [版本兼容约定](docs/compatibility.md) · [架构](docs/architecture-sdk-rfc.md) · [维护入口](HANDOFF.md)

## 素材与许可

Matchstamp 的原创代码和文档采用 [MIT 许可](LICENSE)。[品牌、第三方组件和字体](ASSETS.md)及各插件的数据集与素材另有权利声明。再分发前请核对对应插件目录中的说明。

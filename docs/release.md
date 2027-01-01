# Matchstamp 打包与验证

应用版本取自根目录 [package.json](../package.json)。插件各用自己的清单版本。构建者需要 Node.js 26 和 npm，先在仓库根目录运行 `npm ci`。使用者解压桌面包后无需安装 Node.js，从托盘或菜单栏退出。

## 选择发行包

| 文件名中的平台 | 启动或部署方式 | 游戏插件 |
| --- | --- | --- |
| `windows-x64` | Windows x64 双击 `Matchstamp.exe` | 首次使用选择下载或自建 |
| `macos-arm64` | Apple Silicon 双击 `Matchstamp.app` | 首次使用选择下载或自建 |
| `macos-x64` | Intel Mac 双击 `Matchstamp.app` | 首次使用选择下载或自建 |
| `web` | 单独托管 `index.html`，建议使用不同的源 | 自建游戏或手动安装 |

Windows 产物没有 Authenticode 签名。macOS 构建使用临时签名，未使用 Developer ID，也未提交 Apple 公证。系统可能拦截从网上下载的程序。请核对来源和校验值，不要关闭系统保护。需要通过机构分发时应先走该机构的签名和公证流程，再重新打包、测试并生成摘要。

网页压缩包只含静态页面。预装版仅用于站点部署，手动安装的插件由浏览器按站点保存，无需部署插件数据库。插件如需同站服务，按 [Vercel 开发站](vercel.md) 或 [Cloudflare 正式站](cloudflare-workers.md) 的配置部署。普通断网版仍用 `npm run build` 单独生成。

## Scoop 安装与升级

Windows x64 复用同一份 ZIP。从 [1.0.0](releases/1.0.0.md) 开始，每个稳定版附加一份 `matchstamp.json`。在有 Scoop 和 Git 的终端运行以下命令。

```powershell
scoop install https://github.com/Sisyphe42/Matchstamp/releases/latest/download/matchstamp.json
matchstamp
```

请保留上述 Latest 清单地址。Scoop 会保存它，后续升级会重新读取。指定版本的清单地址会始终返回该版本。保存后从托盘退出本机服务，运行 `scoop update matchstamp`，再用 `matchstamp` 启动。卸载用 `scoop uninstall matchstamp`。随命令传入自选端口时，保持与原来相同的 `--port` 值。

启动器依据可执行文件旁的 Scoop 安装记录判断渠道，直接打开安装目录下的程序也一样。**检查更新**保留查询和发行说明，服务器不创建替换程序的授权，也不接收安装请求。Scoop 管理程序版本并为数据目录建立持久链接，插件仍在软件内逐次确认安装和更新。普通卸载保留持久目录。请勿同时运行两个占用同一端口的实例。

运行 `npm run build:windows` 时，根据实际 ZIP 生成 `dist-release/matchstamp.json`，其中的版本、下载仓库取自根包，下载地址固定到该版本，摘要取 ZIP 的 SHA-256。已有 ZIP 可用 `npm run package:scoop` 重新生成。清单不执行安装脚本。清单从根包读取 `MIT`。软件和插件的原创代码及文档按 [MIT](../LICENSE) 许可。插件数据集、第三方素材、字体和商标另按各自声明处理，发布前逐项核对[素材与许可](../ASSETS.md)。

在 Windows 安装 PowerShell 7、Git 和 Scoop 后运行 `npm run scoop:test`。也可将 `MATCHSTAMP_SCOOP_SOURCE` 指向 Scoop 源码。验收使用临时配置、独立安装根目录和回环 HTTP 服务，将同一程序作为两版测试包，实际运行安装、命令入口、插件安装、错误摘要拦截、升级和卸载，用 WebView2 检查升级前后的档案、插件、模型、访问配置和持久目录，另用同一浏览器切回 ZIP 检查浏览器档案和插件。另一个隔离浏览器配置会在安装前写入 0.1.0 的合成档案，核对自动迁移与补装插件后记录是否保留。CI 的 Windows 任务固定 Scoop 源码提交，发布后还需验证真实下载地址。

## Windows 数据目录

在 **软件设置 → 全局存储与维护 → 数据目录** 查看或复制实际路径。

| 安装渠道 | 数据根目录 |
| --- | --- |
| 普通 Windows 包 | `%LOCALAPPDATA%\Matchstamp` |
| Scoop | Scoop 根目录下的 `persist\matchstamp\data`，通过清单的 `persist` 链接。升级不会换目录 |

- `WebView2` 存放窗口的站点数据和缓存。档案使用 IndexedDB 的 `keyval-store`，安装包和清单按插件 ID 分别存放在 `matchstamp-plugins`。界面偏好使用站点存储。托盘轻量模式清理磁盘缓存，释放视图和本机服务暂存的插件脚本，保留档案、已安装插件和偏好。重新打开时从安装记录校验并加载插件。请勿直接改动数据库文件或删除整个 WebView2 目录。
- `ai.json` 和 `browser-access.json` 分别保存[模型配置](builtin-ai.md)和[浏览器访问设置](runtime-mcp.md#浏览器访问与本机权限)，在保存对应设置时创建。临时窗口程序在同一目录下解包，正常退出后清理。
- 录像、图片原件保留在所选位置。档案备份只包含档案及素材关联。切换安装渠道时，请先在原环境备份档案，在新环境恢复并重新安装插件。模型配置可另行导出导入。旧版本使用的浏览器仍通过原协议、主机和端口访问原档案。不同目录和浏览器之间不自动复制数据或凭证。

## 其他包管理器

下列渠道暂未接入。

| 渠道 | 何时值得接入 | 需要补齐的工作 |
| --- | --- | --- |
| Homebrew | 两种 Mac 均实测稳定，签名和公证准备好后 | 自建 tap，根据架构选择对应文件和摘要，测试应用启动、升级和卸载。 |
| WinGet | 希望在 Windows 系统包源中被搜索和安装时 | 维护每个版本的清单，另行处理社区仓库提交、审查和安装验证。 |

其他桌面包管理器接入时也应由安装渠道负责升级，避免记录的版本与磁盘文件不一致。

## 本机打包

Windows 需要 .NET SDK、系统 .NET Framework 和 WebView2 运行时。构建脚本从本机 NuGet 缓存或官方源读取固定摘要的 WebView2 SDK，编译图形窗口并随程序打包。macOS 14 及以上使用 WKWebView，构建需要 Xcode 命令行工具。启动器通过私有管道管理窗口，关闭窗口保留托盘服务。轻量模式会断开当前窗口的 MCP 会话，释放视图和磁盘缓存，保留 IndexedDB、偏好和插件。运行 `npm run window:test` 验证窗口、释放和重新打开。

Windows 的[窗口和 Scoop 测试](../e2e/webview.ts)仅为隔离测试进程启用调试。由 WebView2 分配端口，测试从当次数据目录的 `EBWebView/DevToolsActivePort` 读取连接信息并核对页面来源。这样可以避免先释放探测端口再绑定的竞争。轻量模式下检查原连接已经断开，重新打开后读取新的端口。

本机验收用普通权限的终端运行。GitHub 托管的 Windows 测试机使用管理员权限，WebView2 会忽略环境变量中的调试参数。因此仅在这类临时测试机上，[CI](../.github/workflows/ci.yml) 为 `Matchstamp.Window.exe` 单独设置机器级调试参数。已有同名设置时停止，窗口或 Scoop 验收失败时也清除本次设置。发行程序不设置调试参数。

主窗口首次打开时按显示器可用区域居中，宽高各占至少 92%。托盘用一行显示软件版本和已安装插件数，下方保留打开主窗口、轻量模式和退出三项操作。[桌面页面](../src/desktopTray.ts)只在插件管理列表、语言或配色变化时发送数量和外观状态。[Windows](../scripts/desktop/Tray.cs) 和 [macOS](../scripts/desktop/Tray.swift) 的自绘面板保留最近状态，轻量模式下查看版本和插件数量无需启动 WebView。插件目录中尚未安装的条目不计入总数。

```sh
npm run build:plugins
npm run build:web
npm run build:web:base
npm run package:web
npm run build:app:prepared
```

以上命令生成一个无预装插件的网页压缩包、独立插件和本机平台的启动器。只需要当前系统的桌面版时直接用 `npm run build:windows` 或 `npm run build:macos`，也可用 `npm run build:app` 自动选择。三者均先重建插件。不要在同一工作目录里同时打包两个架构。

- 网页单文件在 `dist-web/` 和 `dist-web-base/`，本机可执行文件在 `dist-app/`，单独插件及各自的摘要在 `dist-plugins/`。只有软件压缩包和清单进入 `dist-release/`。
- 多平台发布时只打一次插件包。把同一批 `.mspkg` 放到各平台的 `dist-plugins/` 后运行 `npm run build:app:prepared`。构建时将模块许可文本的换行统一为 LF，避免 Windows 自动换行转换改变插件包摘要。桌面页面和启动器只嵌入列表及校验信息，审核过的本机只读服务随启动器构建，下载的模块只在浏览器执行。
- 启动器首次下载和后续更新均选用已独立发布的最高兼容版本。软件构建时插件目录中的未发布改动只用于本机镜像验收。未发布时可使用 `npm run mcp` 体验本地安装，或给启动器传 `--plugin-dir` 和插件目录的绝对路径。即使本机加载也会核对文件名、字节数和 SHA-256。插件下载失败时仍可自建游戏或手动上传。
- 桌面版用同一个浏览器配置和本机端口保留安装状态。插件包不进入档案备份。卸载不会移除已有档案和素材。详见[安装与卸载](game-plugins.md#桌面版插件列表)。

### 可选的 macOS 交叉打包

优先在两种 Mac 上原生构建和测试。无 Mac 时，可以使用同版本、对应 CPU 的 [Node.js 官方发行包](https://nodejs.org/dist/) 生成候选文件。先按对应版本的 SHASUMS256.txt 核对归档，解压并保留 `bin/node`、`include/node/node_version.h` 和 `LICENSE`。完成插件打包后运行以下命令，Intel 包将 `arm64` 换为 `x64`。目录和签名工具参数均替换为本机路径。

```sh
npm run build:app:prepared -- --target macos --arch arm64 --node-root <解压目录> --mac-window <目标架构已签名的窗口程序> --rcodesign <rcodesign程序路径>
```

窗口程序需先在对应 Mac 上用 `npm run build:macos` 生成，路径为 `test-results/desktop/Matchstamp.Window`。交叉构建按架构输出到 `dist-app/macos-arm64/` 或 `dist-app/macos-x64/`。构建时检查 Node.js 版本、Mach-O 架构和临时签名标志。原生 macOS 另执行 `codesign --verify --strict` 和启动测试，交叉构建无法代替这两步。构建优先读取 Node.js 随包许可，找不到时从 Node.js 源码仓库读取同版本许可。

`rcodesign print-signature-info` 应显示 `ADHOC` 和程序标识 `Matchstamp`。临时签名没有发布者证书，CMS 数据为空。Windows 上的 `rcodesign 0.29.0 verify` 在读到空 CMS 时可能报告缺少值。交叉检查可按 CodeDirectory 的页大小、签名范围与摘要表核对文件内容。只有原生 Mac 的签名验收与升级测试能确认该架构的实际运行结果。

## 本地测试与 CI

Linux 任务用 `npm run test:media` 生成七个合成样本。Windows 和两种 macOS 任务通过 `MATCHSTAMP_TEST_MEDIA` 读取同一份样本，在各平台运行客户端、解码和授权测试。样本单独保留一天，只上传生成目录里的 MP4 和 PNG，不进入发行包。这样可避免原生测试依赖各平台的媒体工具安装速度。

[迁移副本](../e2e/check-migration.ts)和[模型配置](../e2e/check-model-settings.ts)在当前窗口生成文件。测试先监听下载事件，再点击按钮，读回实际文件核对内容。导出后页面保持原位，等待页面跳转可能使 macOS 上已经完成的点击超时。

桌面重启后，[客户端验收](../e2e/test-host.ts)等待插件恢复并显示档案入口，再检查当前档案和权限。在线验收每次都需要加载完整的单文件网页，[页面加载和刷新](../e2e/webNavigation.mjs)最多等待三分钟。该时限只用于托管页面，不改变本地构建、接口或按钮交互的时限。

使用 Node.js 26、npm、可执行 `ffmpeg` 的环境和 Edge 或 Chrome。FFmpeg 需要支持 `libx264` 以生成测试录像。脚本默认启动 Edge。使用 Chrome 时先在 PowerShell 中设置 `$env:BROWSER_CHANNEL='chrome'`，macOS 或 Linux 终端中设置 `export BROWSER_CHANNEL=chrome`。测试使用隔离窗口、合成素材、临时配置、本地插件镜像和模拟模型，无需提供个人凭证。

在干净的工作目录运行 `npm ci`，然后运行 `npm run test:local`。完整流程按顺序使用同一份独立插件包。按需复测时可以单独运行下列命令。

| 命令 | 检查范围 |
| --- | --- |
| `npm test` | 数据、SDK 格式、架构边界、下载校验、存储和发行格式 |
| `npm run test:boundaries` | 独立编译 SDK，检查依赖方向、数据和文档边界 |
| `npm run test:compat` | 插件声明与打包、软件上下界、旧 SDK、设置版本、固定的 0.1.0 档案与未知版本保护 |
| `npm run test:sdk` | 生成插件包，校验清单、Schema、示例页面，移除预装插件、上传、覆盖、刷新和再次移除 |
| `npm run test:offline` | 离线构建、设置、跨游戏隔离、引导、导航、受限存储 |
| `npm run test:web` | 两种网页单文件的构建、资源检查、浏览器验收和归档 |
| `npm run test:runtime` | 开发页、本机预览的 MCP 和内置 AI |
| `npm run test:client` | 当前平台桌面打包、首次选择、[档案迁移与回滚](compatibility.md)、重启、卸载重装、自建游戏、插件和软件更新，以及实际启动器的 MCP 和内置 AI |
| `npm run window:test` | 启动原生窗口、释放缓存、重新打开并验证保留的数据 |
| `npm run browser:test` | 独立窗口管理访问、旧浏览器同源迁移、HTTP 能力受限时安装插件、切换端口和撤销链接 |
| `npm run migration:test` | 在已构建的客户端上用隔离浏览器验证迁移、跨窗口冲突、未来版本保护和批量恢复 |
| `npm run plugin:update:test` | 桌面打包后单独验证插件升级。隔离浏览器运行打包后的页面，本机服务模拟发行源与外部直链，覆盖校验、授权、取消、回滚、多窗口写入、刷新和文件更新。 |
| `npm run update:test` | 原生平台打包后单独验证升级。在临时目录生成旧版，模拟发行源，验收取消下载、交接失败回滚、原端口重启、文件一致性、档案和插件保留、后台退出。打包预发布版时验证它不会被当成稳定版 |

[CI 工作流](../.github/workflows/ci.yml)在分支推送、拉取请求或手动运行时启动。Ubuntu 执行 `npm run ci:core`，生成网页和一份独立插件。Windows x64、macOS arm64 和 macOS x64 分别下载同一份已测试的插件，执行 `npm run ci:desktop`。桌面任务只执行 `build:app:prepared` 及后续验收，不重建插件。最后在独立任务中汇总和复核文件。通过后可在该次运行的 Artifacts 中下载 `matchstamp-release`，保留七天。CI 只有仓库读取权限。

Intel Mac 在系统 Chrome 上的导出验收曾等到任务超时。该任务使用锁定版本的 Playwright 配套的 Chrome Headless Shell。要在本地复现，先运行 `npx playwright install --only-shell chromium`，将 `BROWSER_CHANNEL` 设为 `chromium-headless-shell`，再执行 `npm run test:client`。各平台都用同一组测试，逐项验证下载开始、文件名、落盘和内容。下载启动与完成各有 30 秒时限，超时则取消下载并报错。

每个桌面任务还会在打包前单独执行 `npm run test:compat`。提高软件或插件版本前先检查[兼容声明](compatibility.md)。若软件版本已达到某个发行插件的 `beforeHost`，必须先验证插件、更新声明并重新打包。插件版本独立，兼容范围由清单描述。兼容性检查和升级实测任一失败都会阻止发布。

## 合并与核验

将三个桌面 ZIP、无预装插件的 `Matchstamp-<版本>-web.zip` 放在同一 `dist-release/`，校验用的 `.mspkg` 留在 `dist-plugins/`。文件名保持脚本生成的原名。每次版本升级请使用干净的产物目录。

1. 运行 `npm run release:assemble`。仅允许预期文件，检查 ZIP 内文件名、权限、内容、网页版标识、桌面架构和各客户端内嵌的插件清单。桌面包必须包含更新入口，且不能携带升级测试夹具。通过后生成 `matchstamp.json` 和包含该清单的 `SHA256SUMS.txt`。
2. 运行 `npm run release:verify`。以只读方式复核所有内容与摘要，失败时检查来源并重新打包。不要为单个平台替换不同的插件包。
3. 下载者可以在文件目录中用 PowerShell 的 `Get-FileHash -Algorithm SHA256 文件名` 或 macOS 的 `shasum -a 256 文件名` 核对相应条目。校验值用于检查内容一致性，仍需认准发布来源。

## 桌面更新包

更新通道只接受 `distribution.repository` 指定的公开仓库。客户端按稳定版标签和本机 CPU 选择唯一同名 ZIP，要求它和 `SHA256SUMS.txt` 都已上传并带有 GitHub 的 SHA-256 摘要。预发布、同版本重打包和低版本不会触发安装。仓库尚未公开发布或请求受限时，检查会报告原因。

下载时重新构造固定仓库的附件地址，不采用响应里的任意下载地址。先核对清单摘要和目标条目，再核对 ZIP 的字节数、摘要、文件名、权限、解压上限、架构及程序内嵌的产品、版本和平台。压缩包中只允许一个程序。macOS 的应用包另含固定的 Info.plist，检查文件路径、权限及全文。旧版 Mac 启动器只识别单文件压缩包，首次切换到应用包需手动下载解压。汇总发行文件时也校验这些标识，防止误发其他版本。

以上校验依赖 GitHub 仓库和 HTTPS，清单与附件同源。取得仓库发布权限的人仍可能发布有害程序。建议开启不可变发行版、保护标签与发布权限。当前没有独立的发布者签名，不能依靠摘要判断发布者身份。

仅 Windows 和 macOS 发行程序开启更新接口。本机服务要求同源 POST，安装还要提供最近一次检查返回的随机凭证，有效期 15 分钟且只能发起一次安装。查看下载进度、取消下载也需要本次凭证。开始替换文件后拒绝取消。客户端不能提交 URL、启动参数或文件路径。安装只替换当前程序，保留原来的监听地址、端口和启动时指定的插件目录。切换期间会断开已有的 MCP 和模型连接。

安装时会在程序旁独占创建 `.<程序文件名>.update` 目录。写入并回读新版，在 macOS 上还会运行系统签名检查。旧程序移动为目录内的 `previous.exe` 或 `previous`，新版接替原文件。两个进程通过专用通道核对版本。旧程序在新版准备好之后才释放端口，并等待新版确认监听。启动失败会尝试恢复原文件和本机服务。成功后新版只清理与原程序文件标识匹配的备份。

交接成功后由新版接管独立窗口，旧窗口退出。无窗口验收模式只在升级后提供同源的退出入口。

如果断电、目录权限变化或系统拦截导致恢复中断，请先退出所有正在运行的 Matchstamp。若安装目录缺失原程序或新版无法启动，先保留现有文件，再把更新目录的 `previous.exe` 或 `previous` 移回程序原路径并改回原名。确认能启动后再移走残留的更新目录。不要删除浏览器站点数据、档案或插件。

## GitHub Deployments

两个站点分别出现在 [Deployments](https://github.com/Sisyphe42/Matchstamp/deployments)。[Sites 工作流](../.github/workflows/sites.yml)负责开发站自动检查和正式站手动复核，不需要托管平台密钥。[Cloudflare 工作流](../.github/workflows/cloudflare.yml)在软件或内置插件正式发布后部署正式站。两者共用[站点检查](../scripts/check-site.mjs)，核对固定域名的网页版本、提交和预装插件版本，再检查插件声明的同站服务。

每个插件可以在自己的 `server/web.json` 里用 `anonymousGet` 选择 `routes` 中可安全检查的路由键。值为预期的 JSON 响应状态码，公开读取用 200，拒绝 GET 用 405。[检查程序](../scripts/site.ts)只向当前站点发起匿名 GET，不传参数、不带凭证、不跟随跳转。页面误接管接口或服务故障会使检查失败。收到 `Retry-After` 时按要求等待，超出工作流的等待时间则停止。具体数据校验随插件维护。

| 环境 | 发布方式 | 记录方式 |
| --- | --- | --- |
| [Vercel - Development](vercel.md) | Vercel 跟随 `main` 自动构建 | 推送 `main` 时自动检查，可在该分支手动复查 |
| [Cloudflare - Production](cloudflare-workers.md) | 软件成为 Latest 或内置插件发布后部署最高兼容组合 | 按触发标签登记，线上检查通过后标为成功。只复核时运行 `gh workflow run sites.yml --ref v1.0.1`，也可换为当前选中的独立插件标签。两种入口均复核正式站的完整版本组合 |

站点检查最多等待十分钟。如果 GitHub Release 已经公开，正式站部署却失败，请先核对提交、域名和部署日志，再按[正式站恢复步骤](cloudflare-workers.md#自动部署和重试)单独重试。保留已有发行版和附件。回退部署后，应按回退提交对应的标签重新核验正式站。

## GitHub Release

[软件发行](../.github/workflows/release.yml)和[插件发行](../.github/workflows/plugin-release.yml)在推送各自标签并通过验收后自动创建 **Release 草稿**。草稿可在仓库的 [Releases](https://github.com/Sisyphe42/Matchstamp/releases) 中查看，只有具备相应写权限的用户能看到，公开的 Latest 保持不变。**软件发行**的标签名为小写 `v` 加 [package.json](../package.json) 的完整版本号，例如 `v1.0.0`。工作流还会检查当前仓库与 `distribution.repository` 一致，避免桌面客户端下载到另一仓库的插件。应用版本和插件版本可以不同。

在 [1.0.2 发行说明](releases/1.0.2.md) 中可查看按平台列出的附件、升级提醒和核验方法。每次发版准备独立的 `docs/releases/<版本>.md`，检查文件名、链接和插件兼容范围。使用附注标签时，发布任务以标签正文生成发行说明。轻量标签只添加对应软件或插件的默认说明，避免将其他组件的变更混入发行说明。

以下命令以首次正式版为例。先确认目标提交在主分支上通过 CI、远端没有同名标签且已取得推送标签的授权。创建标签前将示例中的版本和文件名一并改为目标版本。保留 `--cleanup=whitespace` 以免 Markdown 标题被当作注释删除。

```sh
git tag -a v1.0.0 --cleanup=whitespace -F docs/releases/1.0.0.md main
git push origin refs/tags/v1.0.0
```

| 触发方式 | 全部验收通过后 |
| --- | --- |
| 推送软件或独立插件标签 | 创建草稿并上传附件，已有草稿则复核 |
| 手动运行，两个选项都关闭 | 仅验收，分别生成 `matchstamp-release` 或 `matchstamp-plugin` |
| 手动选择 `draft` | 补建草稿或复核已有草稿 |
| 手动选择 `publish` | 核验草稿后公开发布。缺少草稿时先创建并核验 |

在 Actions 中打开 **Software release** 或 **Plugin release**，通过 **Run workflow** 直接选择标签时，留空 `tag`。`draft` 和 `publish` 不能同时勾选。标签缺失或版本不匹配时在构建前停止。软件复用全部 CI 任务，插件单独打包验收，只有最后处理草稿和发布的任务具有仓库写权限。软件草稿包含三个桌面 ZIP、无预装插件的 `web.zip`、`matchstamp.json` 和 `SHA256SUMS.txt`。带预发布标识的软件版本保留预发布标记。

核对草稿说明、桌面签名状态、网页版本和插件，**另获正式发布授权后**再手动选择 `publish`，或在 GitHub 的草稿页面正式发布。两个入口都在发布软件或内置插件稳定版后，用最新软件和兼容的插件组合部署 Cloudflare。创建草稿、预发布和 SDK 发布均不切换正式站。发布后从 Release 实际下载客户端，使用空白浏览器配置检查列表和网络安装。

### 从主分支恢复发布

旧标签保留创建时的工作流。需要补建草稿、复核已有草稿或使用修正后的流程时，先用 `gh release list` 核对状态，再从 `main` 运行并在 `tag` 填入原标签。例如复核新版软件草稿可以运行 `gh workflow run release.yml --ref main -f tag=v1.2.0 -f draft=true`，执行前替换成真实标签。插件使用 `plugin-release.yml` 和独立插件标签。分拆前的混合附件不符合新工作流的文件清单，须按原有版本的流程核验。只验收时省略 `-f draft=true`。已取得正式发布授权时可将该参数换为 `-f publish=true`。

工作流检出指定标签，把解析出的提交传给通用测试、三个桌面任务和发行包校验。最后的任务不检出源码。它核对远端标签对象、提交和附件摘要，首次建稿使用远端附注。重跑时保留已有草稿的标题和说明，逐项比对附件名、上传状态和 SHA-256。标签移动、同名版本已公开、草稿重复、预发布标记或附件不符时停止，不覆盖任何已有附件。

上传中断时，先按原运行的 `matchstamp-release` 核对文件。确认仅缺少附件后，通过 `gh release upload` 补齐缺失文件，再复核草稿。若软件、插件或数据集需要修改，应创建新版本，不移动已推送的标签。

运行 `npm test` 时，[发布测试](../tests/release-workflow.test.ts)用临时目录和模拟命令检查标签选择、附注、推送建稿、重复运行、正式发布、预发布、独立插件和站点部署。测试覆盖 Latest 变化、标签移动、提交不符与缺少凭据。Windows 使用 Git 自带的 Bash，不需要登录 GitHub 或 Cloudflare。

### 独立发布插件

[插件发行工作流](../.github/workflows/plugin-release.yml)只接受 `plugin-<id>-v<插件版本>`，例如 `plugin-example-v1.2.0`。版本取自该插件的清单，保留 ID、名称和模块运行模式。用 `npm run plugin:pack -- --release <id>` 打包，只发布该插件的 `.mspkg` 和对应的 `SHA256SUMS.txt`。采用相同的草稿和手动授权流程。发布时保留 `--latest=false`，由插件发布触发[正式站组合构建](cloudflare-workers.md#自动部署和重试)。

首次切换到独立发行时，建议在新软件成为 Latest 前，先为发行清单中的每个插件发布一个兼容新软件的独立版本。新软件的正式站部署需要兼容的独立插件版本。补齐插件后，最后一个兼容插件的正式发布会再次触发部署，无需重发软件。

桌面版[联网安装与更新](../server/catalogUpdates.ts)按插件 ID 从高到低检查独立正式版，跳过草稿、预发布和不兼容版本。若没有可用的独立版本，再依次检查拆分前的 `v1.0.1` 和 `v1.0.0`。只读取这两个历史发行，按附件名和同一标签的插件清单确定插件版本。新软件的发行附件不参与选包。

两种来源均须核对软件和档案兼容范围、发布附件大小、摘要及 `SHA256SUMS.txt`，安装前复验包内容并由用户确认。网络请求或完整性校验出错时停止。本机镜像只读指定目录。下载凭证在内存保留 15 分钟。

运行 `npm run plugin:update:test` 验证无独立标签时的首次安装和重新加载。Windows 打包后，可手动运行 `npm run window:test -- --online`。它在隔离数据目录中连接公开发行源，不传 `--plugin-dir`，核对审查页的摘要，自动确认安装并检查释放窗口后能重新加载。常规 CI 使用本地包和模拟响应。

### 独立发布 SDK

[SDK 工作流](../.github/workflows/sdk-release.yml)只接受与 [SDK 自身版本](../sdk/package.json)一致的 `sdk-v<版本>`。推送标签只打包验收，在临时工程中安装并验证运行入口和声明。用 `npm run package:sdk` 可在本地复现，产物位于 `dist-sdk/`。单独获得发布授权后，手动从标签运行或从 main 指定标签，勾选 `publish` 后只向 GitHub Packages 发布 [npm 包](../sdk/README.md)。不创建 Release，也不触发站点部署。

## 参考

- [GitHub · GitHub-hosted runners reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) 说明托管 Windows 测试机的管理员权限。[Contexts reference](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts) 用于限定机器级设置仅在 GitHub 托管环境执行。
- [Microsoft · Develop secure WebView2 apps](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/security) 说明管理员进程忽略用户级参数但接受机器策略。[WebView2 Win32 Globals](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/webview2-idl) 说明策略按进程名称匹配，因此仅指定受测窗口，避免影响其他应用。
- [Microsoft · Let agents inspect your site and WebView2 app with Chrome DevTools MCP](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/devtools-mcp-server) 说明通过端口 0 和数据目录中的 `DevToolsActivePort` 发现 WebView2 调试端点。测试据此查找每次启动的实际端口。
- [Playwright · WebView2](https://playwright.dev/docs/webview2) 说明如何仅为受测进程设置启动参数并通过 CDP 连接 WebView2。窗口验收使用隔离的数据目录，不修改用户的全局环境。

- [Microsoft · Distribute your app and the WebView2 Runtime](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) 说明运行时和加载器的分发要求，Windows 使用已安装的 Evergreen 运行时。
- [Microsoft · CoreWebView2.WebMessageReceived](https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2.webmessagereceived) 和 [Apple · WKScriptMessageHandler](https://developer.apple.com/documentation/webkit/wkscriptmessagehandler) 说明网页向窗口发送消息的机制。托盘只接受桌面主页面的固定格式状态，避免轮询或向网页开放窗口控制命令。
- [Magpie · 桌面托盘菜单](https://github.com/yetone/magpie/blob/dfe718d22d28ff29d30e63cc6b030ad7d553a283/internal/gui/app.go#L539-L585) 将常用操作和只读版本信息放在同一短菜单中。Matchstamp 沿用这种分组，合并版本和安装数量，省去独立标志区。
- [Apple · NSPanel](https://developer.apple.com/documentation/appkit/nspanel) 说明独立面板的窗口行为。菜单栏使用可单独关闭的面板，主窗口隐藏或释放后仍能操作。
- [Microsoft · Manage user data folders](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/user-data-folder) 与 [Clear browsing data](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/clear-browsing-data) 区分用户数据和磁盘缓存，因此固定配置目录并只清理缓存。
- [Apple · WKWebsiteDataStore](https://developer.apple.com/documentation/webkit/wkwebsitedatastore)、[init(forIdentifier:)](https://developer.apple.com/documentation/webkit/wkwebsitedatastore/init%28foridentifier%3A%29) 与 [Bundle types](https://developer.apple.com/library/archive/documentation/CoreFoundation/Conceptual/CFBundles/BundleTypes/BundleTypes.html) 说明持久存储和应用包结构，macOS 以应用包启动，释放视图时只清理缓存。

- [GitHub · Working with the npm registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry) 说明小写作用域与工作流令牌权限，因此将 SDK 单独打包，仅发布任务授予包写权限。
- [Matchstamp v1.0.1](https://github.com/Sisyphe42/Matchstamp/releases/tag/v1.0.1) 和 [Matchstamp v1.0.0](https://github.com/Sisyphe42/Matchstamp/releases/tag/v1.0.0) 的正式附件包含分拆前的插件包与摘要。保留这两处只读来源，让尚未独立发版的兼容插件仍可安装。
- [GitHub · Repository contents](https://docs.github.com/en/rest/repos/contents#get-repository-content) 说明按 ref 读取文件内容的格式。按插件标签读取清单，避免用宿主版本推断兼容性。
- [GitHub · Contexts](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts) 说明工作流提交与触发提交的差异，部署选择器取自工作流提交，软件始终取自 Latest。


- [Playwright · Downloads](https://playwright.dev/docs/downloads) 说明点击前监听文件下载的方法。[Playwright · Locator.click](https://playwright.dev/docs/api/class-locator#locator-click) 说明点击会等待导航。桌面导出测试保留按钮交互检查，跳过后续导航等待，按下载完成和文件内容判定结果。
- [Playwright · Download](https://playwright.dev/docs/api/class-download) 区分下载开始事件和文件可读时间，因此单独限制等候文件的时长。[Playwright · Browsers](https://playwright.dev/docs/browsers) 说明如何只安装配套的无头浏览器，便于在本机和 Intel Mac 任务中复现相同的浏览器版本。

- [GitHub · Deploying to a specific environment](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/deploy-to-environment) 说明作业环境会创建部署记录并展示访问地址。两站使用独立环境，便于分别查看当前状态和历史。

- [The MIT License](https://opensource.org/license/mit) 给出原文及保留版权与许可声明的要求。选择 MIT 便于复用 SDK，网页和桌面程序内嵌全文，独立插件随包携带自己的声明。
- [SPDX · MIT License](https://spdx.org/licenses/MIT.html) 确认标准标识为 `MIT`，供根包、插件清单和 Scoop 使用。
- [Scoop · Persistent data](https://github.com/ScoopInstaller/Scoop/wiki/Persistent-data) 说明安装时如何将目录链接到持久位置。清单声明 `data` 并解析链接的真实路径，让配置和缓存随 Scoop 根目录保存，跨版本沿用。
- [Microsoft · Manage user data folders](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/user-data-folder) 说明 WebView2 用户数据与缓存的归属。将整个用户数据目录放在当前渠道的数据根目录中，避免普通版与 Scoop 共用窗口数据。
- [Scoop · App Manifests](https://github.com/ScoopInstaller/Scoop/wiki/App-Manifests) 给出架构、命令入口与校验值的定义。据此只为已有的 Windows x64 ZIP 生成入口和摘要。
- [Scoop · Creating an app manifest](https://github.com/ScoopInstaller/Scoop/wiki/Creating-an-app-manifest) 与 [scoop-update.ps1](https://github.com/ScoopInstaller/Scoop/blob/fdd8f6a77e42e9650a53b0a6f033b92f263e6dc5/libexec/scoop-update.ps1) 说明 URL 安装及升级时复用清单来源。采用稳定发行的固定清单入口，免去另行维护 bucket 和同步摘要。
- [Scoop · manifest.ps1](https://github.com/ScoopInstaller/Scoop/blob/fdd8f6a77e42e9650a53b0a6f033b92f263e6dc5/lib/manifest.ps1) 定义当前和旧版安装记录文件名。读取相邻记录即可辨别受管目录，不必修改程序或运行安装脚本。
- [Homebrew · Taps](https://docs.brew.sh/Taps) 说明自有仓库可以提供安装配方，便于分别验证两种 Mac 架构。
- [npm · package.json](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#private) 说明 `private` 会阻止发布，因此将面向插件作者的发布包与根工程隔离。
- [Microsoft · Submit packages to Windows Package Manager](https://learn.microsoft.com/en-us/windows/package-manager/package/) 说明提交清单和社区审核流程，用于评估额外维护成本。

- [Node.js · Single executable applications](https://nodejs.org/api/single-executable-applications.html) 说明单文件应用的资源、目标程序和跨平台限制。采用同版本运行时，关闭快照和代码缓存以便跨架构构建。
- [Apple Code Signing · rcodesign](https://gregoryszorc.com/docs/apple-codesign/stable/) 说明跨平台 Mach-O 签名和签名信息检查。交叉打包只使用临时签名，原生验证保留在 Mac 上。
- [Apple · Notarizing macOS software before distribution](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution/) 说明开发者签名与公证的分发条件，因此将本项目的临时签名和正式公证状态分开说明。
- [GitHub · GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) 列出标准工作机的系统与 CPU 架构。因此单独指定两种 macOS 架构，在各自原生环境测试。
- [actions/checkout](https://github.com/actions/checkout) 和 [actions/setup-node](https://github.com/actions/setup-node) 提供源码检出与 Node.js 环境配置。构建不持久化 Git 凭证，固定 Node.js 主版本。
- [actions/upload-artifact](https://github.com/actions/upload-artifact) 与 [actions/download-artifact](https://github.com/actions/download-artifact) 说明任务间传递文件、合并下载和权限处理。先把桌面文件压成保留执行权限的 ZIP，再在不同任务间传递。
- [GitHub · Reuse workflows](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows) 说明如何传入工作流参数。发布把已验证的提交传给 CI，使所有任务构建同一版本。
- [GitHub · Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) 说明手动触发、布尔输入与任务级权限。发布采用显式选项，仅授权最后一步写入。
- [GitHub · Git references](https://docs.github.com/en/rest/git/refs) 与 [GitHub · Git tags](https://docs.github.com/en/rest/git/tags) 说明轻量标签和附注标签对象。分别解析其提交，在上传前拦截已移动的标签。
- [Git · git tag](https://git-scm.com/docs/git-tag) 说明附注文件与清理模式。发布注释使用 `whitespace` 保留标题，使发行页与仓库内的 Markdown 一致。
- [GitHub CLI · gh release create](https://cli.github.com/manual/gh_release_create) 说明 `--draft`、`--verify-tag`、`--notes-file`、预发布和 Latest 选项。创建草稿和上传附件分多次请求完成，因此上传后还需复核文件，公开发布单独授权。
- [GitHub · List releases](https://docs.github.com/en/rest/releases/releases#list-releases) 和 [List release assets](https://docs.github.com/en/rest/releases/assets#list-release-assets) 说明草稿的可见权限、附件状态和摘要。工作流使用有写权限的临时令牌分页匹配标签，按文件名与摘要核对草稿。
- [GitHub CLI · gh release edit](https://cli.github.com/manual/gh_release_edit) 说明如何公开已有草稿。沿用同一份草稿，可保留人工校订的标题和说明。根据[标签检查的执行条件](https://github.com/cli/cli/blob/trunk/pkg/cmd/release/edit/edit.go#L108-L117)，发布时同时传入原标签名和 `--verify-tag`，让命令再检查一次远端标签是否存在。
- [GitHub · List matching references](https://docs.github.com/en/rest/git/refs#list-matching-references) 说明按标签前缀筛选，便于按插件标识查询独立发行的版本。
- [GitHub · Get a release by tag name](https://docs.github.com/en/rest/releases/releases#get-a-release-by-tag-name) 说明标签对应的发行信息。区分已公开的稳定插件与仅用于验收的标签。
- [GitHub · Get the latest release](https://docs.github.com/en/rest/releases/releases#get-the-latest-release) 说明公开稳定发行版的查询接口及返回字段。更新检查采用这个入口，并再次核对草稿和预发布标志。
- [GitHub · Release assets](https://docs.github.com/en/rest/releases/assets) 说明附件状态、大小与摘要字段。下载前先固定目标的大小与摘要，下载后再做本地比对。
- [GitHub · Immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases) 说明如何防止发布后替换标签与附件，用于界定同源摘要的信任范围。
- [Node.js · Zlib](https://nodejs.org/api/zlib.html) 说明 `maxOutputLength` 对单次解压的限制。安装前按已核对的单文件大小限制解压输出。
- [Node.js · Child process](https://nodejs.org/api/child_process.html) 说明直接启动进程和 IPC 消息通道。交接只启动固定程序，等待新版确认就绪，不拼装命令行脚本。
- [Node.js · HTTP server](https://nodejs.org/api/http.html#serverclosecallback) 说明停止监听时已有请求的处理方式。交接期间保留安装请求，待新版成功接管后再返回结果。
- [libuv · Windows process](https://github.com/libuv/libuv/blob/v1.x/src/win/process.c) 说明普通子进程与父进程作业对象的关联。交接使用独立进程和独立标准流，让原程序退出后插件请求仍可访问新版服务。
- [Apple · kSecCodeInfoCMS](https://developer.apple.com/documentation/security/kseccodeinfocms) 说明临时签名的 CMS 数据为空，避免把空字段当作发布者签名校验成功或文件损坏的证据。
- [Apple XNU · Code Signing Blobs](https://github.com/apple-oss-distributions/xnu/blob/main/osfmk/kern/cs_blobs.h) 定义 CodeDirectory 的签名范围、页大小与摘要表，用于独立复核交叉打包的代码页。

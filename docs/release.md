# Matchstamp 打包与验证

应用版本取自根目录 [package.json](../package.json)。插件各用自己的清单版本。构建者需要 Node.js 26 和 npm，先在仓库根目录运行 `npm ci`。使用者解压桌面包后无需安装 Node.js，保持启动窗口打开，按 Ctrl+C 退出。

## 选择发行包

| 文件名中的平台 | 启动或部署方式 | 游戏插件 |
| --- | --- | --- |
| `windows-x64` | Windows x64 双击 `Matchstamp.exe` | 首次使用选择下载或自建 |
| `macos-arm64` | Apple Silicon 在解压目录打开终端，运行 `./Matchstamp` | 首次使用选择下载或自建 |
| `macos-x64` | Intel Mac 在解压目录打开终端，运行 `./Matchstamp` | 首次使用选择下载或自建 |
| `web` | 将 `index.html` 部署到 HTTPS 站点 | 内嵌发行清单中的插件 |
| `web-base` | 单独托管 `index.html`，建议使用不同的源 | 自建游戏或手动安装 |

Windows 产物没有 Authenticode 签名。macOS 构建使用临时签名，未使用 Developer ID，也未提交 Apple 公证。系统可能拦截从网上下载的程序。请核对来源和校验值，不要关闭系统保护。需要通过机构分发时应先走该机构的签名和公证流程，再重新打包、测试并生成摘要。

网页压缩包只含静态页面。预装版每次从页面加载模块，手动安装的插件由浏览器按站点保存，无需部署插件数据库。日程缓存和上传编号核对函数按 [Vercel](vercel.md) 或 [Cloudflare Workers](cloudflare-workers.md) 的配置部署。普通断网版仍用 `npm run build` 单独生成。

## 本机打包

```sh
npm run build:plugins
npm run build:web
npm run build:web:base
npm run package:web
npm run build:app:prepared
```

以上命令生成两个网页压缩包、独立插件和本机平台的启动器。只需要当前系统的桌面版时直接用 `npm run build:windows` 或 `npm run build:macos`，也可用 `npm run build:app` 自动选择。三者均先重建插件。不要在同一工作目录里同时打包两个架构。

- 网页单文件在 `dist-web/` 和 `dist-web-base/`，本机可执行文件在 `dist-app/`，单独插件及各自的摘要在 `dist-plugins/`。用于分发的压缩包和插件复制到 `dist-release/`。
- 多平台发布时只打一次插件包。把同一批 `.mspkg` 放到各平台的 `dist-plugins/` 后运行 `npm run build:app:prepared`。构建时将模块许可文本的换行统一为 LF，避免 Windows 自动换行转换改变插件包摘要。桌面页面和启动器只嵌入列表及校验信息，审核过的本机只读服务随启动器构建，下载的模块只在浏览器执行。
- 启动器默认从此应用版本对应的 GitHub Release 获取指定附件。未发布时可使用 `npm run mcp` 体验本地安装，或给启动器传 `--plugin-dir` 和插件目录的绝对路径。即使本机加载也会核对文件名、字节数和 SHA-256。插件下载失败时仍可自建游戏或手动上传。
- 桌面版用同一个浏览器配置和本机端口保留安装状态。插件包不进入档案备份。卸载不会移除已有档案和素材。详见[安装与卸载](game-plugins.md#桌面版插件列表)。

### 可选的 macOS 交叉打包

优先在两种 Mac 上原生构建和测试。无 Mac 时，可以使用同版本、对应 CPU 的 [Node.js 官方发行包](https://nodejs.org/dist/) 生成候选文件。先按对应版本的 SHASUMS256.txt 核对归档，解压并保留 `bin/node`、`include/node/node_version.h` 和 `LICENSE`。完成插件打包后运行以下命令，Intel 包将 `arm64` 换为 `x64`。目录和签名工具参数均替换为本机路径。

```sh
npm run build:app:prepared -- --target macos --arch arm64 --node-root <解压目录> --rcodesign <rcodesign程序路径>
```

交叉构建按架构输出到 `dist-app/macos-arm64/` 或 `dist-app/macos-x64/`。构建时检查 Node.js 版本、Mach-O 架构和临时签名标志。原生 macOS 另执行 `codesign --verify --strict` 和启动测试，交叉构建无法代替这两步。构建优先读取 Node.js 随包许可，找不到时从 Node.js 源码仓库读取同版本许可。

## 合并与核验

将三个桌面 ZIP、两份网页 ZIP 和清单中全部 `.mspkg` 放在同一 `dist-release/`。文件名保持脚本生成的原名。每次版本升级请使用干净的产物目录。

1. 运行 `npm run release:assemble`。仅允许预期文件，检查 ZIP 内文件名、权限、内容、桌面架构和各客户端内嵌的插件清单，通过后生成 `SHA256SUMS.txt`。
2. 运行 `npm run release:verify`。以只读方式复核所有内容与摘要，失败时检查来源并重新打包。不要为单个平台替换不同的插件包。
3. 下载者可以在文件目录中用 PowerShell 的 `Get-FileHash -Algorithm SHA256 文件名` 或 macOS 的 `shasum -a 256 文件名` 核对相应条目。校验值用于检查内容一致性，仍需认准发布来源。

## 参考

- [Node.js · Single executable applications](https://nodejs.org/api/single-executable-applications.html) 说明单文件应用的资源、目标程序和跨平台限制。采用同版本运行时，关闭快照和代码缓存以便跨架构构建。
- [Apple Code Signing · rcodesign](https://gregoryszorc.com/docs/apple-codesign/stable/) 说明跨平台 Mach-O 签名和签名信息检查。交叉打包只使用临时签名，原生验证保留在 Mac 上。
- [Apple · Notarizing macOS software before distribution](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution/) 说明开发者签名与公证的分发条件，因此将本项目的临时签名和正式公证状态分开说明。

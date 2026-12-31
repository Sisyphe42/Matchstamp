# Matchstamp 维护入口

[用户指南](README.md) · [1.0.0 发行说明](docs/releases/1.0.0.md) · [构建与发布](docs/release.md) · [版本兼容](docs/compatibility.md)

## 从哪里开始

在干净的工作目录安装 Node.js 26 和 npm，执行 `npm ci`。日常修改用 `npm run dev`。要体验桌面版的首次启动与插件安装，运行 `npm run mcp`。默认地址为 `127.0.0.1:4175`，同一浏览器中此地址可能已有真实档案。验收请使用隔离浏览器。

| 要改什么 | 先看哪里 | 最小复验 |
| --- | --- | --- |
| 版本、档案和导入 | [启动检查](src/host/vault/open.ts)、[事务保存](src/storage.ts)、[格式兼容](docs/compatibility.md) | `npm run test:compat`，打包后运行 `npm run migration:test` |
| 客户端与游戏插件 | [宿主架构](docs/architecture-sdk-rfc.md)、[插件开发](docs/game-plugins.md)、[发行清单](package.json) | `npm run test:sdk`、`npm run test:client` |
| 自建游戏与页面 | [通用游戏](src/host/generic/plugin.ts)、[联赛手记](examples/game-plugin/plugin.json)、[交互建议](docs/game-plugin-guidance.md) | `npm run plugin:verify`、`npm run test:offline` |
| 《斯普拉遁 3》 | [插件源码](plugins/splatoon3/)、[导入](docs/data-import-plan.md)、[日程](docs/rotations.md)、[录像](docs/video-analysis.md) | `npm test`，按改动复测对应的 [浏览器场景](e2e/) |
| 模型和外部助手 | [内置 AI](docs/builtin-ai.md)、[MCP](docs/runtime-mcp.md) | `npm run test:runtime` 和打包程序的 `--app` 验收 |
| 公开网页 | [Vercel](docs/vercel.md)、[Cloudflare Workers](docs/cloudflare-workers.md)、[素材](ASSETS.md) | `npm run test:web`，部署后用正式地址复测 |

## 发布前检查

1. 版本号以根目录 `package.json` 为准，同步锁文件。插件按自己的版本发包。核对每个发行插件的 `compatibility`，保留旧档案样本，避免为发版改动存储键或协议标识。
2. 在 Windows 或 macOS 上运行 `npm run test:local`。Windows 加跑 `npm run scoop:test`。同一次发行的各桌面包必须引用同一份经过测试的插件文件。
3. 发布分支通过 [CI](.github/workflows/ci.yml) 后，按[发布流程](docs/release.md#github-release)核对标签。只有获得正式授权后才推送和公开发布。软件标签使用 `v<版本>`，独立插件标签固定目标软件版本。
4. 下载正式附件并核对摘要。用空白浏览器试装游戏，再用隔离旧档案验证升级。站点与 GitHub Release 分开发布，保持原域名、端口和浏览器存储位置。
5. 不提交 `.env`、本机凭证、个人媒体、测试结果或构建目录。游戏素材、字体和第三方依赖的来源与限制见[素材说明](ASSETS.md)。
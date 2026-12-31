# Vercel 开发站

[打开开发站](https://matchstamp.vercel.app/) · [Cloudflare 正式站](cloudflare-workers.md)

Vercel 项目 `matchstamp` 跟随 GitHub 仓库 `Sisyphe42/Matchstamp` 的 `main` 分支。Vercel 控制台中 Production 指向该项目的固定域名。对 Matchstamp 用户而言，这是开发站。日常记录请使用正式站。

网页版适合在同一台设备上长期记录和复盘。档案和偏好保存在当前浏览器、当前站点下。固定使用正式域名，预览地址、其他域名、离线 HTML 和本机端口各自保存记录。同一来源打开新版时将[自动检查和迁移档案](compatibility.md#数据入口)。浏览器可能自动清理缓存和网站数据，请定期备份，原片与社区凭证需另存。软件设置可申请持久存储，是否批准由浏览器决定。浏览器可能不显示权限提示，Matchstamp 会弹窗显示申请结果，拒绝或出错后可以重试。

| 功能 | 网页版 | 本机服务 |
| --- | --- | --- |
| 演示档案、互动入门、自建游戏、手记与分析 | 支持 | 支持 |
| 导入战绩文件、查看图片、录像回看与本地解析 | 支持 | 支持 |
| 备份与恢复 | 支持，素材原件另存 | 同左 |
| 内置 AI 和外部 AI | 可查看已保存建议 | 可配置模型、发起复盘及启停 MCP |
| 游戏插件 | 提供预装版和可独立托管的基础版 | 桌面程序按发行清单安装 |

[网页版功能与限制](../README.md#网页版功能与限制)说明了选取本地文件、重连和备份的区别。个人录像由浏览器直接读取，解析时无需向站点请求或上传媒体文件。

本项目部署 `dist-web/index.html`。若要同时托管仅提供自建游戏与安装入口的[基础网页版](game-plugins.md#两种网页版)，请为 `dist-web-base/index.html` 单独准备一个来源。只在同域名换路径仍会共用档案和已安装插件。

## 浏览器存储与联网

插件按站点保存在浏览器。网页不能隐式读取桌面配置。用户选择保存时，[凭证存储](../src/webCredentials.ts)按档案和来源加密。解锁口令不上传、不持久保存。插件声明外部来源和所需同站服务，用户在对应操作前确认权限。连接范围或入口变化时同步检查两站路由和 CSP。

## 构建与验证

从仓库根目录运行，当前验证环境为 Node.js 26。浏览器测试使用 Playwright 与 Edge，可用 `BROWSER_CHANNEL` 指定已安装的浏览器通道。

```sh
npm ci
npm run build:web
node e2e/web.mjs
node e2e/onboarding.mjs dist-web/index.html
node e2e/highlights.mjs dist-web/index.html
node e2e/video.mjs dist-web/index.html
node e2e/demoUx.mjs dist-web/index.html
```

发布后，给 `node e2e/web.mjs` 和 `node e2e/video.mjs` 传入开发站点地址复测。视频测试用 FFmpeg 临时生成素材，加载页面后断网，检查解析、取消、刷新及重连原文件。

在 [Vercel 配置](../vercel.json) 中使用 `npm ci --include=dev` 和 `npm run build:web`。网页产物为 `dist-web/index.html`。[API 目录](../api/)只保留路由入口，业务处理器与说明随插件维护。

- 同站函数通过 Node.js 的 `fetch(request)` 入口处理请求。函数及其运行时依赖要能作为原生 ES 模块加载。相对导入写出编译后的 `.js` 文件名，JSON 写明 `with { type: "json" }`。本地和 CI 的 `npm test` 会把入口编译到[临时目录](../tests/vercel-entry.test.ts)，再用独立的 Node.js 进程逐个加载，防止开发服务器的路径解析掩盖缺失依赖。
- [构建入口](../vite.config.ts)的 `web` 模式跳过环境文件、`public/`、演示录像和本地插件目录。新增素材时同步核对署名、目录清单和产物校验。
- [产物检查](../scripts/check-web.mjs)要求输出目录里只有 HTML，检查连接范围、本机接口隔离与许可，并逐个核对内嵌的 Base64 资源。新增二进制资源应先核实授权并扩展准许范围。检查失败会终止构建。
- [CLI 上传清单](../.vercelignore)只放行构建输入。新增源码目录时同步清单。只上传预装游戏所需的插件源码和资源。不要上传 `.env*`、`.vercel/` 中的凭证、档案备份、模型配置、录像、第三方插件目录、`dist-plugins/` 或本机扩展包。无需在 Vercel 配置模型或社区密钥。与 Cloudflare Workers 共存期间，清单额外放行 `wrangler.json` 和 `worker/*.ts` 供类型检查和产物校验使用，但不会作为 Vercel 路由暴露。
- 普通 `npm run build`、`npm run preview`、`npm run build:app` 和演示版用于本地。它们的产物不可作为公开网页上传。

## 发布与回退

保留 Vercel Git 集成和系统变量。构建把 `VERCEL_GIT_COMMIT_SHA` 写入网页的 `matchstamp-revision` 标记。Vercel 项目原生 Deployments 回写保持关闭，由 [Sites 工作流](release.md#github-deployments)统一登记，防止开发站和正式站混用环境。手动构建时应从目标提交的干净工作区设置 `MATCHSTAMP_SITE_REVISION`。

1. 在推送 `main` 前验证构建。推送后通过 `vercel ls matchstamp` 找到部署，用 `vercel inspect <部署地址>` 核对来源提交、状态和固定域名。
2. 运行 `node e2e/web.mjs https://matchstamp.vercel.app/` 和 `node e2e/video.mjs https://matchstamp.vercel.app/`。复查未知路径、服务响应和浏览器隔离。
3. 需要回退时，在 Vercel 选择上一份已验收部署并重新推广。复验开发域名并处理主分支问题。回退不会还原浏览器数据。

**检查临时访问权限。** `vercel curl` 访问受保护的部署时可能自动创建长期有效的访问凭证。留意 CLI 提示。如果为本次验收新建了凭证，检查结束后在项目的 **Settings → Deployment Protection → Protection Bypass for Automation** 中按创建时间核对，只撤销本次新建的条目。即使部署失败也要清理。不要把凭证复制进仓库或测试日志。

## 参考

- [Vercel · Deploying Git Repositories](https://vercel.com/docs/git) 说明仓库分支和部署的关系。开发站沿用 Git 关联，使主分支验收与站点更新使用同一份代码。
- [Vercel · System environment variables](https://vercel.com/docs/environment-variables/system-environment-variables) 定义构建环境的提交号。同一软件版本可能对应多次主分支推送，核对完整提交号可识别仍在运行的上一次构建。

- [MDN deriveKey](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey)、[MDN AesGcmParams](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) 和 [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)用于核对浏览器密钥派生、IV、附加认证数据和迭代次数。使用浏览器原生接口，无需把口令发送到服务器。
- [MDN persist](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist) 和 [Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)说明持久存储的批准条件和自动清理范围，因此界面展示申请结果并持续提醒备份。

- [Static Configuration with vercel.json](https://vercel.com/docs/project-configuration/vercel-json) 定义安装、构建、输出目录和响应头。把设置纳入版本控制可避免控制台与本地构建入口不一致。
- [Exclude Files from Deployments with .vercelignore](https://vercel.com/docs/deployments/vercel-ignore) 说明 CLI 上传清单的排除与放行规则。默认排除仓库根目录中的内容可减少误传本机数据的风险。
- [Supported Node.js Versions on Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) 列出可选运行时，本地与 GitHub CI 用 Node.js 26，托管函数以实际部署环境为准。
- [Using the Node.js Runtime with Vercel Functions](https://vercel.com/docs/functions/runtimes/node-js) 说明标准 Fetch 入口和请求对象。[Node.js ES 模块](https://nodejs.org/api/esm.html) 说明相对导入和 JSON 属性。开发站选用与本地验收一致的加载方式，方便从构建产物复现网络和依赖错误。
- [vercel deploy](https://vercel.com/docs/cli/deploy)、[vercel curl](https://vercel.com/docs/cli/curl) 和 [vercel promote](https://vercel.com/docs/cli/promote) 说明首次部署、暂缓分配域名、受保护页面检查与正式切换。先验收同一份生产产物再分配域名，可避免二次构建引入差异。

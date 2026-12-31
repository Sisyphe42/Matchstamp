# 发布 Matchstamp 网页版

[打开 Matchstamp](https://matchstamp.vercel.app/) · [Cloudflare Workers 部署](cloudflare-workers.md) · [数据迁移](../README.md#备份与迁移) · [素材范围](../ASSETS.md#公开网页版)

网页版适合在同一台设备上长期记录和复盘。档案和偏好保存在当前浏览器、当前站点下。固定使用正式域名，预览地址、其他域名、离线 HTML 和本机端口各自保存记录。同一来源打开新版时将[自动检查和迁移档案](compatibility.md#数据入口)。浏览器可能自动清理缓存和网站数据，请定期备份，原片与社区凭证需另存。软件设置可申请持久存储，是否批准由浏览器决定。浏览器可能不显示权限提示，Matchstamp 会弹窗显示申请结果，拒绝或出错后可以重试。

| 功能 | 网页版 | 本机服务 |
| --- | --- | --- |
| 演示档案、互动入门、自建游戏、手记与分析 | 支持 | 支持 |
| 导入战绩文件、查看图片、录像回看与本地解析 | 支持 | 支持 |
| 备份与恢复 | 支持，素材原件另存 | 同左 |
| stat.ink、Splashcat 在线同步 | 手动同步公开战绩，可按 stat.ink 密钥核对上传编号 | 另支持本机密钥与自动检查 |
| Sendou 查询 | 选手、当前比赛、SendouQ 和赛事单场 | 同左 |
| [比赛和打工日程](rotations.md) | 同站匿名共享缓存，异常时可直连主源 | 本机只读服务合并请求，优先复用正式站缓存 |
| 内置 AI 和外部 AI | 可查看已保存建议 | 可配置模型、发起复盘及启停 MCP |
| 游戏插件 | 默认预装《斯普拉遁 3》，可另行安装插件 | 桌面程序提供清单，用户确认后下载独立游戏包 |

[网页版功能与限制](../README.md#网页版功能与限制)说明了选取本地文件、重连和备份的区别。个人录像由浏览器直接读取，解析时无需向站点请求或上传媒体文件。

本项目部署 `dist-web/index.html`。若要同时托管仅提供自建游戏与安装入口的[基础网页版](game-plugins.md#两种网页版)，请为 `dist-web-base/index.html` 单独准备一个来源。只在同域名换路径仍会共用档案和已安装插件。

## 浏览器存储与联网

在「导入」中输入的凭证默认只用于当前窗口。[加密保存](../plugins/splatoon3/ui/WebCredential.tsx)单独确认，使用[浏览器加密模块](../src/webCredentials.ts)和独立 IndexedDB。每条记录以档案 ID 和站点为键。独立口令经 PBKDF2-HMAC-SHA-256 迭代 600,000 次，使用随机 16 字节盐，派生不可导出的 AES-256-GCM 密钥。每次加密生成随机 12 字节 IV，格式版本、档案 ID 与站点一起参与认证。口令与派生密钥不持久化。解锁后仅保留本次窗口的访问能力，切换来源、回到公开读取或关闭导入窗口时失效。删除档案后清除对应密文。加密仅保护保存的凭证，不能抵御已控制页面或设备的软件。档案和导出的档案 JSON 仍为明文。

| 用户操作 | 请求去向 | 凭证范围 |
| --- | --- | --- |
| 同步公开战绩、按链接补录 | 浏览器直连 stat.ink 或 Splashcat | 匿名，不带 Cookie、密钥或来源页 |
| 打开日程页 | 优先同站 `GET /api/schedules`，不可达时可回退到 Splatoon3.ink 的 `/data/schedules.json` | 不带凭证、来源页或个人数据，不跟随重定向 |
| 查询选手或比赛 | 浏览器直连 Sendou 的四类只读接口 | 只发送当前档案手填或解锁的 Sendou 读取令牌，查询结果不入库 |
| 选择「使用密钥核对」，再检查或同步 | 同站 `POST /api/stat-uploads` 转发为 stat.ink 的 GET 请求 | 仅传本次 stat.ink 密钥和对战或打工类别，解锁口令、用户名和档案均不发送 |

[日程函数](../api/schedules.ts)只读固定的 Splatoon3.ink 与 Spla3 API 公开排班，主备规则见[日程数据与缓存](rotations.md#数据与缓存)。函数不接收查询参数、Cookie 或授权头。成功响应通过 `Vercel-CDN-Cache-Control` 在当前区域缓存至原始排班读取后一小时，错误响应禁止缓存。网页的连接白名单无需加入备用源。

实测 stat.ink 两个上传编号接口的浏览器预检均返回 405。为保留手动密钥核对，[Vercel 函数](../api/stat-uploads.ts)只访问 `/api/v3/s3s/uuid-list` 和 `/api/v3/salmon/uuid-list`。Vercel 运行时会在处理请求时接触密钥。函数检查同源、类别和 Bearer 格式，不接受自定义地址、不转发 Cookie、不跟随重定向，不记录或保存凭证。成功时仅返回校验后的 UUID 数组，异常只返回状态和空值。请求和响应禁止缓存。部署时不要添加请求头日志、记录请求内容的监控或社区密钥环境变量。

## 构建与验证

从仓库根目录运行，当前验证环境为 Node.js 26。浏览器测试使用 Playwright 与 Edge，可用 `BROWSER_CHANNEL` 指定已安装的浏览器通道。

```sh
npm ci
npm run build:web
node e2e/web.mjs
node e2e/onboarding.mjs dist-web/index.html
node e2e/rotations.mjs
node e2e/highlights.mjs dist-web/index.html
node e2e/video.mjs dist-web/index.html
node e2e/demoUx.mjs dist-web/index.html
```

发布后，给 `node e2e/web.mjs` 和 `node e2e/video.mjs` 传入正式站点地址复测。视频测试用 FFmpeg 临时生成素材，加载页面后断网，检查解析、取消、刷新及重连原文件。

[Vercel 配置](../vercel.json)使用 `npm ci --include=dev` 和 `npm run build:web`，静态文件只有 `dist-web/index.html`，另部署日程和上传编号两个独立函数。页面用片段导航，不需要通配重写。本机接口、仓库源文件和缺失路径应返回 404。页面与响应头的 `connect-src 'self' https:` 允许同源与 HTTPS 连接，以支持用户主动安装外部插件。社区请求目标另由各适配器限定。模块插件拥有宿主访问权限，只安装可信的包。直接打开下载的 HTML 仍可离线导入文件。

- [构建入口](../vite.config.ts)的 `web` 模式跳过环境文件、`public/`、演示录像和本地插件目录，保留仓库[内置图片](../plugins/splatoon3/assets/previewImages.ts)和[主题纹理](../plugins/splatoon3/assets/previewTextures.css)。新增素材时同步核对署名、目录清单和产物校验。
- [产物检查](../scripts/check-web.mjs)要求输出目录里只有 HTML，检查连接范围、本机接口隔离与许可，并逐个核对内嵌的 Base64 资源。新增二进制资源应先核实授权并扩展准许范围。检查失败会终止构建。
- [CLI 上传清单](../.vercelignore)只放行构建输入。新增源码目录时同步清单。只上传预装游戏所需的插件源码和资源。不要上传 `.env*`、`.vercel/` 中的凭证、档案备份、模型配置、录像、第三方插件目录、`dist-plugins/` 或 `splat-assets/` 扩展包。无需在 Vercel 配置模型或社区密钥。与 Cloudflare Workers 共存期间，清单额外放行 `wrangler.json` 和 `worker/*.ts` 供类型检查和产物校验使用，但不会作为 Vercel 路由暴露。
- 普通 `npm run build`、`npm run preview`、`npm run build:app` 和演示版用于本地。它们的产物不可作为公开网页上传。

## 发布与回退

Vercel 项目 `sisyphe42s-projects/matchstamp` 已关联 GitHub 仓库 `Sisyphe42/Matchstamp` 的 `main` 分支，使用 Node.js 26 与根目录 [vercel.json](../vercel.json)。推送到 `main` 会自动执行 `.vercelignore` 剔除、`npm ci --include=dev`、`npm run build:web`（含 [产物检查](../scripts/check-web.mjs)），并在构建通过后直接部署到 `https://matchstamp.vercel.app/`；其他分支或 PR 会生成受部署保护的预览部署。

- **推送前检查**　推送 `main` 即会更新正式站点。先在本地跑完构建与验证脚本，并用 `vercel deploy --dry --json` 检查上传清单。应包含 `src/main.tsx`、`plugins/splatoon3/assets/previewImages.ts`、`plugins/splatoon3/rotations/`、`plugins/splatoon3/assets/stages/`、`plugins/splatoon3/assets/art/`、`plugins/splatoon3/assets/fonts/`、`plugins/splatoon3/assets/splatAssets/`、`plugins/splatoon3/licenses/SplatoonFonts.txt`、`brand/favicon.ico`、`sdk/analysis.ts`、`scripts/check-web.mjs`、`wrangler.json` 和 `worker/index.ts` 等构建输入。`api/` 下只放行 `schedules.ts` 和 `stat-uploads.ts`，`wrangler.json` 与 `worker/index.ts` 仅参与类型检查和产物校验。排除环境文件、扩展素材包、录像、演示截图和本机插件。CLI 放行目录时写 `!src` 等目录名，结尾的斜线会导致子目录被跳过。
- **推送后核对**　用 `vercel ls matchstamp` 查看最新生产部署，用 `vercel inspect <部署地址> --logs` 确认构建日志与资源校验通过，再运行 `node e2e/web.mjs https://matchstamp.vercel.app/` 验收正式域名响应头、关键页面与本机路径 404。
- **安全与项目配置基线**　项目未设置 Vercel 环境变量，也无残留的 Protection Bypass 令牌。`gitProviderOptions.createDeployments` 为 `disabled`（仅关闭 GitHub Deployment 对象回写，不影响 Vercel 自动构建）。项目控制台启用了 `webAnalytics`，当前响应头与单页 CSP 未允许加载外部统计脚本。

需要手动预发布验证或绕过 Git 触发时，仍可使用已登录的 Vercel CLI 在干净的已合并版本上操作。第一次从新的工作目录发布时，运行 `vercel link --project matchstamp`，核对团队、项目和域名。项目关联文件只保留在本机。用干净目录验证构建后，核对清单的路径和内容摘要相同再上传。

1. 运行 `vercel deploy --prod --skip-domain`，记录本次部署地址。等待构建通过，核对输出目录与资源检查结果。首次部署也应保留此参数，避免提前切换正式域名。
2. 创建 `test-results/`，用 `vercel curl / --deployment <部署地址> -- --output test-results/site.html` 获取待发布页面。与已验证的 `dist-web/index.html` 比较文件内容，确认 `/mcp`、`/__matchstamp/ai`、`/api/schedules.ts` 和 `/api/stat-uploads.ts` 均返回 404。只有 `/api/stat-uploads` 接收核对请求，GET 返回 405，同源 POST 指定合法类别但缺少密钥时返回 401，来源不符时返回 403。无需使用个人凭证。受保护的部署需要登录 CLI。
3. 运行 `vercel promote <部署地址>`，再用 `node e2e/web.mjs https://matchstamp.vercel.app/` 从全新浏览器环境检查正式域名的响应头、偏好保存、对局与打工，以及本机接口和源码路径的 404。另用不带凭证的 HTTP 客户端验证首页公开可访问。在同一区域连续两次匿名 GET `/api/schedules`，核对响应里的 `updated` 一致，查看 `x-vercel-cache` 的命中情况。该函数的 POST 应返回 405。
4. 如需回退站点，在 Vercel 中找到上一份通过验收的生产部署并重新推广，复跑正式域名检查。回退应用不会回滚浏览器里的档案。

**检查临时访问权限。** `vercel curl` 访问受保护的部署时可能自动创建长期有效的访问凭证。留意 CLI 提示。如果为本次验收新建了凭证，检查结束后在项目的 **Settings → Deployment Protection → Protection Bypass for Automation** 中按创建时间核对，只撤销本次新建的条目。即使部署失败也要清理。不要把凭证复制进仓库或测试日志。

## 参考

- [Sendou API](https://docs.sendou.ink/api/) 和 [Endpoints](https://docs.sendou.ink/api/endpoints/) 说明令牌资格、用途与选手及比赛的读取范围。查询单独展示，不能代替个人历史导入。
- [stat.ink v3 路由](https://github.com/fetus-hina/stat.ink/blob/master/config/web/urlRules/api3.php)和[鉴权配置](https://github.com/fetus-hina/stat.ink/blob/master/controllers/ApiV3Controller.php)说明上传编号的预检和 Bearer 鉴权范围。[MDN 跨源资源共享](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)解释了携带鉴权头的跨站请求为何需要预检，因此仅转发这两个无法直连的请求。
- [MDN · AbortController.abort()](https://developer.mozilla.org/en-US/docs/Web/API/AbortController/abort) 说明控制器可以中止请求和响应体读取。日程函数用同一计时器覆盖这两步，在一轮读取结束后取消计时。
- [Vercel Edge Runtime](https://vercel.com/docs/functions/runtimes/edge) 说明边缘函数入口、请求对象、控制器和计时器。公开排班单独部署，错误分支按名称识别超时，避免依赖运行时的全局构造器。
- [Using the Node.js Runtime with Vercel Functions](https://vercel.com/docs/functions/runtimes/node-js)说明 `api/` 入口及标准 Fetch 处理方式，适合将两个固定的只读请求集中在一个函数。
- [MDN deriveKey](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey)、[MDN AesGcmParams](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) 和 [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)用于核对浏览器密钥派生、IV、附加认证数据和迭代次数。使用浏览器原生接口，无需把口令发送到服务器。
- [MDN persist](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist) 和 [Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)说明持久存储的批准条件和自动清理范围，因此界面展示申请结果并持续提醒备份。

- [Static Configuration with vercel.json](https://vercel.com/docs/project-configuration/vercel-json) 定义安装、构建、输出目录和响应头。把设置纳入版本控制可避免控制台与本地构建入口不一致。
- [Exclude Files from Deployments with .vercelignore](https://vercel.com/docs/deployments/vercel-ignore) 说明 CLI 上传清单的排除与放行规则。默认排除仓库根目录中的内容可减少误传本机数据的风险。
- [Supported Node.js Versions on Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) 列出可选运行时，本地与 GitHub CI 用 Node.js 26，托管函数以实际部署环境为准。
- [vercel deploy](https://vercel.com/docs/cli/deploy)、[vercel curl](https://vercel.com/docs/cli/curl) 和 [vercel promote](https://vercel.com/docs/cli/promote) 说明首次部署、暂缓分配域名、受保护页面检查与正式切换。先验收同一份生产产物再分配域名，可避免二次构建引入差异。

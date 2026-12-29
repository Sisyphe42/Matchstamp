# 发布 Matchstamp 网页版

[打开 Matchstamp](https://matchstamp.vercel.app/) · [数据迁移](../README.md#备份与迁移) · [素材范围](../ASSETS.md#公开网页版)

网页版只向浏览器分发应用。档案和偏好保存在当前浏览器、当前站点下。固定使用正式域名，预览地址、其他域名、离线 HTML 和本机端口各自保存记录。发布新版本不需要迁移档案，换站点或清理缓存和网站数据前应先备份。

| 功能 | 网页版 | 本机服务 |
| --- | --- | --- |
| 演示档案、互动入门、自建游戏、手记与分析 | 支持 | 支持 |
| 导入战绩文件、查看图片、录像回看与本地解析 | 支持 | 支持 |
| 备份与恢复 | 支持，素材原件另存 | 同左 |
| stat.ink、Splashcat 在线同步 | 手动同步公开战绩 | 另支持 stat.ink 密钥核对与自动检查 |
| 内置 AI 和外部 AI | 可查看已保存建议 | 可配置模型、发起复盘及启停 MCP |
| 游戏插件 | 不收录本机安装的插件 | 按构建时清单载入 |

[网页版功能与限制](../README.md#网页版功能与限制)说明了选取本地文件、重连和备份的区别。个人录像由浏览器直接读取，解析时无需向站点请求或上传媒体文件。

## 构建与验证

从仓库根目录运行，当前验证环境为 Node.js 26。浏览器测试使用 Playwright 与 Edge，可用 `BROWSER_CHANNEL` 指定已安装的浏览器通道。

```sh
npm ci
npm run build:web
node e2e/web.mjs
node e2e/video.mjs dist-web/index.html
node e2e/demoUx.mjs dist-web/index.html
```

发布后，给 `node e2e/web.mjs` 和 `node e2e/video.mjs` 传入正式站点地址复测。视频测试用 FFmpeg 临时生成素材，加载页面后断网，检查解析、取消、刷新及重连原文件。

[Vercel 配置](../vercel.json)使用 `npm ci --include=dev` 和 `npm run build:web`，仅托管 `dist-web/index.html`。页面用片段导航，不需要通配重写。本机接口、仓库源文件和缺失路径应返回 404。页面与响应头的连接策略只允许 stat.ink 和 Splashcat 的 GraphQL 入口。页面通过 HTTPS 打开时，点击「同步预览」后由浏览器直接请求相应站点，不经过 Vercel 转发。请求不携带 Cookie、密钥、档案或来源页地址。直接打开下载的 HTML 仍可离线导入文件。

- [构建入口](../vite.config.ts)的 `web` 模式跳过环境文件、`public/`、演示录像和本地插件目录，保留仓库[内置图片](../src/previewImages.ts)和[主题纹理](../src/previewTextures.css)。新增素材时同步核对署名、目录清单和产物校验。
- [产物检查](../scripts/check-web.mjs)要求输出目录里只有 HTML，检查连接范围、本机接口隔离与许可，并逐个核对内嵌的 Base64 资源。新增二进制资源应先核实授权并扩展准许范围。检查失败会终止构建。
- [CLI 上传清单](../.vercelignore)只放行构建输入。新增源码目录时同步清单。不要上传 `.env*`、`.vercel/` 中的凭证、档案备份、模型配置、录像、插件目录或 `splat-assets/` 扩展包。无需在 Vercel 配置模型或社区密钥。
- 普通 `npm run build`、`npm run preview`、`npm run build:app` 和演示版用于本地。它们的产物不可作为公开网页上传。

## 发布与回退

使用已登录的 Vercel CLI，在干净的已合并版本上操作。第一次从新的工作目录发布时，运行 `vercel link --project matchstamp`，核对团队、项目和域名。项目关联文件只保留在本机。当前项目通过 CLI 发布，合并本地分支不会触发部署。

先运行 `vercel deploy --dry --json`，逐项检查 `files`。应包含 `src/main.tsx`、`src/previewImages.ts`、`src/stages/`、`src/art/`、`src/fonts/`、`src/splatAssets/`、`brand/favicon.ico`、`sdk/analysis.ts` 和 `scripts/check-web.mjs` 等子目录文件，排除环境文件、扩展素材包、录像和本机插件。CLI 放行目录时写 `!src` 等目录名，结尾的斜线会导致本项目的子目录被跳过。用干净目录验证构建后，核对两份清单的路径和内容摘要相同再上传。

1. 运行 `vercel deploy --prod --skip-domain`，记录本次部署地址。等待构建通过，核对输出目录与资源检查结果。首次部署也应保留此参数，避免提前切换正式域名。
2. 创建 `test-results/`，用 `vercel curl / --deployment <部署地址> -- --output test-results/site.html` 获取待发布页面。与已验证的 `dist-web/index.html` 比较文件内容，确认 `/mcp` 和 `/__matchstamp/ai` 均返回 404。受保护的部署需要登录 CLI。
3. 运行 `vercel promote <部署地址>`，再用 `node e2e/web.mjs https://matchstamp.vercel.app/` 从全新浏览器环境检查正式域名的响应头、偏好保存、对局与打工，以及本机接口和源码路径的 404。另用普通浏览器或不带凭证的 HTTP 客户端验证首页公开可访问。
4. 如需回退站点，在 Vercel 中找到上一份通过验收的生产部署并重新推广，复跑正式域名检查。回退应用不会回滚浏览器里的档案。

**检查临时访问权限。** `vercel curl` 访问受保护的部署时可能自动创建长期有效的访问凭证。留意 CLI 提示。如果为本次验收新建了凭证，检查结束后在项目的 **Settings → Deployment Protection → Protection Bypass for Automation** 中按创建时间核对，只撤销本次新建的条目。即使部署失败也要清理。不要把凭证复制进仓库或测试日志。

## 参考

- [Static Configuration with vercel.json](https://vercel.com/docs/project-configuration/vercel-json) 定义安装、构建、输出目录和响应头。把设置纳入版本控制可避免控制台与本地构建入口不一致。
- [Exclude Files from Deployments with .vercelignore](https://vercel.com/docs/deployments/vercel-ignore) 说明 CLI 上传清单的排除与放行规则。默认排除仓库根目录中的内容可减少误传本机数据的风险。
- [Supported Node.js Versions on Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) 列出可选运行时，项目使用与本地验证一致的 Node.js 26。
- [vercel deploy](https://vercel.com/docs/cli/deploy)、[vercel curl](https://vercel.com/docs/cli/curl) 和 [vercel promote](https://vercel.com/docs/cli/promote) 说明首次部署、暂缓分配域名、受保护页面检查与正式切换。先验收同一份生产产物再分配域名，可避免二次构建引入差异。

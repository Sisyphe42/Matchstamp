# 发布 Matchstamp 到 Cloudflare Workers

[打开 Matchstamp（Cloudflare Workers）](https://matchstamp.forsisyphe.xyz/) · [Vercel 部署](vercel.md) · [数据迁移](../README.md#备份与迁移) · [素材范围](../ASSETS.md#公开网页版)

Cloudflare Workers 与现有 Vercel 站点（`https://matchstamp.vercel.app/`）并行共存，使用同一份 `npm run build:web` 网页版产物和相同的安全响应头。浏览器存储按站点源隔离，`matchstamp.vercel.app` 与 `matchstamp.forsisyphe.xyz` 各自独立保存档案和加密凭证。日常使用请固定其中一个域名；切换入口前先导出备份，再到目标站点恢复，原片和社区凭证需另存。同一个 Worker 另有 `https://matchstamp.sisyphe.workers.dev/` 地址，但不能用这个地址替代正式域名：正式域名与 `workers.dev` 的浏览器档案互不相通，社区凭证也需要分别保存。

本项目使用[预装网页](game-plugins.md#两种网页版)。发布客户端和独立插件不会更新 Worker。网站升级应保留原域名，浏览器会按[兼容约定](compatibility.md#数据入口)迁移同源旧档案。手动安装的插件保存在当前浏览器，无需给 Worker 增加插件存储。浏览器可能自动清理网站数据，请定期备份。

## 架构与安全基线

- **单文件静态产物**　复用 `npm run build:web` 生成的 `dist-web/index.html`，通过 Workers Static Assets（`assets.directory = "./dist-web"`、绑定 `env.ASSETS`）提供。保持 `dist-web/` 内只有单个 HTML，不向其中写入 `_headers` 等额外文件，以免破坏产物检查或影响 Vercel 发布。
- **入口全量接管**　[`wrangler.json`](../wrangler.json) 设置 `run_worker_first: true`、`html_handling: "none"` 和 `not_found_handling: "none"`，所有请求先进入 [`worker/index.ts`](../worker/index.ts)：
  - `/` 与 `/index.html` 仅允许 `GET` / `HEAD`（其余方法返回 `405` 与 `Allow: GET, HEAD`），从 `env.ASSETS` 拉取 `/index.html` 并统一写入 `Content-Security-Policy`、`Referrer-Policy`、`X-Content-Type-Options` 三项响应头（与 [`vercel.json`](../vercel.json) 完全一致），`Cache-Control` 额外带 `no-transform`（`public, max-age=0, must-revalidate, no-transform`）；遇到 `304` 或 `HEAD` 时返回空体。
  - `/api/schedules` 复用 [`api/schedules.ts`](../api/schedules.ts) 中的 `createSchedulesHandler`，以 `{ omitCredentials: true, cacheHeader: "cdn" }` 调用 [`publicScheduleCache`](../plugins/splatoon3/rotations/upstream.ts) 读取 Splatoon3.ink（失败时回退 Spla3 API），返回 `Cache-Control: public, max-age=0, must-revalidate` 与 `CDN-Cache-Control: public, s-maxage=<ttl>`，错误响应禁止缓存。
  - `/api/stat-uploads` 复用 [`api/stat-uploads.ts`](../api/stat-uploads.ts) 中的 `handleStatUploads` 做只读转发，仅允许同源 HTTPS `POST` 并转发给 stat.ink 的两个固定 `uuid-list` GET 接口，不保存或记录密钥。
  - 其余所有路径返回 `404`、`Cache-Control: private, no-store` 与 `X-Content-Type-Options: nosniff`，确保 `/mcp`、`/__matchstamp/*`、`/.env`、`/wrangler.json`、`/worker/index.ts`、`/api/schedules.ts`、`/api/stat-uploads.ts`、`/src/main.tsx` 和 `/package.json` 等均不可访问。
- **零日志与零密钥**　[`wrangler.json`](../wrangler.json) 显式关闭观测日志（`"observability": { "enabled": false }`）与临时预览域名（`"preview_urls": false`），不配置任何环境变量或社区密钥。
- **产物上限校验**　[`scripts/check-web.mjs`](../scripts/check-web.mjs) 校验 `dist-web/index.html` 不超过 Cloudflare Workers 25 MiB 单个静态资源上限，并校验 HTML meta CSP、`vercel.json` CSP 与 `worker/index.ts` CSP 完全一致（采用 1A 策略 `connect-src 'self' https:`）。
- **禁止边缘改写 HTML**　`no-transform` 让 Cloudflare 传送响应时不改写页面正文。正式域名所在的 `forsisyphe.xyz` zone 开启了 Cloudflare 的 JavaScript Detections（Precursor），若不阻止，边缘会在 HTML 末尾注入内联脚本，被页面的严格 CSP 拦截并在控制台产生报错。自定义域名的这个设置只影响 `forsisyphe.xyz` 下的站点；用 `no-transform` 既能不依赖控制台设置，也能避免其他 zone 级功能改写单文件页面。

## 与 Vercel 运行时差异

- **省略 `RequestInit.credentials` 与 `referrerPolicy`**　`workerd` 运行时未实现 `RequestInit.credentials` 与 `referrerPolicy`，传入该字段会直接抛出 `TypeError`。因此 `worker/index.ts` 以 `{ omitCredentials: true }` 调用 `handleStatUploads` 与 `createSchedulesHandler`（Workers 出站 `fetch` 本身不携带浏览器 Cookie）；Vercel 默认入口仍保留 `credentials: "omit"` 与 `referrerPolicy: "no-referrer"`。
- **CDN 缓存头**　`/api/schedules` 在 Vercel 上输出 `Vercel-CDN-Cache-Control`，在 Cloudflare Workers 上通过 `cacheHeader: "cdn"` 输出标准 `CDN-Cache-Control`。
- **强制禁止重定向**　`wrangler.json` 使用 `compatibility_date: "2026-12-22"`，原生启用 `fetch_redirect_error`，使出站请求中的 `redirect: "error"` 生效，避免授权头随上游重定向泄漏。
- **入口导出约束**　`worker/index.ts` 仅默认导出 `ExportedHandler`（不具名导出非 handler 常量），以免 `workerd` 启动时报 `Incorrect type for map entry`。

## 构建、验证与本地调试

从仓库根目录运行，当前验证环境为 Node.js 26 与全局安装的 Wrangler（不写入 `package.json`，避免影响 Vercel 安装）：

```sh
npm ci
npm test
npm run build:web
node e2e/web.mjs
wrangler deploy --dry-run
```

本地调试 `wrangler dev` 时，Wrangler 默认会自动读取仓库根目录 `.env` 作为本地 secrets 绑定（虽然 `worker/index.ts` 不读取任何环境变量，且 `wrangler deploy` 不会上传 `.env`）。验证公开网页版时，建议传入一个空文件的 `--env-file` 参数以避免加载本机 `.env`：

```sh
wrangler dev --port 8787 --ip 127.0.0.1 --env-file <空文件路径> --show-interactive-dev-session=false
```

## 部署、验收与回退

1. **安装与登录**：运行 `npm install -g wrangler`、`wrangler login`，再用 `wrangler whoami` 确认目标账号。首次在账号下使用 `workers.dev` 时，需先在 Cloudflare 控制台确认已注册子域名。
2. **构建与发布**：运行 `npm run build:web && wrangler deploy`，记录输出的线上地址与 Version ID。当前 Worker 名称为 `matchstamp`，正式地址为 `https://matchstamp.forsisyphe.xyz/`（自定义域名 `matchstamp.forsisyphe.xyz` 已在 `workers/domains` 绑定到该 Worker）。
3. **线上验收**：新建 `workers.dev` 子域名首次部署后，TLS 证书可能需要数十秒生效。生效后执行：
   - 无 Cookie / 无认证请求核对 `GET /` 返回 `200`、SHA-256 与 `dist-web/index.html` 一致、`HEAD /` 返回 `200`，四项安全响应头符合预期。
   - 确认 `GET /` 响应带 `Cache-Control: public, max-age=0, must-revalidate, no-transform`，且响应正文不含 `challenge-platform` 或 `cloudflareinsights` 等 Cloudflare 注入脚本。
   - `node e2e/web.mjs https://matchstamp.forsisyphe.xyz/`（验证响应头、`/api/stat-uploads` 405/401/403、12 个敏感与源码路径 404、凭证保存解锁、日程、对局、打工与隔离）。
   - `node e2e/video.mjs https://matchstamp.forsisyphe.xyz/`（需本机安装 FFmpeg，验证在线加载后断网解析录像）。
   - 如需检查同一个 Worker 的 `workers.dev` 地址，用同样命令替换主机名；这两个地址共用同一份代码与静态资源。
4. **回退**：运行 `wrangler deployments list` 查看历史版本，用 `wrangler rollback` 回退到上一份通过验收的版本，再复跑正式域名检查。回退不会回滚浏览器中已保存的档案。

### 可选 Git 自动构建（Cloudflare Workers Builds）

如需推送 `main` 后由 Cloudflare 自动构建部署，可在 Cloudflare 控制台为 `matchstamp` Worker 关联仓库的 `main` 分支：

- **Root directory**：`/`
- **Build command**：`npm run build:web`
- **Deploy command**：`npx wrangler deploy`
- **环境变量**：不配置任何社区密钥或模型密钥。

## 参考

- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)：说明静态资源目录、`env.ASSETS` 绑定与单页 HTML 托管方式。
- [Static Assets Routing](https://developers.cloudflare.com/workers/static-assets/routing/)：说明 `run_worker_first`、`html_handling: "none"` 与 `not_found_handling: "none"` 的路由优先级，采用入口统一加安全响应头并隔离非白名单路径为 404。
- [Cloudflare Workers Limits](https://developers.cloudflare.com/workers/platform/limits/)：核对单个静态资源 25 MiB 上限，并在 `scripts/check-web.mjs` 中落地校验。
- [Wrangler Configuration](https://developers.cloudflare.com/workers/wrangler/configuration/)：用于配置 `wrangler.json`、`workers_dev`、`preview_urls` 与 `observability.enabled = false`。
- [Compatibility Flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/)：核对 `fetch_redirect_error` 默认启用日期为 `2026-12-22`，保证出站 `redirect: "error"` 生效。
- [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)：说明可选的 Git 自动构建与部署命令配置。

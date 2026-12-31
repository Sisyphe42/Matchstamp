# 斯普拉遁 3 网页服务

插件的[路由声明](../server/web.json)由站点纳入白名单。正式站使用 [Cloudflare Workers](../../../docs/cloudflare-workers.md)，开发站使用 [Vercel](../../../docs/vercel.md)。两个站点使用相同的只读处理器。

| 功能 | 网页版 | 本机服务 |
| --- | --- | --- |
| stat.ink、Splashcat 在线同步 | 手动同步公开战绩，可按 stat.ink 密钥核对上传编号 | 另支持本机密钥与自动检查 |
| Sendou 查询 | 选手、当前比赛、SendouQ 和赛事单场 | 同左 |
| [比赛和打工日程](rotations.md) | 同站匿名共享缓存，异常时可直连主源 | 本机只读服务合并请求，优先复用正式站缓存 |

## 浏览器存储与联网

在「导入」中输入的凭证默认只用于当前窗口。[加密保存](../ui/WebCredential.tsx)单独确认，使用[浏览器加密模块](../../../src/webCredentials.ts)和独立 IndexedDB。每条记录以档案 ID 和站点为键。独立口令经 PBKDF2-HMAC-SHA-256 迭代 600,000 次，使用随机 16 字节盐，派生不可导出的 AES-256-GCM 密钥。每次加密生成随机 12 字节 IV，格式版本、档案 ID 与站点一起参与认证。口令与派生密钥不持久化。解锁后仅保留本次窗口的访问能力，切换来源、回到公开读取或关闭导入窗口时失效。删除档案后清除对应密文。加密仅保护保存的凭证，不能抵御已控制页面或设备的软件。档案和导出的档案 JSON 仍为明文。

| 用户操作 | 请求去向 | 凭证范围 |
| --- | --- | --- |
| 同步公开战绩、按链接补录 | 浏览器直连 stat.ink 或 Splashcat | 匿名，不带 Cookie、密钥或来源页 |
| 打开日程页 | 优先同站 `GET /api/schedules`，不可达时可回退到 Splatoon3.ink 的 `/data/schedules.json` | 不带凭证、来源页或个人数据，不跟随重定向 |
| 查询选手或比赛 | 浏览器直连 Sendou 的四类只读接口 | 只发送当前档案手填或解锁的 Sendou 读取令牌，查询结果不入库 |
| 选择「使用密钥核对」，再检查或同步 | 同站 `POST /api/stat-uploads` 转发为 stat.ink 的 GET 请求 | 仅传本次 stat.ink 密钥和对战或打工类别，解锁口令、用户名和档案均不发送 |

[日程函数](../server/schedules.ts)只读固定的 Splatoon3.ink 与 Spla3 API 公开排班，主备规则见[日程数据与缓存](rotations.md#数据与缓存)。函数不接收查询参数、Cookie 或授权头。成功响应通过 `Vercel-CDN-Cache-Control` 在当前区域缓存至原始排班读取后一小时，错误响应禁止缓存。网页的连接白名单无需加入备用源。

实测 stat.ink 两个上传编号接口的浏览器预检均返回 405。为保留手动密钥核对，[Vercel 函数](../server/stat-uploads.ts)只访问 `/api/v3/s3s/uuid-list` 和 `/api/v3/salmon/uuid-list`。Vercel 运行时会在处理请求时接触密钥。函数检查同源、类别和 Bearer 格式，不接受自定义地址、不转发 Cookie、不跟随重定向，不记录或保存凭证。成功时仅返回校验后的 UUID 数组，异常只返回状态和空值。请求和响应禁止缓存。部署时不要添加请求头日志、记录请求内容的监控或社区密钥环境变量。

## 运行环境

- `/api/schedules` 复用 [`api/schedules.ts`](../../../api/schedules.ts) 中的 `createSchedulesHandler`，以 `{ omitCredentials: true, cacheHeader: "cdn" }` 调用 [`publicScheduleCache`](../rotations/upstream.ts) 读取 Splatoon3.ink（失败时回退 Spla3 API），返回 `Cache-Control: public, max-age=0, must-revalidate` 与 `CDN-Cache-Control: public, s-maxage=<ttl>`，错误响应禁止缓存。
- `/api/stat-uploads` 复用 [`api/stat-uploads.ts`](../../../api/stat-uploads.ts) 中的 `handleStatUploads` 做只读转发，仅允许同源 HTTPS `POST` 并转发给 stat.ink 的两个固定 `uuid-list` GET 接口，不保存或记录密钥。
- **CDN 缓存头**　`/api/schedules` 在 Vercel 上输出 `Vercel-CDN-Cache-Control`，在 Cloudflare Workers 上通过 `cacheHeader: "cdn"` 输出标准 `CDN-Cache-Control`。

## 参考

- [Sendou API](https://docs.sendou.ink/api/) 和 [Endpoints](https://docs.sendou.ink/api/endpoints/) 说明令牌资格、用途与选手及比赛的读取范围。查询单独展示，不能代替个人历史导入。
- [stat.ink v3 路由](https://github.com/fetus-hina/stat.ink/blob/master/config/web/urlRules/api3.php)和[鉴权配置](https://github.com/fetus-hina/stat.ink/blob/master/controllers/ApiV3Controller.php)说明上传编号的预检和 Bearer 鉴权范围。[MDN 跨源资源共享](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)解释了携带鉴权头的跨站请求为何需要预检，因此仅转发这两个无法直连的请求。
- [MDN · AbortController.abort()](https://developer.mozilla.org/en-US/docs/Web/API/AbortController/abort) 说明控制器可以中止请求和响应体读取。日程函数用同一计时器覆盖这两步，在一轮读取结束后取消计时。
- [Vercel Edge Runtime](https://vercel.com/docs/functions/runtimes/edge) 说明边缘函数入口、请求对象、控制器和计时器。公开排班单独部署，错误分支按名称识别超时，避免依赖运行时的全局构造器。
- [Using the Node.js Runtime with Vercel Functions](https://vercel.com/docs/functions/runtimes/node-js)说明 `api/` 入口及标准 Fetch 处理方式，适合将两个固定的只读请求集中在一个函数。
- [MDN deriveKey](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey)、[MDN AesGcmParams](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) 和 [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)用于核对浏览器密钥派生、IV、附加认证数据和迭代次数。使用浏览器原生接口，无需把口令发送到服务器。

# 斯普拉遁 3 插件维护

遵守[通用插件规则](../AGENTS.md)。这里维护《斯普拉遁 3》的专用逻辑与声明。

- 保留 [SDK v3 模块清单](plugin.json)的 `splatoon3` 标识，以及旧档案缺少游戏字段时的归属。按[记录说明](docs/records.md)复验对战和打工。切到自建游戏后不能出现本插件的同步、打工和专属入门。
- [数据集](data/README.md)、[图片](assets/previewImages.ts)、[主题纹理](assets/previewTextures.css)和[字体声明](licenses/SplatoonFonts.txt)只在插件内维护。新增素材同步更新 [ASSETS.md](ASSETS.md)、清单、网页构建白名单和验收。`splat-assets/` 扩展包与个人媒体不可上传。
- 公开战绩由用户主动从 stat.ink 和 Splashcat 匿名直读。Sendou 令牌只发往官方查询接口。仅用户阅读说明并选择密钥核对后，才可经同站函数转发 stat.ink 密钥到两个固定的上传编号接口。禁止保存、记录或回显密钥。浏览器凭证默认临时使用，选择保存后由宿主按档案及来源加密。
- [日程](docs/rotations.md)仅使用匿名请求。桌面中转不解释数据字典。修改[网页服务](docs/web.md)时同步 [站点路由](server/web.json)、两站接线、CSP、缓存、错误响应和断网用例。
- 从根目录运行 `npm test`、`npm run test:sdk`、`npm run test:web`。按改动补跑 `node e2e/import.mjs`、`node e2e/rotations.mjs` 或 `node e2e/video.mjs`。服务上线后用对应站点复验。

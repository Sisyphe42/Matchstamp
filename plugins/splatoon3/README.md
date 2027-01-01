# 斯普拉遁 3

这个插件为 Matchstamp 提供对战与打工记录、轮换日程、社区战绩导入和录像分析。它不会登录你的 Nintendo 账号。

[清单与兼容范围](plugin.json) · [用户指南](../../README.md) · [图片、字体与权利说明](ASSETS.md) · [维护规则](AGENTS.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img src="docs/images/overview-light.png" alt="《斯普拉遁 3》演示档案的总览，显示所选 30 局的胜率、逐局结果和常用武器" width="100%">
</picture>

## 安装与升级

正式站、开发站和离线版已预装。桌面版可在 **选择游戏** 下载并安装，基础网页版可在 **插件管理** 上传 `splatoon3-1.0.0.mspkg`。首次安装请核对来源、权限和校验值。模块可以访问宿主页面和本地档案。

[《斯普拉遁 3》1.0.0](plugin.json) 声明支持 Matchstamp 1.0.x、档案 v2 与本机设置 v1。软件与插件这次恰好使用相同发行号，判断能否运行仍以声明为准。

0.5.0 的《斯普拉遁 3》模块声明上限为 0.6.0。桌面版升级到 1.0.0 后，若看到缺少插件，进入 **插件管理**，从发行列表安装 1.0.0 版，或上传同版 `.mspkg`。不用删除档案、清除站点数据或修改旧清单。安装后核对原有记录和素材关联，按需重新授权。预装网页随站点更新，曾主动移除的插件仍需从外部包重新安装。

## 插件语言

在 **资料与设置 → 游戏设置 → 插件语言** 选择简体中文（默认）、日本語或 English。设置即时生效，影响本插件的总览、对战与打工、分析、日程、导入、设置和入门讲解。插件提供的日程入口会一起切换。Matchstamp 的公共导航和通用操作使用 **资料与设置 → 软件设置 → 软件语言** 中的选择。软件语言和插件语言可以分别切换。

同一浏览器、同一站点的各档案共用语言偏好。偏好保存在本地 `localStorage` 的 `matchstamp:splatoon3:language` 中，不进入档案或备份。清除站点数据会恢复简体中文。浏览器禁止保存时，切换只在当前窗口生效。

已收录的场地、武器等可用中日英名称搜索。切换语言会保留筛选条件、原始战绩、昵称和手记。没有日文译名的装备沿用英文名，未收录的名称按原文显示。

## 个人战绩导入与同步

使用《斯普拉遁 3》插件时，在个人档案点 **导入**，选择来源，核对玩家身份、对局和重复记录后再保存。没有外部数据时，可以从 **手记一局** 开始。

| 手头的数据 | 可以做什么 |
| --- | --- |
| stat.ink 用户名、单局链接或 JSON | 读取公开对战和打工，增量同步、补录历史或核对缺项 |
| Splashcat 用户名或支持的单场文件 | 导入公开对战，与已有来源核对 |
| s3si.ts、s3s、nxapi 导出文件 | 从包含逐局详情的文件读取对战或打工 |
| Sendou 令牌 | 查询选手、当前比赛、SendouQ 和赛事单场，结果留在查询窗口 |

Matchstamp 读取已经保存的结算，无需提供 Nintendo 账号。详见[来源及字段覆盖](docs/import-coverage.md)、[个人战绩来源](docs/personal-sync.md)和[日程](docs/rotations.md)。

### 网页版社区凭证

公开列表可匿名读取。Sendou 令牌由浏览器直发官方查询接口。只有在阅读说明并主动选择密钥核对后，stat.ink 密钥才会经本站只读函数转发，限于查询对战和打工的近期上传编号，服务端不保存密钥。

默认只在当前导入窗口使用凭证。选择保存后，凭证按档案和来源加密保存在当前浏览器，解锁口令不上传、不保存。本机配置不会带到公开站点。切换来源或关闭窗口后需要重新解锁。

## 记录和复盘

按[场地和比赛记录](docs/design.md)回看表现。录像事件在本地识别，方法和局限见[画面检测](docs/video-analysis.md)。外部助手使用[宿主协议](../../docs/runtime-mcp.md)，游戏扩展的统计口径见[插件查询](docs/records.md)。

## 开发

[界面文案](i18n/messages.json)、[入门讲解](i18n/guide.json)和[游戏术语](i18n/terms.json)用简体中文作键，译文依次为英文、日文。`{0}` 等占位符可按语序调整，英文 `{0:s}`、`{0:es}` 在对应数量不为 1 时补上复数词尾。筛选值、来源标识和撤销标记使用档案中的原值，只在显示时翻译。

在仓库根目录运行 [`npx tsx --test tests/splatoon-i18n.test.ts`](../../tests/splatoon-i18n.test.ts) 检查词表、搜索与数据兼容。执行 `npm run build` 后运行 [`node e2e/splatoon-i18n.mjs`](../../e2e/splatoon-i18n.mjs)，验证切换、刷新、手录、备份与撤销。

从仓库根目录运行 `npm run plugin:pack -- splatoon3`。用 `npm run test:sdk` 验证移除、上传与重装。涉及战绩和日程时分别运行 `node e2e/import.mjs` 和 `node e2e/rotations.mjs`，先按脚本要求构建页面。

- [导入流程与验证](docs/data-import-plan.md)和[社区接口约束](docs/community-apis.md)
- [网页凭证与站点服务](docs/web.md)和[服务声明](server/web.json)
- [数据集](data/README.md)、[场地图](STAGES.md)和[第三方许可](licenses/)
- [维护工具](tools/)和[插件测试](../../e2e/splatoon-plugin-lifecycle.mjs)

本插件原创代码及文档使用 [MIT](licenses/Code.txt)。任天堂及其他权利人的游戏素材、数据、字体和商标不在该许可范围内。项目尚未取得任天堂对外发行许可。再分发前请核实各项授权。

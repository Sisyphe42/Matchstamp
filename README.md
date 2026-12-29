<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-en-inverse.svg">
    <img src="brand/lockup-en.svg" width="320" alt="Matchstamp">
  </picture>
</h1>

<p align="center">
  <a href="https://matchstamp.vercel.app/"><strong>打开网页版</strong></a> ·
  <a href="#第一次使用">第一次使用</a> ·
  <a href="#在本机运行">在本机运行</a> ·
  <a href="#备份与迁移">备份与迁移</a> ·
  <a href="#开发和验证">开发和验证</a>
</p>

**Matchstamp** 是一款个人游戏复盘工具。选中一场比赛，就能查看结算、回放关联的录像，或从一条笔记跳回当时的画面。内置《斯普拉遁 3》的对战和打工分析，其他游戏可以自己添加。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img src="docs/images/overview-light.png" width="100%" alt="演示档案的总览。最近一个活跃日共 20 局，13 胜 7 负。第 18 局落败，纯击倒为 1。">
</picture>

## 第一次使用

[打开 Matchstamp](https://matchstamp.vercel.app/) 就能试用 60 场虚构对战和 12 次打工。先在 **总览** 选「Matchstamp 入门」或「斯普拉遁 3 入门」，跟着页面操作。练习使用临时档案，随时可以退出。

### 从一场失利开始

上图中，第 18 局只有 1 次纯击倒，接下来两局却都赢了。三场都是真格鱼虎，哪两场在同一张地图上？

1. 在 **总览 → 逐局纯击倒** 中，把光标移到最后三根柱上。第 18 局和第 20 局都在金眼鲷美术馆。
2. 依次点开这两根柱子，查看结算和选手配装。第 18 局用斯普拉射击枪，打了 2 分 21 秒。第 20 局换成斯普拉滚筒，打了 5 分 13 秒。比较击倒数时也要看局时。
3. 有自己的录像时，在 **媒体 → 打开素材** 选择文件。点 **关联对局**，填入这场比赛的起止时间。一段长录像可以关联多场比赛。
4. 选中播放器，拖到关键时刻，按 `M` 添加书签，写下「这次推进时，队友都在场吗？」并保存。下次打开 **复盘**，点这条书签就能回到画面。

没有录像也可以收藏比赛、写笔记或保留回放码。打工记录在 **对局 → 打工**，可逐波核对配额、武器和头目结果。播放器里的 **解析视频** 会在本机识别画面提示，标出值得回看的时间点。短暂提示可能漏掉，结算以战绩为准。[查看视频解析规则](docs/video-analysis.md)

### 记录自己的游戏

点 **退出演示** 后，可以手记一局或批量导入。玩其他游戏时，打开 **切换游戏 → 添加游戏**。同一游戏的不同账号可以各建一份档案。

在 **资料与设置** 中，档案资料管理当前账号，游戏设置影响同一游戏的所有档案，软件设置影响整个应用。想重新练习时，两个入门入口分别在软件设置和游戏设置里。

## 在本机运行

| 入口 | 适合做什么 | 打开方式 |
| --- | --- | --- |
| [网页版](https://matchstamp.vercel.app/) | 直接试用、导入文件、同步公开战绩、回看本地素材 | 用 Edge 或 Chrome 打开 |
| 本机版 | 社区同步、内置 AI、MCP、游戏插件 | 双击已有的 `Matchstamp.exe`，或运行下方命令 |
| 离线单文件 | 无网络时记录和复盘 | 用浏览器打开 `dist/index.html` |

从源码启动本机版需要 Git、Node.js 和 npm。项目使用 Node.js 26 验证。

```sh
git clone https://github.com/Sisyphe42/Matchstamp.git
cd Matchstamp
npm ci
npm run mcp
```

打开 [本机版 Matchstamp](http://127.0.0.1:4175/)，使用期间保持终端运行。这个服务同时提供页面、社区同步和 AI 接口。启动服务后，是否连接模型、是否向外部助手共享档案，都由你在页面中决定。

**请固定使用同一个入口。** 网页版、本机端口和离线文件各自保存数据。换入口前先[备份](#备份与迁移)。

## 个人战绩导入与同步

在《斯普拉遁 3》的个人档案里点 **导入**。对战与打工分批处理。Matchstamp 读取你已经保存或上传的战绩，无需提供 Nintendo 登录凭证。

| 已有数据 | 导入方式 |
| --- | --- |
| stat.ink 个人 JSON、s3si.ts、s3s 或 nxapi 的逐局文件 | 选择「本地文件」，可离线操作 |
| stat.ink 用户名、个人主页或单局链接 | 网页版和本机版可读取公开记录、补录历史 |
| Splashcat 用户名 | 网页版和本机版可读取公开对战、增量同步 |
| 自己整理的记录 | 手记一局，或下载模板后批量导入 |

网页版在你点击 **同步预览** 后才直接向所选站点请求公开战绩。无需密钥。按密钥核对近期上传、自动检查新局和 Sendou 查询仍需本机版。

先核对预览中的新增、重复和冲突，再确认导入。跨站点的疑似同局会默认跳过，可以对照开局时间、赛果和差异字段再决定是否合并。要撤销某批导入，打开 **资料与设置 → 档案资料 → 批次与修订**。

[文件与字段支持](docs/import-coverage.md) · [个人战绩同步](docs/personal-sync.md) · [社区接口](docs/community-apis.md)

## 用 AI 辅助复盘

本机版提供两种独立的接入方式，都在 **资料与设置 → 软件设置**。录像事件识别和战绩统计无需接入模型。

- **[内置 AI](docs/builtin-ai.md)**　在「模型设置」选择 OpenAI、Responses 或 Anthropic，填写接口并选择模型。本机 Ollama 走 OpenAI 模式。连接后从对局或媒体打开「AI 复盘」，发送前核对资料。笔记与画面默认不选，草稿经你确认才会保存。
- **[外部 AI · MCP](docs/runtime-mcp.md)**　在要共享的档案中点「开启 MCP」，复制客户端配置。默认只读战绩、统计和匿名队伍数据。要读取笔记、查看画面、传输原件或写入建议，需单独授权。共享最长 30 分钟，刷新页面或切换档案会撤销授权。

AI 建议与个人笔记分开保存。客户端配置含临时凭证，请勿贴到聊天或公开仓库中。

## 备份与迁移

1. 在原入口打开 **资料与设置 → 档案资料 → 备份当前档案**，逐份导出。档案是明文 JSON，包含战绩、笔记、书签、素材关联和已保存的 AI 建议。
2. 单独保管图片、录像原件与插件本机数据。备份不包含媒体文件、文件访问权限、临时解析结果或模型配置。
3. 到新入口选择 **从备份恢复**。恢复会创建新档案。去 **媒体** 重新连接原文件，抽查书签能否跳到正确时刻，再清理旧数据。

Windows 本机版加密保存模型密钥。[单独导出模型配置](docs/builtin-ai.md#导出和导入模型配置)时默认排除密钥。需要一起迁移时，勾选「包含密钥」并设置独立的文件口令。

## 开发和验证

安装依赖后，在仓库根目录运行。浏览器验收使用 Playwright 和 Edge，部分媒体用例还需要 FFmpeg。

| 任务 | 命令 |
| --- | --- |
| 开发与本机预览 | `npm run dev` 或 `npm run preview` |
| 生成离线 HTML | `npm run build` |
| 打包 Windows 本机版 | `npm run build:app` → `dist-app/Matchstamp.exe` |
| 验证公开网页 | `npm run build:web` 后运行 `node e2e/web.mjs` |
| 验证数据与接口 | `npm test` |
| 验证内置 AI 和 MCP | `npm run ai:test`、`npm run mcp:test` |
| 验证游戏插件 | `npm run plugin:verify` |

修改共用界面后，运行以下命令检查导航、设置、游戏切换、引导与单局详情。

```sh
npm run build
node e2e/navigation.mjs
node e2e/settings.mjs
node e2e/games.mjs
node e2e/onboarding.mjs
node e2e/demoUx.mjs
```

**扩展游戏**　[游戏插件 SDK](docs/game-plugins.md) 支持自定义侧栏页面、手记默认值、设置和入门路线。可以从[联赛手记示例](examples/game-plugin/plugin.json)开始。插件读取对局摘要需要当前档案授权。《斯普拉遁 3》由宿主直接实现。

**发布与素材**　Matchstamp 为非官方、非商业个人预览。公开网页与上方截图使用社区像素图标，署名与许可见[素材清单](ASSETS.md#社区资源)。本机版和普通离线构建含仅供本地预览的游戏素材。[Vercel 部署](docs/vercel.md)只使用 `dist-web/index.html`。

[开发约定](AGENTS.md) · [界面设计](docs/design.md) · [品牌资源](brand/README.md) · [开发交接](HANDOFF.md)

# Matchstamp 开发交接

## 2026-12-30 增量交接

- **日程、高光与导入核对**：侧栏新增「日程」（`src/rotations/`），覆盖纵向时间轴、活动比赛多场次卡片、打工配发与头目重设计、场地五项规则胜率卡片、简中游戏标题字体组合及离线排班文件导出/读取；「媒体 → 高光片段」（`src/HighlightLibrary.tsx`、`src/highlights.ts`）支持本机推荐确认、手记引用、集锦排序与静音/有声 WebM 导出；导入流程支持首次名牌改名与跨批次玩家身份核对。
- **入门引导与随页讲解**：`appCourse` 由 19 步扩至 22 步（新增「高光与集锦」章节），`gameCourse` 由 24 步扩至 29 步（新增「日程与场地」章节，使用内置离线示例排班 `practiceSchedule()`，不联网且不写入排班缓存）。`src/main.tsx` 为练习模式补充 `practiceRef` 同步更新，使高光确认收录和加入集锦可在纯内存中即时推进。`src/PageHelp.tsx` 补齐内置 AI、高光引用与日程相关说明，并允许在随页讲解期间切换对战/打工日程与素材库/高光片段。
- **文档与总览截图**：已按最新界面重新截取 `docs/images/overview-dark.png` 与 `docs/images/overview-light.png`（1376×1015），同步更新 `README.md`、`docs/design.md`、`docs/rotations.md`、`docs/import-coverage.md` 与 `docs/vercel.md`。
- **Vercel 自动部署现状**：项目 `sisyphe42s-projects/matchstamp` 已关联 `Sisyphe42/Matchstamp` 的 `main` 分支（Node.js 26），推送 `main` 会自动执行 `.vercelignore`、`npm ci --include=dev` 与 `npm run build:web`（含 469 项资源检查）并直推 `https://matchstamp.vercel.app/`；其他分支或 PR 会生成受保护的预览环境。项目无 Vercel 环境变量、无残留 Protection Bypass 令牌；`gitProviderOptions.createDeployments` 为 `disabled`（仅影响 GitHub Deployment 对象回写）；控制台启用了 `webAnalytics`，当前响应头与 CSP 未允许加载外部统计脚本。
- **本轮验证**：`npm test`（256 / 256）、`npm run build`、`npm run build:web`（469 项内嵌资源校验）、`node e2e/onboarding.mjs`、`node e2e/onboarding.mjs dist-web/index.html`、`node e2e/navigation.mjs`、`node e2e/settings.mjs`、`node e2e/games.mjs`、`node e2e/demoUx.mjs`、`node e2e/rotations.mjs`、`node e2e/highlights.mjs`、`node e2e/web.mjs`、`npm run plugin:verify` 全部通过；`vercel deploy --dry --json` 检查 676 个放行文件、66 个忽略项，`missing: []`、`bad: []`。

## 网页版与本机版（2026-12-29）

- [正式站点](https://matchstamp.vercel.app/)由 Vercel 的 `matchstamp` 项目托管。[发布与回退](docs/vercel.md)记录构建命令、上传清单和域名检查。网页端支持从 stat.ink 和 Splashcat 匿名导入公开战绩，使用仓库[内置游戏素材](ASSETS.md#公开网页版)。
- [内置 AI](docs/builtin-ai.md)与[外部 AI · MCP](docs/runtime-mcp.md)在本机版共用端口，分别连接和授权。模型设置支持 OpenAI、Responses、Anthropic，模型配置另行导入导出。网页需要这些能力时，先备份当前档案并另存原始素材，再到本机版恢复。
- 区分 `npm run build:web` 的 `dist-web/`、`npm run build` 的 `dist/` 和 `npm run build:app` 的 `dist-app/`。通用界面改动要验证网页版与本地预览的素材显示，避免把扩展素材包、录像、凭证或本机插件带入公开产物。

## 内置游戏与插件

《斯普拉遁 3》未使用游戏插件 SDK。先看[仓库开发约定](AGENTS.md)和[游戏接入方式](docs/game-plugins.md#游戏接入方式)。排查页面或数据串到其他游戏时，按以下顺序核对。

1. [档案归属](src/games.ts)按 `Profile.game` 判断。没有该字段的档案归入内置游戏。`gameId()` 返回的 `splatoon3` 是游戏标识，[插件绑定](src/plugins/settings.ts)只接受自建游戏。
2. [页面装配](src/main.tsx)为内置游戏直接渲染 `Battles`、`CoopView`、`Analysis` 和 `Detail` 等组件。自建游戏使用 `Generic` 和 `GenericEditor`，启用的插件另用 `PluginPage` 加载清单声明的页面。
3. [入门选择](src/Onboarding.tsx)为内置游戏返回 `gameCourse` 对应的课程。自建游戏只有在启用的插件提供 `guide` 时，才通过 `compileSteps()` 生成游戏入门。两条路径共用 `GuideCoach` 和临时练习档案机制。

## 自建游戏插件（2026-12-29）

从[插件开发指南](docs/game-plugins.md)、[页面 API](sdk/matchreel.d.ts)和[联赛手记示例](examples/game-plugin/plugin.json)开始。v2 支持多个侧栏页面、总览快捷入口、插件偏好和实操入门。保留 v1 路径校验和原有步骤 ID。

- `src/plugins/api.ts` 校验清单和引导步骤。`scripts/plugin-catalog.ts` 给开发服务和构建提供同一份页面包。变更清单、页面 API 或引导目标时，按[维护 SDK](docs/game-plugins.md#维护-sdk)同步对应文件和测试。
- `src/plugins/PluginPage.tsx` 启动隔离页面，`sdk/runtime.js` 提供浏览器 API。`src/plugins/bridge.ts` 按授权提供对局摘要，检查导航和写入命令。`src/plugins/settings.ts` 保存当前游戏与档案的本地数据。删除游戏或档案时清理对应的设置、权限和页面数据。
- `npm run plugin:verify` 在本机核对清单并逐个验收项目插件。`npm run plugin:test` 单独测试示例，传入 `-- <id>` 可验证某一插件。`npm run plugin:preview` 打开最后一次测试构建的本机服务。`npm run plugin:advice` 的建议单独显示。

## 设置分区（2026-12-29）

- `src/ProfileSettings.tsx` 负责当前档案。自建游戏隐藏导入批次、对战统计、打工与回放码提示。侧栏、游戏库与备份确认都用 `recordCount` 计算记录数。
- `src/GameSettings.tsx` 按当前游戏列出档案，复用游戏库编辑表单。只有内置游戏挂载 stat.ink 设置和斯普拉遁 3 入门。清空断点只处理该游戏现有档案的对战与打工游标。`subscribeBackfill` 监听本页写入和其他窗口的存储变更。自动检查沿用原有偏好和个人档案检查流程。
- `src/plugins/PluginSettings.tsx` 在自建游戏中管理插件选择、页面入口、插件入门和选项。读取权限随档案保存。已绑定的插件缺失时保留入口，允许用户停用或切换。
- `src/AppSettings.tsx` 展示软件外观、本机总量、Matchstamp 入门与通用许可。构建时按软件和游戏分别嵌入许可全文，游戏素材说明与像素图标许可放在游戏设置。
- 构建后运行 `node e2e/settings.mjs` 检查游戏和档案切换、设置持久化、补录断点范围、键盘与窄屏布局。指定 `MATCHSTAMP_PREVIEW` 时还会拦截本机配置请求，验证自建游戏不发起检查。

## Matchstamp 与斯普拉遁 3 入门（2026-12-30 更新）

演示档案和空档案的总览提供可选入口，自建游戏默认显示 Matchstamp 入门，也可以启用插件提供的游戏入门。已有战绩时在「资料与设置」下从「软件设置」打开 Matchstamp 入门，从「游戏设置」打开斯普拉遁 3 入门，从「插件设置」打开自建游戏的插件入门。操作说明见[第一次使用](README.md#第一次使用)。

- `src/Onboarding.tsx` 管理内置和插件课程。Matchstamp 22 步与斯普拉遁 3 的 29 步定义在 `src/tourSteps.ts`（保留全部既有步骤 ID）。浏览器分别用 `matchreel-onboarding:app` 和 `matchreel-onboarding:splatoon3` 记住步骤 ID 和显示状态，兼容旧版数字进度。插件课程按[插件 ID 与游戏 ID](docs/game-plugins.md#升级和存储)保存进度。禁用偏好存储时，进度仅在当前页面有效。
- `src/GuideCoach.tsx` 把提示放在当前页面或最上层弹窗。调整控件时一起检查 `data-guide`、`src/tourTargets.ts` 中的定位和重开规则。跳步只重开界面，不能重放保存动作。`src/tourLayout.ts` 跟踪滚动、尺寸和光标，`src/useTourInput.ts` 处理操作校验、表单提交放行、焦点与快捷键。
- `src/guidePractice.ts` 提供临时档案、查重样本、`practiceAcceptedHighlight()` 与离线示例排班 `practiceSchedule()`。练习媒体使用视频类型并预置一条示例高光线索；`src/main.tsx` 通过 `practiceRef` 同步应用内存中的练习修改，退出时恢复工作区。继续练习只恢复步骤。结束页的手记、导入和备份入口先退出练习，再交给原有流程。
- `src/PageHelp.tsx` 提供内置工作区（含日程、高光与内置 AI）和插件页面的随页讲解。允许切页、切换分类、切换对战/打工日程、切换素材库/高光片段和进入练习，拦截写入和导入等操作。新增控件时核对鼠标、触摸和键盘焦点下的说明。
- 运行 `npm run build` 和 `npm run build:web` 后，分别用 `node e2e/onboarding.mjs` 与 `node e2e/onboarding.mjs dist-web/index.html` 验证离线版和网页版。将 `MATCHSTAMP_PREVIEW` 设为本机演示服务根地址可复测联网入口。测试覆盖两条路线（含高光集锦、日程场地卡、活动比赛筛选与打工日程）、随页讲解、暂停续练、跳步、触控、排班缓存隔离及练习期间的数据库写入监测。同步只验证面板入口，不读取个人战绩。

## Splashcat 云端同步与跨源去重（2026-12-28）

从「导入 → Splashcat 同步」用公开用户名读取对战，支持最近、增量和历史续传。使用方式与字段边界见[导入覆盖](docs/import-coverage.md#splashcat-对战同步)，接口和依据见[云端来源筛查](docs/community-apis.md#splashcat)。

- 固定 GraphQL 查询在 `src/splashcatRequest.ts`，站点、路径和凭据检查在 `communityServer.ts`。客户端在 `src/splashcat.ts` 解析分页，映射结算并复用现有上传编号算法。跨站候选默认跳过，确认后按关联来源查重。每个档案独立保存历史游标。
- 实测通过本机服务匿名读取两个相邻页，各 10 场。首批临时档案备份恢复后，增量重读均判为重复，撤销后为空。没有将公开样本写入日常档案，没有使用个人密钥。双站同局、不同语言、账号隔离及分页故障用构造数据验证。
- 本轮通过 156 项单元测试、20 组浏览器脚本、普通与演示构建。320–1280 像素五档宽度下同步面板未溢出。两份构建均未检出本机密钥或服务端查询模板。
- 只同步对战。活动名称未取，部分装备或名牌可能为空。后续若获得同一玩家在两站的同场样本，可进一步复验跨站编号命中率与不同上传工具的差异。

## P4 云端来源调查（2026-12-28，接入前）

[实测与接入建议](docs/community-apis.md#p4-云端来源筛查)已修正此前对 Splashcat 编号转换的判断。对战优先评估固定 GraphQL 只读查询，原生格式需要独立映射。接入前用双站同局核实编号换算和人工确认流程。打工继续以 stat.ink 为主，Salmonia3+ 尚缺可验证的第三方个人历史读取方式。本轮只调查，未新增同步入口。

## 外部战绩导入覆盖（2026-12-28）

本地分支 `feat/import-coverage`，未推送。入口见 [README](README.md#个人战绩导入与同步)，字段范围、公开样本与命令见[覆盖与复验](docs/import-coverage.md)。素材信息见[素材清单](ASSETS.md)。

- P0–P3 优先实现 stat.ink 云端补录。入口在「导入 → stat.ink 同步 → 读取范围」。单局可粘贴分享链接，核对公开历史每类最多 100 页，超出后分批补录。手动增量会检查已读局的缺项。保留现有文件兼容性，本轮没有新增文件工具或其他站点适配器。
- 公开与私人打工分开统计。旧档案缺少私人标志、跨级差值有误或武器空位曾被压缩时，需重读可用的源记录。预计头目不计入实际战果。对战活动、祭典特殊赛与打工点数等可在筛选后查看。站内公开备注与本地笔记分开保存。
- 建议先备份，再按模式核对公开历史或分批完整补录。自动检查只核对近期上传编号。原有备份仍使用版本 1，无需迁移。旧版 SplatNet 打工记录如有原文件，先重导以补齐匹配编号。
- 公开只读验证覆盖 188 场对战、424 班打工，以及 Splatoon3.ink 排班等五项请求。模拟旧档案验证了补全、备份恢复、重复导入与打工撤销。未读取或改写实际个人档案，未使用 Nintendo 登录或执行上传。
- 150 项单测、19 组端到端脚本、普通和演示构建通过。两种产物均未检出本机密钥，离线产物禁止网络连接。单局和列表使用匿名公开样本验证，私人打工隔离、导出工具封装和授权请求以模拟样本验证，后续遇到新版本应先核对字段和身份编号。
- 结算不能还原逐秒事件、头目残余血量或缺失的录像。Sendou 和 Splatoon3.ink 只查询。Splashcat 只接收带原始详情的对战文件。

## 下一阶段数据导入与同步（2026-12-24 交付）

- **增量同步与完整历史补录（`src/communitySync.ts`、`src/CommunityPanel.tsx`、`src/DataTools.tsx`）**：新增 `knownStatInkIds`（含跨源关联记录）、带指数退避重试与中止响应的 `fetchStatInkPage`、`readStatInkIncremental`（本地水位连续命中早停、2 页翻页漂移容忍、全覆盖就地提示）与 `readStatInkBackfill`（公开列表不受 500 条编号上限约束，单页失败后保留已读页供预览导入，按档案在 `localStorage` 记录不含密钥的续传游标并支持回叠 1 页续传）。
- **自动同步检查与新局提醒（`src/autoSync.ts`、`src/main.tsx`）**：仅在本机服务模式、非演示/非自建档案、且 `.env` 配有本机密钥时，在前台低频只读核对 `uuid-list` 未入库局数；全程不写 IndexedDB（零多窗口冲突），普通单文件构建零网络请求。检测到新局后在顶栏下方展示温和提醒条 `.syncNotice`，点击直达 `stat.ink` 同步页，本地入库后即时归零；同步面板提供开关、5/10/30 分钟频率与立即检查。
- **对战数据丰富化（`src/model.ts`、`src/validation.ts`、`src/importer.ts`、`src/splatnetExport.ts`、`src/battleChanges.ts`、`src/core.ts`、`src/Battles.tsx`、`src/BattleCards.tsx`、`src/richBattle.css`）**：双源结构化提取段位（含 S+ 级别与升段战）、正负段位分变化、X/开放/活动/祭典/武器战力、局内徽章、对战记忆代码、队伍阵营/角色/连胜与 8 人配装/名牌称号；支持重同步无损回填旧记录（保留笔记/标签/收藏），支持 `Ctrl+K` 检索。单局详情紧凑展示（兼容历史 `extra` 回退）并将配装收入默认折叠区，实测 360×840 窄屏无横向溢出。
- **打工模式接入（`communityServer.ts`、`src/coopImport.ts`、`src/CoopView.tsx`、`src/coop.css`、`src/HistoryPanel.tsx`、`src/Home.tsx`）**：本机代理白名单扩展支持 `salmon3.json` 与 `/api/v3/salmon/uuid-list`；`Profile.coops` 独立存储并完全向后兼容 `ink-archive v1` 备份（不写入 `profile.history`）。支持 stat.ink 打工同步与 s3si.ts `COOP` 本地多文件导入及跨源 UUID 去重；保持 6 个顶级侧栏导航不变，在「对局记录」页内提供「对战 / 打工」分段切换，提供打工总览统计、筛选、Wave/成员/Boss 详情、笔记编辑、总览打工近况卡与批次撤销。
- **本轮验证结果**：`npm run build`（`dist/index.html`，`connect-src 'none'`）、`npm run build:demo`（`video-lab/web/index.html`，`connect-src 'self'`）通过且均不含 `.env` 密钥；`npm test` **116 / 116** 通过；13 组 Playwright E2E（`demoUx`、`nextStageSync`、`communitySync`、`import`、`batchReview`、`navigation`、`stages`、`archive`、`analysis`、`scale`、`games`、`covers`、`film`）全部通过。
- **游戏内图标全量化、对局表格重构、本地 Splatoon 字体与全站动效（`src/GameIcons.tsx`、`src/fonts/BlitzMain.woff2`、`src/motion.css`、`src/Battles.tsx`、`src/richBattle.css`、`src/BattleCards.tsx`、`src/battleCards.css`、`src/CoopView.tsx`、`src/coop.css`、`src/Home.tsx`、`src/themes.css`、`src/main.tsx`、`ASSETS.md`）**：
  - 引入轻量离线 WOFF2 字体 `src/fonts/BlitzMain.woff2`（81.8 KB，单文件完全内联、零外部请求）并注册 `"Splatoon"` 字族，应用于 `.ink-mode` 胜率、比分、战力、表格数值、分析数字与打工计数。
  - 新增 `src/GameIcons.tsx`，将 `@hacceuee/s3-pixel-icons` 完整封装为类型化像素图标库：27 种装备技能块（`AbilityIcon`，中英文别名归一）、大厅/队列（`LobbyIcon`）、金银徽章（`MedalIcon`）、皇冠（`CrownIcon`）、三色身份（`RoleIcon`）、段位徽标（`RankTierIcon`）与打工全套图标（`CoopRuleIcon`、`EggIcon`、`ScaleIcon`、`TideIcon`、`HazardMaxIcon`、`RescueIcon`、`CoopStageIcon`、`CoopBossIcon`）。
  - 深度重构 `.ink-mode` 主对局表（`table.battleTable`）与单局详情双队记分板（`.rosterTeamBlock`）：主表采用深炭墨表头 + `StatSticker` 图标列头、左侧胜/负霓虹色条、斜切结果/KO 胶囊、44×24 场地缩略图、`RuleIcon` / `WeaponSticker` / `LobbyIcon` 与段位/战力微标；详情记分板按双队分块展示队色、连胜、总击倒/总涂地、`CrownIcon` 与 22px `WeaponSticker`；配装区改用 SplatNet 3 风格 1 大 3 小像素技能圆槽。`.simple` 主题保持清爽浅色。
  - 打工视图、熊先生详情与首页打工近况卡全面替换为游戏内像素图标；新增全站微动效系统 `src/motion.css`（页面淡入、弹窗入场、比分/Wave 进度条平滑伸展、徽章与卡片微浮、按钮按压反馈、Toast 弹入），严格受全局 `data-motion="auto" | "on" | "off"` 三态控制。
  - **NSO 选手卡片弹窗与表格深度对齐（`src/PlayerCardModal.tsx`、`src/weaponKits.ts`、`src/GameIcons.tsx`、`src/Battles.tsx`、`src/BattleCards.tsx`、`src/Home.tsx`、`src/richBattle.css`、`tests/weaponKits.test.ts`）**：
    - 移除单列配装折叠区，改为点击记分板任意选手行弹出 1:1 对标 NSO 鱿鱼圈 3 的选手卡片弹窗（顶部队色网点铭牌含称号/`#tag`/皇冠、居中主武器 + 副武器/大招像素槽、三列头/衣/鞋装备与 1 大 3 小像素技能圆槽、底部 `57 AP` 标准 `1.0 / 0.1` 词条统计）。
    - 新增全量 174 把武器套装映射 `src/weaponKits.ts`（并支持从 s3si.ts / stat.ink 导入直采 `sub`/`special`）及全部 14 种副武器、19 种特殊武器像素图标。
    - 胜/败统一采用 `WIN!` / `LOSE...`；主对局表与单局记分板数值表头改为纯图标（保留 `.sr-only` 无障碍语义），每行特殊武器列显示对应武器大招像素图标，涂地数值统一带 `p` 后缀。`npm test` **118 / 118** 通过。
- **游戏主题 NSO 重构、成熟设置中心与侧栏动画（`src/Battles.tsx`、`src/StageGallery.tsx`、`src/richBattle.css`、`src/stageGallery.css`、`src/CoopView.tsx`、`src/coop.css`、`src/BattleCards.tsx`、`src/battleCards.css`、`src/AppSettings.tsx`、`src/settings.css`、`src/motion.ts`、`src/navigation.css`、`src/main.tsx`）**：
  - `.ink-mode` 对局详情深度重构为《斯普拉遁 3》/ NSO 鱿鱼圈 3 深炭墨底结算单（斜切 `WIN!/LOSE!` 与 `KO!`、双队真实墨水色对撞比分条、拉丝金属金/银表彰徽章、荧光终端回放码、深色双队记分板荧光黄勾边本人行、SplatNet 3 名牌与圆槽配装）；打工详情重构为熊先生商会深海工业暗色风；`.simple` 保持清爽浅色，360×840 窄屏零溢出。
  - 重构「档案资料」与「软件设置」为 860px 线性 `SettingsGroup + SettingRow` 桌面级设置中心，新增全局动态效果三态偏好（`开启` / `关闭` / `跟随设备`，`matchreel-motion` / `data-motion`）。
  - 移除侧栏底部多余的软件设置按钮，将桌面侧栏改为 `flex + width` 260ms 缓动过渡（`floating` 固定覆盖不推动正文），`e2e/navigation.mjs` 已通过 `requestAnimationFrame` 逐帧采样实证折叠/展开及系统减弱动效下选「开启」均存在真实中间帧。
- **演示数据与 UI/UX 全面升级（`src/demoData.ts`、`src/core.ts`、`src/AppSettings.tsx`、`src/Battles.tsx`、`src/BattleCards.tsx`、`src/CoopView.tsx`、`src/Home.tsx`、`src/main.tsx`、`src/CommunityPanel.tsx`、`src/navigation.css`、`src/analysis.css`、`src/themes.css` 等）**：
  - 演示档案在保持 60 局既有统计口径零漂移前提下，补齐完整段位/战力/金银徽章/回放码/8 人配装与称号/差异化笔记、12 班覆盖三模式的完整 Salmon Run 打工记录、2 条回放码与 4 条片段书签及 2 个预置筛选视图；`upgradeVault` 支持对已含媒体或自定义笔记的旧缓存 `demo-splatoon3` 无损补齐 `coops` 与丰富字段，设置页支持一键重置。
  - 修复分析页 Tab 切换时的 22px 横向布局抖动与 `.ink-mode` 选中态 hover 撞色，并在 `e2e/analysis.mjs` 增加双主题 6 Tab 零位移（≤ 0.5px）与高对比度断言。
  - 软件设置页（`src/AppSettings.tsx`）现在由「资料与设置 → 软件设置」进入。游戏专属同步、补录断点、素材和许可的位置见上方「设置分区」。
  - 修复侧栏底部按钮（统一 Lucide 矢量图标、移除 `only-child` 100% 宽度居中漂移、修复收起态裁切）并加入 220ms 宽度与文字淡入/微位移折叠展开动画（支持 `prefers-reduced-motion`），同步扩展 `e2e/navigation.mjs` 断言。

## 个人战绩同步（前期基线）

- 服务端按需读取根目录 `.env` 的 stat.ink 密钥，仅授权查询上传编号。同步界面支持核对本档案覆盖情况、自动翻页、切换公开列表和手填密钥。首次同步可以从文件或启动服务时的 `STAT_INK_USERNAME` 环境变量预填用户名。请勿提交私人配置、战绩或测试缓存。
- 导入分为选择来源与核对战绩两步。桌面和窄屏都保留档案名、筛选项与提交数量。混合预览默认显示非重复项，支持按仅归档原因筛选。多选 s3si.ts 时按文件报告错误。保存提示和批次历史都可直接查看本批写入的对局，按修订关联查找，包含合并和补充记录。
- 疑似同局默认跳过，确认合并前可并排比较两边的数值。预览和实际写入共用 `planWrites`，按文件顺序处理同局的多次补充。
- 「资料与设置 → 批次与修订」分别搜索导入批次和字段修订。撤销按对局预览移除、转为手录、回退修改或保持不变，筛选不改变整批撤销的范围。恢复单条修订前显示字段差异。取消或按 Esc 返回上一级会保留检索条件。
- 本机开发和演示服务在导入窗口提供 stat.ink 同步和 Sendou 只读查询。普通单文件构建保留离线限制。s3si.ts 的 VS 对战文件两种构建都能导入。操作见[使用说明](README.md#个人战绩导入与同步)，数据流向与验证限制见[采集和授权说明](docs/personal-sync.md)。
- 使用真实 stat.ink 密钥只读验证了上传编号、两页个人战绩的匹配和重复预检，未向用户档案写入战绩。Sendou 仍使用模拟响应，未直连 NSO。两种构建、83 项单元测试以及 `e2e/communitySync.mjs`、`e2e/import.mjs`、`e2e/batchReview.mjs`、`e2e/scale.mjs` 已通过。下方其他功能的历史验收记录保留。

## 演示媒体与事件识别

- 启动 `npm run demo` 后直接进入演示档案的媒体列表，旧 `#watch` 也指向该列表。取消单独的演示播放器、封面、观看入口和在线回退。普通构建不包含样片，演示构建仅复制指定长片、短片和可选抽帧副本。不要把原片放进重新构建时会清空的 `video-lab/web/`。
- src/localFilm.ts 在进入《斯普拉遁 3》演示档案媒体页时读取同源文件。prefs.demoFilms 记录初始化过的指纹，已有文件按指纹重连，移除后不自动恢复。普通本地导入照常手动解析。媒体文件、缓存和解析结果都不进 Git。
- src/ReplayPlayer.tsx 负责自定义控制栏、全屏、快捷键和图标跳转。src/reelTimeline.ts 在同一时间轴上排列扫描事件、书签和对局。密集图标纵向分行，超出显示高度时可以滚动。src/MediaLibrary.tsx 持有当前素材的解析结果，继续负责播放位置、校时和循环。
- 除独立的「AI 建议」外，所有智能解析必须为纯代码。规则、参考项目、已知限制和验收用例见[视频解析说明](docs/video-analysis.md)。[内置 AI](docs/builtin-ai.md)与[外部助手](docs/runtime-mcp.md)共用 Matchstamp 端口和建议保存逻辑，连接各自独立。对战事件和书签点击后跳转并播放，自动读取历史位置时保持暂停。
- 旧存储名和数据协议保留。开发服务、预览服务与单文件可能使用不同的浏览器存储，切换前先备份。

## 媒体页布局和回看

- 选片、搜索、筛选和导入收进素材栏，窄屏改横排。播放器经过事件时高亮，按 `[` / `]` 跳到相邻的不同事件时间。鼠标点图标后按空格可暂停。演示档案保留顶栏退出按钮，媒体页省去重复提示行。
- 在同一媒体页内按 File 实例复用已完成的扫描，换片、取消重跑后仍能回看旧结果。离开媒体页清除结果。演示片仍在当前档案内连接时，重新进入不再重复请求原片。
- 通过赛果横幅和计分条的联合判定处理结算彩纸误触发计时器的问题。Edge 实测原片和抽帧副本的 27 个对战事件逐项相同，结算均为 03:29.5。这次核对仅覆盖一场涂地演示，不代表其他界面的识别率。

## 侧栏和本地录像

- src/main.tsx 和 src/navigation.css 实现固定展开、固定折叠与浮动，偏好存于 matchreel-rail。窄屏横向导航独立滚动。e2e/navigation.mjs 检查图标坐标、浮层、窄屏和偏好存储不可用的情况。
- 演示长片优先使用 1080p60 WebM。对旧演示长片按指纹重连原记录，保留自定义名称、书签与对局，不重新添加已移除的记录。旧片与高清片时间轴相差约 0.1 秒，已有书签沿用原时间。可选抽帧副本只用于同源演示文件，详见[视频解析说明](docs/video-analysis.md)。
- src/VideoScan.tsx 在播放器顶端显示进度。独立解码器按序抽帧，切换素材时取消。src/CueIcon.tsx 提供像素图标。时间轴显示对战事件、趋势图、手动书签和已关联对局，普通转场不参与扫描。已移除悬浮详情、缩略图、候选区间和解析明细。自建游戏仍支持播放与手动校时。
- 开发用的原片、缓存、缩略图与解析输出放在 Git 忽略目录或仓库外。仓库内的 video-lab、video-cache、video-analysis 目录也已忽略。e2e/video.mjs 在系统临时目录生成短片并清理，仅测试脚本纳入版本控制。图源和赛事参考见 [ASSETS.md](ASSETS.md)。

## 0.3.1 界面精修

- 全局控件和搜索样式在 src/workspace.css。Ctrl + K 打开当前档案搜索。上下键选择、回车打开，已打开其他弹窗时不抢焦点。
- 逐局结果在窄屏上折行，预览时同步标出可见的场地和图表项。场地图底部展示最近最多 10 局。对局卡片增加比分、笔记和素材标识，详情区分队伍并突出本人。
- 自建游戏支持拖动封面取景和一键居中。取景位置仍保存为两个百分比，沿用现有备份格式。
- 外部素材链接在 [ASSETS.md](ASSETS.md) 与 [STAGES.md](STAGES.md) 维护。应用设置页折叠显示署名。

## 0.3 增量

- fa6c7da 支持自建游戏的本地封面。src/covers.ts 负责检查与压缩。Game.cover 保存 WebP 副本与取景位置，备份随游戏信息写入。恢复时同一游戏 ID 优先沿用本机外观。删除游戏后再恢复可取回备份中的封面。
- 06729f7 将 26 张场地图接入总览、逐局预览、对局卡片、单局详情与地图矩阵。src/stageArt.ts 用场地名称或键匹配，详见[场地清单](STAGES.md)。src/StageGallery.tsx 的规则筛选仅作用于地图区，点击场地按当前样本下钻。对局默认表格，视图选择按档案保存在当前浏览器。首次创建演示档案使用稳定 ID，避免刷新后丢失偏好。
- 临时 Edge 档案中用 0.2 添加演示标签、自建游戏和手记，关闭后同路径换成 0.3，核对 60 场演示记录、标签和自建游戏手记均保留。交付副本与生产构建一致，含 15 张官网插画与拼贴素材和 26 张场地配图。

## 0.2 增量

- 游戏入口在左上，档案入口独立。src/games.ts 维护游戏身份、名称、主题和返回档案。沿用 inkarchive.v1，旧档案无 game 字段时归入《斯普拉遁 3》，保留原档案、对局与素材 ID。备份恢复总是建新档案，同游戏 ID 沿用现有名称和主题，同名异 ID 分开显示。旧版不认识自建游戏字段，不建议在同一存储中交替运行两个版本。
- src/Generic.tsx 与 genericCore.ts 实现自建游戏的手录、过滤、统计、复盘、关联和 CSV。采用已知胜负作分母，按本地日历分组。自建游戏暂不含专属格式导入、赛制规则、批量修订与跨游戏合计。
- src/GamePicker.tsx、InkArt.tsx、Stickers.tsx、community.tsx 和 themes.css 负责游戏选择、署名与主题。全局控件沿用统一操作方式，游戏插画进入总览、详情、武器及复盘。外观偏好使用本地 ink-theme 键，独立于档案备份。
- 在临时 Edge 档案中使用旧 HTML 保存标签，同路径换成 0.2 再切换游戏，60 局及其标签仍在。e2e/games.mjs 另直接运行于最终 HTML。核验内嵌图像包含 15 个官网 PNG 和 174 个不同武器文件。测试未接触个人浏览器档案。

## 基础功能覆盖

当前是 P0a、P0b 的基础预览以及上述增量。使用 React、TypeScript、IndexedDB 和自定义播放器，媒体解码由浏览器完成，输出单文件 HTML。未制作 Windows 安装包，未接入 Tauri、Rust 或 SQLite。下列专属分析和导入以《斯普拉遁 3》为准。

| 范围 | 已落地的使用路径 | 限制与后续 |
|---|---|---|
| D01–D11 | 本地档案、JSON 和手录模板、预检、去重、关联候选、补录、批次撤销、修订、恢复、备份、导出、清除媒体引用、批量操作 | 预检整文件读取，上限 128 MB。冲突保留原值，跳过项需重新选文件。跨来源误合并依靠修订或撤销批次回退，无通用拆分编辑器。删除对局会同时移除关联与修订，先备份 |
| L01–L08 | 对局表与卡片、成员、笔记、标签、单局联动、搜索、场次、收藏、批量对照和导出 | 场次以时间间隔自动分组，通过给所选对局命名实现合并或拆分。列表点击列头可排序，详情上下局按时间范围切换。筛选视图保存查询，列和密度按档案保存 |
| A01–A13 | 总览、有效局口径、每分钟指标、规则、队列、地图、武器、终局与 A/B、指标明细、资料覆盖 | 逐局图和序列最多显示最近 30 局，摘要按完整筛选范围。快速范围为最近活跃日、今天、最近一组、20 或 50 局和全部日期。未做全量赛季目录、官方分数还原或无限自定义 BI。暂未对每一张图做完整无障碍专项审计 |
| M01–M07 | 本地视频、截图和回放码，转场候选与手工分段、单锚点校时、循环、标记、重连和清单导出 | 一段映射假定连续原速，暂停和跳剪后需用户分段。支持当前视角事件提示，未识别玩家身份、快慢放多点拟合与实体剪辑。自动跨次文件授权取决于浏览器，自动化走的是文件选择回退和重连。指纹为文件大小及头、中、尾采样，不是完整文件校验 |
| Q01–Q06 | 离线构建、导入中断提示、安全恢复、跨窗口冲突阻断、图表明细、键盘操作、分页和万局测试 | 采用整库快照持久化，尚未用十万局、低磁盘空间或长时间连续视频做压力测试。浏览器端没有单独加密或账号认证。部分键盘与窄屏场景仍需真实用户验证 |

上述分组描述覆盖范围，不能等同于 45 项逐条独立验收通过。P1、P2、P3 留在后续规划。优先收集真实导入格式和使用反馈，再判断后续先补生涯、配装、分数还是录屏分局。

## 复核记录

- TypeScript 严格模式和 Vite 生产构建通过。含外部快照的 62 项测试通过。无外部快照时默认跳过两项，其他测试使用合成数据。
- Edge / Chromium 的 12 组浏览器流程通过，包含侧栏交互。film 验证普通构建没有网络片源，localFilm 验证本地演示、高清原片、进度条、无悬浮详情、窄屏布局、点击播放及档案隔离。video 验证取消、重跑、忽略普通转场、保持播放位置和重载隔离。covers 验证封面编辑、移除和备份恢复。stages 验证地图筛选、下钻和对局视图切换。games 验证新建、切换、改名与删除、手录、搜索和截图隔离、窄屏布局、游戏主题和刷新记忆。archive 验证保存视图、翻页、批量撤销后保留新标签、搜索、损坏备份拒收、多窗口冲突阻断与下载，另直接对交付副本复测。import 验证预检时刷新、取消、重导、修订、备份恢复和撤销。analysis 验证趋势、分母、矩阵、专题、对比和下钻。media 使用 30 秒合成 MP4 验证自定义控件、全屏、关联两局、书签、校时、循环、重连、失效文件、截图与回放码。scale 验证 10,000 局合成数据的导入、重导、分页、筛选、刷新与图表。
- 历史公开样本 100 条，全部双队有效 77，标准队列 36。蛮颓开放 32 → 区域 16 → KO 14 → KO 败局 8。重导 100 条均被去重。若需要复测，可将环境变量 INK_STAT_INK_FIXTURE 指向 SHA-256 前缀为 b8aa45d40de4 的同一历史 JSON 文件并运行 npm test，或传给 node e2e/import.mjs 作为首个参数。历史快照未随包分发，在线个人页可能变化。
- 在 Intel Core Ultra X7 358H 与 Edge 159 的一次单机测试中，10,000 条合成手录从选择到预检 323 ms、确认至本机保存 217 ms、刷新再打开 320 ms、翻至第二页 80 ms。含自动化等待，仅反映本机这批数据。
- 验收材料包括公开战绩快照、合成模板、合成媒体与公开截图制成的测试片。尚未用完整赛事录像评估准确率。没有访问私人主机、游戏账户或外部模型，没有真实用户研究或自动识别准确率结论。

## 代码入口

应用装配与状态在 src/main.tsx，核心筛选在 src/core.ts，事务队列在 src/storage.ts。导入和修订规则在 src/importer.ts，备份校验在 src/validation.ts。指标由 src/metrics.ts 计算，首页和分析分别使用 Home.tsx、Analysis.tsx。对局与批量撤销在 Battles.tsx、bulk.ts。媒体工作台和校时运算在 MediaLibrary.tsx、mediaCore.ts。新增偏好、数据字段或持久化状态时同步修改备份校验和回归用例。

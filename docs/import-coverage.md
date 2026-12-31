# 外部战绩覆盖与复验

2026-12-28 核对。无需截图或录像就能建立对战与打工档案，前提是来源保存过相应的逐局结算。导入后可搜索、看详情和统计、备份恢复、撤销批次。Matchstamp 不直接登录 Nintendo，也不会自动提交战绩或替用户运行采集器。

## 选择来源

| 来源 | 对战 | 打工 | 适用范围 |
| --- | --- | --- | --- |
| stat.ink 公开列表、单局与个人 JSON | 可入库 | 可入库 | 公开历史可分页补录。密钥仅用来核对近期上传编号，无法读取未上传的记录 |
| s3si.ts | `VS` | `COOP` | 逐局文件或同类数组。保留可用的外层进度信息。不接收 SUMMARY、SIDEORDER 或登录配置 |
| s3s 原始响应 | `data.vsHistoryDetail` | `data.coopHistoryDetail` | 只解析含详情的文件，列表摘要缺少结算 |
| nxapi 导出 | `result` 中的对战详情 | `result` 中的打工详情 | 按详情结构识别。来源标签仅说明识别到的封装形式 |
| Splashcat 公开对战 | 可入库 | 未接入 | [按用户名分页](community-apis.md#splashcat)，支持站内原生结算及跨来源核对 |
| Splashcat 单场文件 | 有条件 | 未接入 | `data_type=splatnet3`、有 `battle_id` 且 `raw_data` 保留可解析的对战原文 |
| Sendou | 只查询 | 未接入 | 选手、当前比赛、SendouQ 和赛事单场。站内对阵单独展示，不按昵称或开局时间猜测个人对局 |
| Splatoon3.ink | 只查询 | 只查询 | [比赛和打工日程](rotations.md)在本机版与 HTTPS 网页版匿名读取，浏览器缓存一小时。近期祭典、两区 X 排名节选和本月奖励保留在本机版。排班只能说明当时可玩的内容 |
| SplatLab、录像分析、其他游戏 | 无通用战绩接口 | 无通用战绩接口 | 本次范围为《斯普拉遁 3》。其他游戏继续使用原有手录和媒体功能 |

在「导入」选择文件。支持 UTF-8 JSON、JSONL、NDJSON、Gzip（含多段追加）。所选文件的原始大小与解压后总量各限 128 MiB。stat.ink 请单独选一份导出，SplatNet 同类详情可多选。对战与打工分批导入，建议每个账号单独建档。逐行解析遇到坏行会列出错误，确认前核对数量。

## 字段、读取与统计边界

| 层次 | 对战 | 打工 |
| --- | --- | --- |
| 身份 | 来源、账号、原始编号、可用上传编号和跨源关联 | 同左，兼容不同上传工具的打工编号 |
| 结算 | 时间、场地、队列、规则、胜负、比分、涂地、击倒助攻、死亡、特殊武器、奖牌 | 规则、场地、排班、版本、危险度、评价及变化、分数、倍率、奖励、获得点数、金卵和鲑鱼卵 |
| 参与者 | 队伍与第三队、阵营、成员排名、信号、武器、头饰衣服鞋子与技能、名牌和徽章 | 成员、名牌、工作服、武器、特殊武器、交付、救援、被救及巨大鲑鱼击倒 |
| 规则细节 | 段位、升段信息、可用战力、祭典贡献、回放码等依赖原始字段，部分还依赖采集器保存的进度 | 波次、潮位、事件、配额、出现与交付、波次危险度、特殊武器使用次数、巨大鲑鱼、头目结果和鳞片 |
| 查看和查找 | 单局详情与成员卡，Ctrl + K 可按回放码、本人称号及装备等查找 | 对局 → 打工查看总览、筛选和明细，Ctrl + K 可按工作服、武器、事件、头目或笔记等查找 |
| 统计 | 三队、掉线、缺员、胜负或成员状态未知等保留归档原因，排除在常规双队统计之外 | 常规及大型跑按三波，团队打工竞赛按五波。加时波单看头目结果，结果未知的班次不计入通关率分母 |

字段表列出各来源的并集。缺失的回放码、铭牌、玩家资料和战力无法保证补齐。结算无法还原逐秒击倒、走位、镜头、剪辑点、录像文件、准确的头目剩余血量或个人复盘意图。媒体、标记、笔记和未提供的血量仍由用户另行维护。未采集且上游已不再提供的历史无法补回。

## 游戏术语

stat.ink、Splashcat 和 SplatNet 3 导出文件共用[离线词表](../plugins/splatoon3/model/splatTerms.ts)。已知英文名和来源键转换为中文，未收录的名称按原文显示，缺失的装备不会推断。对战覆盖场地、各队武器与配装、奖牌，打工还覆盖评价、配发武器、工作服、潮位、特殊状况、巨大鲑鱼、头目和失败原因。

- s3si.ts、s3s、nxapi 和包含对战原文的 Splashcat 文件都按 SplatNet 3 详情解析。对战的原场地名和本人武器名保留为搜索别名，避免把显示名误作来源键。
- 旧记录无需重导。打开档案或恢复备份时一并处理撤销快照、已保存的场地和武器筛选、录像中的头目血量，下次正常保存时写入档案。英文名牌称号的前后两部分均能匹配时才翻译。保留玩家名、未识别的称号、手记、标为手改的对战字段和真实来源键。手录记录和自建游戏不参与转换。
- Sendou 武器池、Splatoon3.ink 日程、奖励与排名中的游戏术语也使用中文。公开查询不写入个人战绩。

## 导入前核对玩家

首次向默认的「我的档案」导入时，可以勾选用最近一条可识别的本人名牌改名。有编号时保留 `#编号`，缺少名牌时可用 stat.ink 或 Splashcat 账号 ID。默认不勾选，取消或未写入时不改名。撤销批次只撤销记录，档案名称可在档案资料中修改。

文件导入与社区同步共用核对流程。对战、打工和已合并的来源关联都参与同一平台的账号比对。同账号更改昵称不会触发警告。首次使用另一来源时，只比较明确标为本人的完整名牌，不拿队友或昵称单独判断。名牌不同时提醒核对，不能据此确定是不同的人。

如果弹窗提示不一致，可以取消并切换档案，也可以点「继续核对」，检查预览后选「强行导入」。确认只对当前档案和这次预览有效。写入后合并统计，后续导入会识别档案中已有的账号。重复记录、冲突记录和来源校验仍按原规则处理。一个文件或同一批文件混有同一平台的多个账号时，先按账号拆分。

## 打工结算

打工详情按「当前值/5」显示个人头目槽，保留来源的零值，缺少记录时隐藏。[Inkipedia《King Salmonid》中的 Salmometer](https://splatoonwiki.org/wiki/King_Salmonid#Salmometer) 说明每名玩家的头目槽最多为 5 格，因此分母采用个人上限。

打工分数、评价倍率、通关奖励和获得点数齐全时显示算式，点数沿用来源的结算值。巨大鲑鱼一栏按「全队击倒(本人击倒)/出现总数」显示，来源缺少本人击倒数时省略括号。

## 打工武器轮换

列表与筛选保留大型跑、团队打工竞赛和私人打工的原规则。公开的平时打工优先看四个配发栏。绿色问号按一栏、四栏显示「随机 ×1」「随机 ×4」，金色问号显示「熊先生印章武器」。这些是按游戏用语和数量组合的筛选标签。没有查到三种轮换各自独立的官方模式名。

- [Splatoon3.ink 简体中文词表](https://splatoon3.ink/data/locale/zh-CN.json)与 [Leanny/splat3 游戏语言文件](https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189/data/language)分别用于核对「随机」和「熊先生印章」的写法。不同问号可能同名，读取配发图标标识时一并区分。
- [stat.ink 排班输出格式](https://github.com/fetus-hina/stat.ink/blob/master/components/formatters/api/v3/SalmonScheduleApiFormatter.php)只给起止时间。为使旧记录和离线版也能识别，[公开打工排班历史](https://mono-prod.com/salmon-run/history)中截至 2026 年 12 月 29 日的 94 个常规随机班次按 UTC 起止时间、场地和配发类型收录在[排班表](../plugins/splatoon3/data/coopRotations.json)。用开局时间匹配时包含起点、不含终点。更新表时跳过大型跑，按开始时间升序排列。
- 缺少配发栏和对应排班时，至少需要两波完整的四人武器才能推断。全队连续使用熊先生印章武器、三把固定且第四把变化、至少六把不同武器且固定的不足三把，分别作为三种轮换的线索。推断可能有误，证据不足时仍显示平时的打工。分类只影响展示与筛选，不改写原规则或各波武器。

## stat.ink 云端字段

- 对战保留活动名与编号、祭典倍率赛、海螺争夺战、各队总涂地、前后段位分与金钱、武器键。分析页按当前范围统计有胜负的有效双队活动和祭典特殊赛，排除私人比赛。特殊赛标签可重叠。
- 打工按公开与私人分开统计，首页仅取非私人记录。无私人标志的旧记录暂归入公开范围，重新读取可补标志。保留评价前后值，仅在前后评价已知且相同时计算差值。跨级旧差值与原错误算式相符时，重读会清除。成员武器按波次保留空位，剧本码和排班预计头目可查，预计头目不计入实际出现或讨伐。获得点数只汇总有记录的场次，同时显示样本量。
- 两类保留可用的采集工具名及版本、上传时间、轮换编号、场地键、自动上传标志、公开备注和关联链接。链接仅保留 HTTP 或 HTTPS 的站点与路径，作为文本显示，不请求链接。私密备注、采集器变量不导入。公开备注独立于本地笔记，备份会包含公开备注。
- 打开「数据来源」查看上传信息。用 Ctrl + K 搜索服务端编号、上传编号、采集工具、公开备注、活动或剧本码等。旧局补全先预览，打工补全和批次撤销页显示涉及的字段。

## Splashcat 对战同步

在网页版或本机版的「导入 → Splashcat 同步」输入公开用户名。首次建议用「最近 10 场」核对上传者和本人武器。站点按大小写匹配，输入昵称可能找不到用户。同一档案只接受一个 Splashcat 账号，包括已经合并到其他来源的记录。

- 增量从最新一端开始，遇到整页已知的站内记录即停止，已读范围也会检查缺项。跨站待确认局不算已入库。查旧局请选历史补录。
- 每页最多 10 场，每批最多 10 页。历史补录在确认写入后保存本机断点，全重复时也可单独保存进度。保存只表示已核对到该位置，包含跳过的候选。中途请求失败可先核对已读页。取消或直接关闭不会推进。游标失效、撤销或需要重查跳过项时从最新开始。
- 对战保留可用的比分、胜负、击倒和助攻、涂地、武器与副武器、特殊武器、装备、名牌、队伍信息、段位快照、战力、祭典倍率及上传信息。站点的活动详情字段在普通对战上可能导致整页失败，因此只读活动队列与可用战力。若错误仅来自装备或名牌，则重读该页基础信息并在预览中提示。未提供的回放码、奖牌和活动名称不会推测。
- 同站按上传者 ID 与站内记录 ID 匹配。跨站优先核对换算后的上传编号，缺少强匹配时按规则、场地、武器、时间与局时提示相近对局。合并保留已有值和本地笔记，记录来源关联。多条档案记录同时匹配时不提供合并选项。合并后可在「批次与修订」撤销。

## 旧档案如何补全

1. 先在「资料与设置」备份当前档案。原档案和备份格式继续可读，打开应用不会批量改写历史。
2. 有旧版 SplatNet 打工档案时，优先重导原始 COOP 详情补上兼容编号。仅保留早期编号的记录可能无法直接与另一个来源匹配。
3. 进入「导入 → stat.ink 同步」，分别选择对战、打工。单局用分享链接或用户名及服务端 `id` 补录。批量先「核对公开历史」，也可用「完整历史补录」从第一页开始，每批可选 5 或 10 页。手动增量会检查实际读到的旧记录，受早停和近期编号范围限制。
4. 核对新增、补全、冲突、重复与仅归档数量。对战疑似同局需要确认。打工优先匹配来源、账号和记录编号，跨源依赖上传编号。关键数值冲突会跳过，不能确定成员身份时不强行拼接。保存后到「批次与修订」核对。
5. 补录按档案及模式保存本机进度。中途失败可先保存已读部分，续传回叠一页。全重复批次可点「保存本批核对进度」。断点表示已核对的页码，不能证明每条都已入库。撤销后如需再次补录，手动选择相应页码。
6. 撤销打工补全时仅回退仍与批次写入值一致的字段。成员和波次数组按整项比较，后续修改过的数组会保留。新增班次有笔记、收藏、标签、录像或后续补全时保留记录。

「核对公开历史」从第 1 页开始，最多 100 页。分页失败、达到上限但未到末页或有解析错误时，仅核对已读可用记录。完整且非空时，按服务端编号及跨源关联提示未出现在公开列表中的本地记录数量。分页可能漂移，缺席不能证明已删除。核对不会删除本地记录或更新补录断点。数据超过上限时用「完整历史补录」继续。

前台自动检查仅在本机服务、个人档案和本机密钥可用时运行。串行读取对战、打工近期编号，各自计算缺口。检查不会写入档案。离线版仍可读取文件，禁止网络连接。

## 验收与复现

公开样本取自 stat.ink 的 [对战列表](https://stat.ink/@encrust/spl3/index.json?page=1) 和 [打工列表](https://stat.ink/@encrust/salmon3.json?page=1)，用于验证真实字段和分页。2026-12-28 复验时两类都到达末页。以下数量仅代表该账号当时公开可读的记录。

| 检查项 | 实测 |
| --- | --- |
| 对战 | 188 场入库，其中 169 场通过统计资格检查（其中 133 场符合默认队列范围），另 19 场仅归档。1500 个成员位置中，原文提供头饰主技能的 1490 个均解析到头饰 |
| 打工 | 424 班入库，424 笔获得点数，948 个有特殊武器使用记录的波次。1696 个成员位置保留 1696 份工作服和 1690 份特殊武器信息 |
| 活动与祭典 | 原文中 9 场活动、2 场倍率赛均保留标记，计数包含归档记录 |
| 头目 | 23 次成功击倒，23 个对应的加时波均显示成功。321 场仅有预计头目，未写入实际头目 |
| 评价与武器 | 1 场跨级未计算差值，22 个空武器位均保留。样本无私人班次，私人隔离使用模拟数据验证 |
| 模拟旧档案 | 移除头饰等字段后重读，188 场可补全。移除打工点数和波次特殊武器后，424 班可补全。备份恢复后再次解析均判为重复，撤销可回退新增点数 |
| 其他来源 | Splatoon3.ink 五类请求做公开读取检查。Splashcat 通过本机服务匿名读取 10 场，80 个成员位置均保留三件装备，1 场因掉线归档。备份恢复后增量重读 10 场均判为重复，撤销后临时档案为空。跨站合并使用同一局的构造样本验证。采集器封装、Splashcat 文件、Sendou 和密钥交互使用结构样本或模拟响应，未以个人凭据实测端到端采集 |

运行 `npm test`、`npm run build`、`npm run build:demo`。演示服务启动后运行 `node e2e/nextStageSync.mjs`、`node e2e/communitySync.mjs` 和 `node e2e/splashcat.mjs` 验证导入界面、同步、搜索与撤销。

可选联网复验命令为 `node --import tsx scripts/verify-import.ts encrust`。可替换为其他公开用户名。脚本每类从第一页读取最多十页，间隔至少两秒，输出汇总与是否到达末页。只在内存中构造临时档案，不使用个人密钥，不写入浏览器或保存原文。公开列表随时间变化，跨页漂移或字段差异可能使结果与上表不同。

## 参考

- [stat.ink 名称序列化](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/components/formatters/api/v3/NameApiFormatter.php)与[奖牌序列化](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/components/formatters/api/v3/MedalApiFormatter.php)说明默认只返回英日名称，奖牌直接返回字符串。为使离线导入和旧档案同样可用，使用本地查表，无需逐局请求翻译。
- [stat.ink 对战武器](https://stat.ink/api/v3/weapon)、[打工武器](https://stat.ink/api/v3/salmon/weapon)、[场地](https://stat.ink/api/v3/stage)和[装备能力](https://stat.ink/api/v3/ability)用于校对来源键与英文名。[简中词典](https://github.com/fetus-hina/stat.ink/tree/47b338400220173cb2a04203489e44291cbe63a9/messages/zh-CN)用于核对打工特殊状况、头目、评价和失败原因。
- [Splatoon 3 英文文本](https://github.com/Leanny/splat3/blob/b669d55e0eef1f1a7f18cb7468c636ed7746c189/data/language/USen.json)和[简中文本](https://github.com/Leanny/splat3/blob/b669d55e0eef1f1a7f18cb7468c636ed7746c189/data/language/CNzh.json)按相同条目编号配对。使用 `CommonMsg/Gear/GearName_*` 和 `CommonMsg/VS/VSAwardName` 生成[装备名](../plugins/splatoon3/data/gearNames.json)与[奖牌名](../plugins/splatoon3/data/medalNames.json)，用 `GearBrandName`、`CoopSkinName`、`CoopEnemy` 和 `VSRuleName` 校对品牌、工作服、鲑鱼和规则名。
- [stat.ink GetSingleBattleAction](https://github.com/fetus-hina/stat.ink/blob/master/actions/api/v3/GetSingleBattleAction.php) 用于核对单局对战的读取方式和服务端编号，采用匿名读取以免转发密钥。
- [stat.ink GetSingleSalmonAction](https://github.com/fetus-hina/stat.ink/blob/master/actions/api/v3/salmon/GetSingleSalmonAction.php) 用于核对打工单局路径和身份校验，打工与对战分别解析。

- [stat.ink BattlePlayerApiFormatter](https://github.com/fetus-hina/stat.ink/blob/master/components/formatters/api/v3/BattlePlayerApiFormatter.php) 用于核对头饰键、队内排名和信号字段。
- [stat.ink BattleApiFormatter](https://github.com/fetus-hina/stat.ink/blob/master/components/formatters/api/v3/BattleApiFormatter.php) 用于核对第三队、段位和战力字段，区分计分方式。
- [stat.ink SalmonApiFormatter](https://github.com/fetus-hina/stat.ink/blob/master/components/formatters/api/v3/SalmonApiFormatter.php) 用于核对班次、评价、点数和头目结果，因此分开判断常规波与加时波。
- [stat.ink SalmonPlayerApiFormatter](https://github.com/fetus-hina/stat.ink/blob/master/components/formatters/api/v3/SalmonPlayerApiFormatter.php) 用于核对成员工作服、武器及身份字段。
- [stat.ink SalmonWaveApiFormatter](https://github.com/fetus-hina/stat.ink/blob/master/components/formatters/api/v3/SalmonWaveApiFormatter.php) 用于核对每波配额、危险度和特殊武器数据。
- [stat.ink SalmonSpecialUseApiFormatter](https://github.com/fetus-hina/stat.ink/blob/master/components/formatters/api/v3/SalmonSpecialUseApiFormatter.php) 用于核对使用次数，保留同一种特殊武器的多次使用。
- [s3si.ts stat.ink exporter](https://github.com/spacemeowx2/s3si.ts/blob/main/src/exporters/stat.ink.ts) 用于核对两种记录的转换和上传编号差异。
- [s3si.ts types](https://github.com/spacemeowx2/s3si.ts/blob/main/src/types.ts) 用于确认外层进度、私人打工标志与逐局详情的字段位置。
- [s3si.ts utils](https://github.com/spacemeowx2/s3si.ts/blob/main/src/utils.ts) 用于核对上传编号生成规则，保留旧编号以兼容已有档案。
- [s3s 采集与导出脚本](https://github.com/frozenpandaman/s3s/blob/master/s3s.py) 用于识别原始对战、打工详情的响应封装。
- [nxapi dump-results](https://github.com/samuelthomas2774/nxapi/blob/main/src/cli/splatnet3/dump-results.ts) 用于确认导出文件中的 result 结构。
- [stat.ink salmonExportJson3 Updater](https://github.com/fetus-hina/stat.ink/blob/master/components/helpers/salmonExportJson3/Updater.php) 表明导出支持追加写入，因此解压必须读取多个 Gzip 段。
- [Splatoon3.ink Data Access](https://github.com/misenhower/splatoon3.ink/wiki/Data-Access) 用于核对公开资源路径、署名和访问频率要求设置匿名白名单及缓存。
- [Splashcat battles views](https://github.com/splashcat-ink/splashcat/blob/main/battles/views.py) 用于核对近期列表与详情所用的两种编号，避免误关联。
- [Sendou API Endpoints](https://docs.sendou.ink/api/endpoints/) 用于核对选手与比赛读取范围，查询结果与个人档案分开。
- [Splashcat battles models](https://github.com/splashcat-ink/splashcat/blob/main/battles/models.py) 用于确认数据类型和原文存储边界，缺少可解析原文时拒收。

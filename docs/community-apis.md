# 斯普拉遁 3 社区 API 与数据来源

初次核对于 2026-12-22，云端候选复核于 2026-12-28。Matchstamp 已支持[手动同步 stat.ink 和 Splashcat、查询 Sendou 和导入本地战绩](../README.md#个人战绩导入与同步)。站点数据与 Nintendo Switch Online 的关系见[个人战绩来源](personal-sync.md)。stat.ink 的个人上传编号查询已用本机密钥只读实测，Sendou 鉴权使用模拟响应验证。下表也列出尚未接入的接口。

| 想解决的问题 | 优先查看 | 访问条件与限制 |
| --- | --- | --- |
| 导入个人战绩，核对击杀、助攻和双方阵容 | [stat.ink 个人 JSON](#statink) | 可用用户名同步或导入文件。汇总数字不含击杀时刻 |
| 评估其他个人历史来源 | [P4 云端来源筛查](#p4-云端来源筛查) | Splashcat 已接入匿名对战分页，不含打工 |
| 找到长录像中的某一局，研究事件和局势如何对应 | [SplatLab 单局详情](#splatlab) | 匿名页面可读，未找到对外 API 约定。仅作结构参考 |
| 对照赛事轮次、队伍、选图与直播 | [Sendou.ink 赛事 API](#sendouink) | 除 ID 换算外需要令牌，复盘用途需先与维护者确认 |
| 核对轮换、名称、祭典和 X 排行 | [Splatoon3.ink](#共同上游与数据流向) | 公开 JSON，遵守署名、缓存与免费提供服务的要求 |

## P4 云端来源筛查

2026-12-28 复核。**已接入 Splashcat 对战只读导入。打工继续以 stat.ink 为主。** 本节记录调查和实现边界，当前版本的实际能力见[导入覆盖](import-coverage.md)。选型先看是否保存个人逐局数据、能否按账号连续读取、是否有可验证的关联编号，再看维护、采集工具支持和额外字段。仅能手动搬运文件的工具保留作格式参考。

### Splashcat

[上传工具清单](https://splashcat.ink/uploaders-information/)列出 s3si.ts 和 DataZipcaster，说明有现成采集路径。[主分支提交](https://github.com/splashcat-ink/splashcat/commit/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a)显示 2026-12-20 仍在维护。[线上 GraphQL 接口](https://splashcat.ink/graphql)匿名查询当时返回全站对战总数 30,067。能确认存在真实上传和持续维护，无法由此推断活跃用户数、社区占有率或与 stat.ink 的重合率。接入价值在于取回只上传到该站的对战，以及给重复局补字段。未找到打工个人历史接口。

**公开读取实测**

- 按[用户查询定义](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/users/schema.py)与[用户对战分页类型](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/users/types.py)，向 `/graphql` 发送只读 POST，使用 `userByUsername(username: …).battles`。在[公开样本账号](https://splashcat.ink/@Sploosh/)上，`totalCount` 返回 372。用 `first: 2` 和首批的 `endCursor` 作为下一批的 `after`，两批共 4 个不同站内记录。另取 `last: 10` 检查字段，未全量下载该账号。
- 这 10 局均为 `dataType=splashcat`，有 10 个不同的 `splatnetId`，均符合时间串加 UUID 的格式。每局能定位一名本人，场地都有中文名。80 个成员位置都有武器中文名和头、衣、鞋主技能。其中 1 人掉线，击倒、助攻、死亡和特殊武器次数为空。缺失应保留为空，沿用掉线归档规则。
- [单局 JSON 33254](https://splashcat.ink/battles/api/33254/json/) 返回 HTTP 200，时间、模式与胜负和 GraphQL 对应记录一致。用该局的用户名和 SplatNet 编号请求站内转换路径，返回指向该局的 302，未跟随跳转。样本只证明该路径可用，批量读取无需逐条跳转。

**当前实现**

1. 按[对战类型](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/battles/types.py)固定白名单查询，只取账号及对战 ID、时间、规则、场地、比分、队伍、本人标记、成员数据与装备等。使用游标分页、按 ID 去重，使用 `last: 10` 与上一页的 `startCursor` 向前翻页。把 GraphQL ID 视为不透明值。响应有 `errors` 时即使 HTTP 200 也要提示部分失败，不据此判定已核对完整历史。
2. [根查询定义](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/splashcat/schema.py)包含写操作及查询复杂度限制。本机服务使用专用只读模板，浏览器只提供用户名、游标和是否包含装备的选项，禁止转发任意查询、Cookie 或密钥。未查到对第三方批量读取的明确配额或兼容承诺。后续扩大读取范围前应按[站点条款入口](https://splashcat.ink/legal/)复核用途。当前仅由用户触发，限量串行、可取消，不做后台轮询。
3. [REST 路由](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/battles/urls.py)和[读取逻辑](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/battles/views.py)还提供另一条路径。带密钥的 `recent` 最多取 1000 个 SplatNet 编号，`exists` 可映射到站内数字编号，再读单局 JSON。此链路按源码核对，未使用私人密钥实测。GraphQL 可直接取多局，减少往返及凭据处理，优先用于历史同步。当前未接入 REST 单局或上传密钥。
4. 文件解析器仍要求 `splatnet3` 原文，云端使用独立映射。[原生格式定义](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/battles/formats/splashcat_battle.py)说明 `kills` 包含助攻，[SplatNet 转换器](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/battles/parsers/splatnet3.py)也直接读取合计击倒。只有两项都已知且合计不小于助攻时才计算纯击倒。以站点、上传者 ID 与站内记录 ID 定位原记录。格式通过校验的 `splatnetId` 复用已有上传编号换算，跨站仅列为待确认候选。通过本机代理用 `last` 和 `before` 分两次各读取 10 场，站内 ID 无重叠。真实双站同一局未核实，匹配、合并与撤销使用构造样本验证。
5. [Splashcat 资产类型](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/splatnet_assets/types.py)用于核对装备及多语言字段，显示名优先选简中，缺失时回退英文或日文。[对战模型](https://github.com/splashcat-ink/splashcat/blob/29dd4d67d2dff0fcb250b1581a7e34c00d15d07a/battles/models.py)用于区分挑战、开放、祭典和特殊赛枚举，队列子类型缺失时保留大类。
6. [s3si.ts Splashcat 导出器](https://github.com/spacemeowx2/s3si.ts/blob/main/src/exporters/splashcat.ts)保留原始记录的时间串与 UUID，[stat.ink 导出器](https://github.com/spacemeowx2/s3si.ts/blob/main/src/exporters/stat.ink.ts)调用[对局编号换算](https://github.com/spacemeowx2/s3si.ts/blob/main/src/utils.ts)生成上传编号。由于两端可以共享这一输入，允许在场地或武器译名不同时提示同局。上传编号无法证明玩家身份，合并需要用户确认。

### 其他来源

| 来源 | 处理建议 | 依据 |
| --- | --- | --- |
| Sendou.ink | 保留站内对阵查询，赛事复盘有需要时再扩展 | [公开端点](https://docs.sendou.ink/api/endpoints/)可按赛事取对阵、队伍、地图和结果，未见按个人取完整 NSO 历史的接口。[API 说明](https://docs.sendou.ink/api/)用于核对令牌与使用条件。 |
| Salmonia3+ / Salmon Stats | 打工候选，等待明确的第三方读取授权与当前接口 | [开发者说明](https://blog.tkgstrator.work/blog/2023/10/stats)记录了接收 SplatNet 3 原文与本人访问限制，[乱获社区 Wiki](https://overfishing.wiki/Salmonia)说明玩家端用途。[相关 Web 前端](https://github.com/tkgstrator/salmonia3-web)和[旧版 API 项目](https://github.com/yukidaruma/salmon-stats-api)已归档，不能由此断定现行服务已经关闭。未核实第三方可用的本人分页读取方式。 |
| SplatLab | 不做自动抓取 | [使用条款](https://splat-lab.net/en/terms)说明数据由公开视频分析得出，可能误识别，并限制造成过重负载的重复自动访问。 |
| splat.top | 排除 | [站方关闭公告](https://splat.top/)确认已停止服务。 |
| Splatoon 3 replay lookup | 不纳入历史同步 | [公开接口说明](https://github.com/samuelthomas2774/splatoon3-replay-lookup)限定预期用途，其他用途需先联系维护者。只按回放码查找也无法列出个人历史。 |
| Conch Bay、サーモンランNW 数据库 | 分别参考转换字段和排班信息 | [Conch Bay 导出说明](https://github.com/zhxie/conch-bay)以本地结果包转换和上传 stat.ink 为主。[打工数据库作者说明](https://note.com/yura_/n/ne2759ee564ab)显示排班来自 Splatoon3.ink，未提供新的个人逐局来源。 |

## SplatLab

在未登录的[搜索页](https://splat-lab.net/zh?view=search)和[单局示例](https://splat-lab.net/zh/matches/23408)中观察到以下同站 GET 请求，样本均返回 HTTP 200。记录的是页面当时收到的字段，未验证其他规则下的空值、分页、筛选参数或跨域访问。

| 网页请求 | 样本内容 |
| --- | --- |
| [`/api/matches`](https://splat-lab.net/api/matches) | `matches`、`options`。每局含 `id`、`video_id`、`video_url`、`start_s`、`duration_s`、场地、规则、胜负、双方武器和击杀死亡统计 |
| [`/api/matches/23408`](https://splat-lab.net/api/matches/23408) | 单局另有 `finish_s`、`events`、`states`、`route`、`slot_weapons`。装备按 `gears.head`、`clothes`、`shoes` 组织 |
| [`/api/matches/23408/related`](https://splat-lab.net/api/matches/23408/related) | `matches` 和 `strip`，条目有 `reasons`、武器、场地、胜负与录像区间，可参考相似对局的推荐理由 |
| [`/api/duos`](https://splat-lab.net/api/duos) | 顶层 `duos`。未确认配对含义与时间同步方式 |

**对播放器最有价值的是两组带时间的记录。**

- `events[]` 包含 `t_s`、`type`、`slot`、`method`、`method_type`、`situation`、`lamps`、`x`、`y`、`area`。可参考它把事件和当时的选手槽位、判定方法放在一起的做法。
- `states[]` 包含 `t_s`、`my_count`、`enemy_count`、`alive`、`special`、`carrier`、`rule_count_my`、`rule_count_enemy`。状态采样适合辅助核验事件，例如对照人数变化。每次采样都在时间轴上打点会淹没击杀等关键事件。

**如何换算时间**　[第 23408 局的 JSON](https://splat-lab.net/api/matches/23408) 中，`start_s` 为 8227，`duration_s` 为 297。297 条状态的 `t_s` 从 0 到 296，11 条击杀和 7 条死亡落在第 20 至 272 秒。由此判断该样本按局内秒数计时。第一条击杀在第 45 秒，对应原片候选位置 `8227 + 45 = 8272` 秒（2:17:52）。若本地文件恰从开局截起，则跳到 0:45。尚未逐帧校准原片。

同一局的 `finish_s` 为 8555.42，比 `start_s + duration_s` 晚 31.42 秒。两种结束时间应分开保留，差值用途待核实。`video_id` 是该站记录中的数值，保留 `video_url` 以核对原片。`kills` 与 `official_kills` 分列，字段名无法证明数据经过任天堂验证。不能从累计击杀数推断双杀、三杀或时间点。

**登录功能与上游**　[使用条款](https://splat-lab.net/zh/terms)和[隐私政策](https://splat-lab.net/zh/privacy)说明，站点用计算机视觉解析公开 YouTube 视频，通过官方播放器嵌入。Google 登录后可收藏、管理资料和提交待解析的视频 URL，由运营者决定是否处理。未找到面向第三方的提交接口或密钥申请说明。条款限制对服务器造成负担的反复自动访问，批量使用前应先联系站方。

## stat.ink

2026-12-28 更新。已接入对战与打工的公开单局、列表核对和补录。分别抽查一条公开记录，单局与列表的服务端编号及顶层字段集合相同，因此批量核对直接读取列表，避免逐条追加请求。两类详情均只用匿名 GET，路径和账号校验见[单局与历史核对](../plugins/splatoon3/import/statReview.ts)。

站点根地址为 [stat.ink](https://stat.ink/)。以下按[网页导出路由](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/config/web/urlRules/spl3.php)、[v3 路由](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/config/web/urlRules/api3.php)和[鉴权配置](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/controllers/ApiV3Controller.php)核对。另实测 [GET /api/v3/rule](https://stat.ink/api/v3/rule) 返回 HTTP 200，样本为 6 项，字段有 `key`、`aliases`、`name`、`short_name`。

| 用途 | 请求 | 访问与返回 |
| --- | --- | --- |
| 个人对战列表 | `GET /@{screen_name}/spl3/index.json?page=1` | 保留用户名之前的 `@`。[导出实现](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/actions/show/v3/UserAction.php)每页 100 局，按结束时间、内部编号倒序，排除已删除记录 |
| 单局详情 | `GET /api/v3/battle/{uuid}` | [可匿名读取](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/actions/api/v3/GetSingleBattleAction.php)，站方按本人身份区分字段。`?full=1` 控制翻译范围，不提升权限 |
| 名称与目录 | `GET /api/v3/` 后接 [weapon](https://stat.ink/api/v3/weapon)、[stage](https://stat.ink/api/v3/stage)、[rule](https://stat.ink/api/v3/rule)、[lobby](https://stat.ink/api/v3/lobby)、[rank](https://stat.ink/api/v3/rank)、[ability](https://stat.ink/api/v3/ability) 或 [version](https://stat.ink/api/v3/version) | 公开，按来源键核对多语言名称和别名 |
| 打工记录与武器 | `GET /@{screen_name}/salmon3.json`、`GET /api/v3/salmon/{uuid}`、[GET /api/v3/salmon/weapon](https://stat.ink/api/v3/salmon/weapon) | 列表和单局可选鉴权，武器公开。打工有独立结构，不能套用对战导入器 |
| 已上传记录核对 | `GET /api/v3/s3s/uuid-list`、`GET /api/v3/salmon/uuid-list` | 需本人 Bearer 密钥。[对战列表](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/actions/api/v3/s3s/UuidListAction.php)返回客户端 UUID，可按 `lobby` 过滤 |
| 上传、删除 | `POST` 或 `PUT` 到 `/api/v3/battle`、`/api/v3/salmon`，删除用 `DELETE` 并追加 `/{uuid}` | 需鉴权，会改动远端数据。参见[对战上传规范](https://github.com/fetus-hina/stat.ink/wiki/Spl3-API%3A-Battle-%EF%BC%8D-Post)。读取个人列表走上面的网页导出 |

**容易混淆的两个 ID**　按[对战序列化代码](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/components/formatters/api/v3/BattleApiFormatter.php)，JSON 的 `id` 是服务端对局 UUID，填入单局详情路径。JSON 的 `uuid` 对应 `client_uuid`，供上传端查重。[Matchstamp 导入器](../plugins/splatoon3/import/importer.ts)以来源账号和 `id` 区分记录，区分 `kill` 与 `kill_or_assist`。`start_at.time` 是对局的时间戳，不能直接当播放器秒数。`link_url` 也需要与本地文件另行匹配。

**站内接口与批量数据**　[站内控制器](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/controllers/ApiInternalController.php)另有 [`/api/internal/current-schedule3`](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/actions/api/internal/v3/CurrentSchedule3Action.php) 返回当前时段和队列，以及 `ogp-profile3` 和修改对战、打工链接的站内操作。轮换可直接查下文的公开上游。按首页提示串行、低频访问。做社区统计优先用[批量下载与字段说明](https://stat.ink/downloads)，分开处理对战和打工 CSV，避免把社区样本写进个人档案。

## Sendou.ink

[对外 API 说明](https://docs.sendou.ink/api/)和[端点及返回类型](https://docs.sendou.ink/api/endpoints/)列出 17 个 GET 和 6 个 POST。根地址为 [sendou.ink](https://sendou.ink/)。下表按文档整理，未用令牌实测。

| 读取场景 | GET 路径 | 可取信息 |
| --- | --- | --- |
| 匿名换算身份 | `/api/user/{identifier}/ids` | 唯一免令牌的对外端点。可传站内 ID、Discord ID 或自定义网址标识，返回 `id`、`discordId`、可空的 `customUrl` |
| 参赛者与日历 | `/api/user/{identifier}`、`/api/team/{teamId}`、`/api/org/{organizationId}`、`/api/calendar/{year}/{week}` | 成员、队伍、组织和周赛历 |
| 当前对战与 SendouQ | `/api/user/{userId}/active-match`、`/api/sendouq/active-match/{userId}`、`/api/sendouq/match/{matchId}` | 区分赛事与匹配队列，保存各自的比赛标识 |
| 赛事 | `/api/tournament/{tournamentId}`，或追加 `/teams`、`/players`、`/casted`、`/streams`、`/matches` | 赛事资料、队伍、参赛者、转播、直播与比赛列表 |
| 赛程与名次 | `/api/tournament/{tournamentId}/brackets/{bracketIndex}`，或追加 `/standings` | 按签表序号找轮次和排名 |
| 一场比赛 | `/api/tournament-match/{matchId}` | `teamOne`、`teamTwo`、`bracketName`、`roundName`、`mapList` 和 `url`。部分字段可空，选图可能含尚未打的局，不能直接算作个人战绩 |

**令牌和用途**　[令牌页](https://sendou.ink/api)面向 Supporter 或以上支持者，以及符合站方要求的组织管理员、组织者或直播人员。读取使用 `Authorization: Bearer <token>`。站方主要支持赛事直播画面，其他用途应事先与 Sendou 确认。应缓存响应，非实时请求避开欧美晚间高峰。令牌可能被限流或停用。

写令牌也有读取权限。6 个 POST 用于设定种子、起始签表、登记或更新队伍、增删成员及修改游戏内昵称，仍检查对应赛事的组织者权限。Matchstamp 复盘只需考虑读取。

**网站自用路由**　[站方路由表](https://docs.sendou.ink/reference/routes/)把 [`/vods`](https://sendou.ink/vods)、`/vods/:id`、[`/builds`](https://sendou.ink/builds)、`/builds/:slug/stats` 列为带数据加载逻辑的网页，`/weapon-usage` 为从 SendouQ 上报记录计算武器使用情况的资源路由。对外端点清单未列出通用录像库、配装库或逐秒击杀事件 API。直播地址也不能说明哪一秒开局。

## 共同上游与数据流向

- **Splatoon3.ink → stat.ink 和 Sendou.ink**。[stat.ink 更新命令](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/commands/Splatoon3InkController.php)读取轮换、祭典数据。[Sendou 架构说明](https://docs.sendou.ink/dev/architecture/)记载每小时更新轮换，手动更新 X 排名。两个站点引用相同轮换来源，核对时只能算一份证据。
- **游戏资料与直播 → Sendou.ink**。同一架构说明列出 [Leanny/splat3](https://github.com/Leanny/splat3) 游戏数据、Discord 认证、Twitch 与 YouTube 直播及录像，以及 Patreon 支持者状态。游戏资料手动更新，保留版本信息才能比较历史配装。
- **SplatNet 3 → 玩家使用的上传工具 → stat.ink**。例如 [s3s](https://github.com/frozenpandaman/s3s) 从玩家的 SplatNet 3 读取并上传战绩。这条链路涉及个人授权。stat.ink 的密钥只用于该站，Matchstamp 导入现成导出文件无需 Nintendo 登录。

### 可直接查询的 Splatoon3.ink 数据

[数据访问说明](https://github.com/misenhower/splatoon3.ink/wiki/Data-Access)列出免密钥 GET 数据和使用条件。公开产品应注明来源，使用这些数据的服务应免费提供。建议缓存至少一小时，并在客户端允许时设置能标识应用的 User-Agent。

| 内容 | 数据地址与使用建议 |
| --- | --- |
| 轮换与中文名称 | [schedules.json](https://splatoon3.ink/data/schedules.json)、[zh-CN.json](https://splatoon3.ink/data/locale/zh-CN.json)。按 `id` 或 `__splatoon3ink_id` 关联翻译，再按[场地对照](../STAGES.md)映射 stat.ink 键。当前轮换不能证明历史对局的场地 |
| 商店、打工和祭典 | [gear.json](https://splatoon3.ink/data/gear.json)、[coop.json](https://splatoon3.ink/data/coop.json)、[festivals.json](https://splatoon3.ink/data/festivals.json)。分别对应在售装备、当月打工奖励和分区祭典历史，不能据此认定玩家已拥有装备 |
| X 排名 | [Tentatek](https://splatoon3.ink/data/xrank/xrank.tentatek.json)、[Takoroka](https://splatoon3.ink/data/xrank/xrank.takoroka.json) 和[赛季数据目录](https://splatoon3.ink/data/xrank/)。按分区和赛季区分，避免混算 |

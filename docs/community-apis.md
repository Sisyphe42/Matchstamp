# 斯普拉遁 3 社区 API 与数据来源

核对日期为 2026-12-22。回场已支持[手动同步 stat.ink、查询 Sendou 和导入本地战绩](../README.md#个人战绩导入与同步)。站点数据与 Nintendo Switch Online 的关系见[个人战绩来源](personal-sync.md)。stat.ink 的个人上传编号查询已用本机密钥只读实测，Sendou 鉴权使用模拟响应验证。下表也列出尚未接入的接口。

| 想解决的问题 | 优先查看 | 访问条件与限制 |
| --- | --- | --- |
| 导入个人战绩，核对击杀、助攻和双方阵容 | [stat.ink 个人 JSON](#statink) | 可用用户名同步或导入文件。汇总数字不含击杀时刻 |
| 找到长录像中的某一局，研究事件和局势如何对应 | [SplatLab 单局详情](#splatlab) | 匿名页面可读，未找到对外 API 约定。仅作结构参考 |
| 对照赛事轮次、队伍、选图与直播 | [Sendou.ink 赛事 API](#sendouink) | 除 ID 换算外需要令牌，复盘用途需先与维护者确认 |
| 核对轮换、名称、祭典和 X 排行 | [Splatoon3.ink](#共同上游与数据流向) | 公开 JSON，遵守署名、缓存与免费提供服务的要求 |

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

2026-12-28 更新。已接入对战与打工的公开单局、列表核对和补录。分别抽查一条公开记录，单局与列表的服务端编号及顶层字段集合相同，因此批量核对直接读取列表，避免逐条追加请求。两类详情均只用匿名 GET，路径和账号校验见[单局与历史核对](../src/statReview.ts)。

站点根地址为 [stat.ink](https://stat.ink/)。以下按[网页导出路由](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/config/web/urlRules/spl3.php)、[v3 路由](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/config/web/urlRules/api3.php)和[鉴权配置](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/controllers/ApiV3Controller.php)核对。另实测 [GET /api/v3/rule](https://stat.ink/api/v3/rule) 返回 HTTP 200，样本为 6 项，字段有 `key`、`aliases`、`name`、`short_name`。

| 用途 | 请求 | 访问与返回 |
| --- | --- | --- |
| 个人对战列表 | `GET /@{screen_name}/spl3/index.json?page=1` | 保留用户名之前的 `@`。[导出实现](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/actions/show/v3/UserAction.php)每页 100 局，按结束时间、内部编号倒序，排除已删除记录 |
| 单局详情 | `GET /api/v3/battle/{uuid}` | [可匿名读取](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/actions/api/v3/GetSingleBattleAction.php)，站方按本人身份区分字段。`?full=1` 控制翻译范围，不提升权限 |
| 名称与目录 | `GET /api/v3/` 后接 [weapon](https://stat.ink/api/v3/weapon)、[stage](https://stat.ink/api/v3/stage)、[rule](https://stat.ink/api/v3/rule)、[lobby](https://stat.ink/api/v3/lobby)、[rank](https://stat.ink/api/v3/rank)、[ability](https://stat.ink/api/v3/ability) 或 [version](https://stat.ink/api/v3/version) | 公开，按来源键核对多语言名称和别名 |
| 打工记录与武器 | `GET /@{screen_name}/salmon3.json`、`GET /api/v3/salmon/{uuid}`、[GET /api/v3/salmon/weapon](https://stat.ink/api/v3/salmon/weapon) | 列表和单局可选鉴权，武器公开。打工有独立结构，不能套用对战导入器 |
| 已上传记录核对 | `GET /api/v3/s3s/uuid-list`、`GET /api/v3/salmon/uuid-list` | 需本人 Bearer 密钥。[对战列表](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/actions/api/v3/s3s/UuidListAction.php)返回客户端 UUID，可按 `lobby` 过滤 |
| 上传、删除 | `POST` 或 `PUT` 到 `/api/v3/battle`、`/api/v3/salmon`，删除用 `DELETE` 并追加 `/{uuid}` | 需鉴权，会改动远端数据。参见[对战上传规范](https://github.com/fetus-hina/stat.ink/wiki/Spl3-API%3A-Battle-%EF%BC%8D-Post)。读取个人列表走上面的网页导出 |

**容易混淆的两个 ID**　按[对战序列化代码](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/components/formatters/api/v3/BattleApiFormatter.php)，JSON 的 `id` 是服务端对局 UUID，填入单局详情路径。JSON 的 `uuid` 对应 `client_uuid`，供上传端查重。[回场导入器](../src/importer.ts)以来源账号和 `id` 区分记录，区分 `kill` 与 `kill_or_assist`。`start_at.time` 是对局的时间戳，不能直接当播放器秒数。`link_url` 也需要与本地文件另行匹配。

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

写令牌也有读取权限。6 个 POST 用于设定种子、起始签表、登记或更新队伍、增删成员及修改游戏内昵称，仍检查对应赛事的组织者权限。回场复盘只需考虑读取。

**网站自用路由**　[站方路由表](https://docs.sendou.ink/reference/routes/)把 [`/vods`](https://sendou.ink/vods)、`/vods/:id`、[`/builds`](https://sendou.ink/builds)、`/builds/:slug/stats` 列为带数据加载逻辑的网页，`/weapon-usage` 为从 SendouQ 上报记录计算武器使用情况的资源路由。对外端点清单未列出通用录像库、配装库或逐秒击杀事件 API。直播地址也不能说明哪一秒开局。

## 共同上游与数据流向

- **Splatoon3.ink → stat.ink 和 Sendou.ink**。[stat.ink 更新命令](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/commands/Splatoon3InkController.php)读取轮换、祭典数据。[Sendou 架构说明](https://docs.sendou.ink/dev/architecture/)记载每小时更新轮换，手动更新 X 排名。两个站点引用相同轮换来源，核对时只能算一份证据。
- **游戏资料与直播 → Sendou.ink**。同一架构说明列出 [Leanny/splat3](https://github.com/Leanny/splat3) 游戏数据、Discord 认证、Twitch 与 YouTube 直播及录像，以及 Patreon 支持者状态。游戏资料手动更新，保留版本信息才能比较历史配装。
- **SplatNet 3 → 玩家使用的上传工具 → stat.ink**。例如 [s3s](https://github.com/frozenpandaman/s3s) 从玩家的 SplatNet 3 读取并上传战绩。这条链路涉及个人授权。stat.ink 的密钥只用于该站，回场导入现成导出文件无需 Nintendo 登录。

### 可直接查询的 Splatoon3.ink 数据

[数据访问说明](https://github.com/misenhower/splatoon3.ink/wiki/Data-Access)列出免密钥 GET 数据和使用条件。公开产品应注明来源，使用这些数据的服务应免费提供。建议缓存至少一小时，并在客户端允许时设置能标识应用的 User-Agent。

| 内容 | 数据地址与使用建议 |
| --- | --- |
| 轮换与中文名称 | [schedules.json](https://splatoon3.ink/data/schedules.json)、[zh-CN.json](https://splatoon3.ink/data/locale/zh-CN.json)。按 `id` 或 `__splatoon3ink_id` 关联翻译，再按[场地对照](../STAGES.md)映射 stat.ink 键。当前轮换不能证明历史对局的场地 |
| 商店、打工和祭典 | [gear.json](https://splatoon3.ink/data/gear.json)、[coop.json](https://splatoon3.ink/data/coop.json)、[festivals.json](https://splatoon3.ink/data/festivals.json)。分别对应在售装备、当月打工奖励和分区祭典历史，不能据此认定玩家已拥有装备 |
| X 排名 | [Tentatek](https://splatoon3.ink/data/xrank/xrank.tentatek.json)、[Takoroka](https://splatoon3.ink/data/xrank/xrank.takoroka.json) 和[赛季数据目录](https://splatoon3.ink/data/xrank/)。按分区和赛季区分，避免混算 |

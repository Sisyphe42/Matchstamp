# 个人对战数据如何进入社区站点

社区采集链路核对于 2026-12-22。2026-12-28 更新了[外部导入覆盖与复验](import-coverage.md)。[Matchstamp 的同步入口](../README.md#个人战绩导入与同步)读取已在社区站点保存的数据。 站点个人令牌只在签发它的站点生效。即使能用令牌读取一份战绩，也要先有人或工具把这场比赛记录到该站。

| 数据来源 | 对战是怎么记录的 | Matchstamp 能从中取得什么 |
| --- | --- | --- |
| [任天堂 SplatNet 3](https://www.nintendo.com/us/mobile-apps/nintendo-switch-app/) | Nintendo Switch App 中的游戏专属服务，查看个人对战记录需要 Nintendo Switch Online 会员 | 未查到面向第三方应用的公开个人战绩授权接口。官方手机端可看战绩，不代表社区网站能代用户读取 |
| [stat.ink](https://stat.ink/faq?_lang_=en-GB) | 玩家运行采集器，采集器转换并上传，站点存储和统计 | 已上传的个人列表、单局详情、阵容与结算。新局到站的时间取决于采集器 |
| [Sendou.ink](https://docs.sendou.ink/features/sendouq-match/) | 站内对阵、报分和武器上报，也能从实时游戏画面读取部分比赛 | 已记录的赛事、SendouQ 比赛与队伍，范围小于玩家在主机上玩过的全部对局 |
| [SplatLab](https://splat-lab.net/zh/terms) | 从公开视频识别场次和局内事件 | 录像里的选手视角、事件和局势，不能凭此归入当前用户的个人战绩 |

## stat.ink 如何补齐新局

1. **采集**　[stat.ink 入门说明](https://stat.ink/start?_lang_=en-US)列出的 s3s 和 s3si.ts 运行在玩家的电脑或服务器上，使用 SplatNet 3 的私有接口读取该账号仍可见的战绩。这里涉及任天堂侧的登录。stat.ink 自身不代玩家登录 Nintendo 账号。
2. **比对**　[s3s 补传逻辑](https://github.com/frozenpandaman/s3s/blob/732c91e5ac9b82a413f96bc75831996f8cf4f9ea/s3s.py#L1435-L1504)和 [s3si.ts 导出器](https://github.com/spacemeowx2/s3si.ts/blob/6ee07a91cab6e5951b2fa22bdef393289f166484/src/exporters/stat.ink.ts#L346-L370)用玩家的 stat.ink 密钥查询近期已上传的客户端 UUID，与采集记录比对，跳过已上传项。这份 ID 清单不含逐局详情。
3. **转换与上传**　[s3si.ts 的字段映射与提交](https://github.com/spacemeowx2/s3si.ts/blob/6ee07a91cab6e5951b2fa22bdef393289f166484/src/exporters/stat.ink.ts#L295-L345)把对战和打工分开处理。其[桌面客户端](https://github.com/spacemeowx2/s3si.ts/blob/6ee07a91cab6e5951b2fa22bdef393289f166484/gui/README.md)支持多档案和按档案定时上传。过去没采集、如今也已不在上游列表里的旧局，不能靠重新同步 stat.ink 补回。
4. **取回**　从 [stat.ink 个人 JSON 导出](community-apis.md#statink)获取列表，用服务端对局 ID 读取详情。登录后也可从个人资料与设置下载自己的数据。若站点只有旧记录，先确认采集器是否成功上传新局，再查 Matchstamp 的导入范围与去重结果。

**为什么密钥核对的局数可能更少？** 根据 [stat.ink 的 UUID 查询实现](https://github.com/fetus-hina/stat.ink/blob/47b338400220173cb2a04203489e44291cbe63a9/actions/api/v3/s3s/UuidListAction.php)，不传队列参数时只返回最近上传、带客户端 UUID 的至多 500 条记录。核对时还要与选中页的个人列表取交集。旧局或缺少客户端 UUID 的局仍可出现在公开列表中。这个限制与 SplatNet 3 能查多少局无关。

**可用性要分层判断。** 核对时 [stat.ink 首页](https://stat.ink/)仍提示 NSO 更新曾使 s3s 和 s3si.ts 无法刷新凭据。[s3si.ts 该版本的说明](https://github.com/spacemeowx2/s3si.ts/blob/6ee07a91cab6e5951b2fa22bdef393289f166484/README.md#authentication)另列出依赖社区服务 nxapi 的登录方案，涉及向该服务发送账号标识与短期凭据，受服务状态和版本变化影响。本次未登录实测，不能据此判定所有版本均可用或均已停用。已存入 stat.ink 的历史记录可独立读取。

**手机端**　任天堂的 App 可查看战绩。[stat.ink 采集器清单](https://stat.ink/faq)在三代条目下只列出桌面系统的 s3s 和 s3si.ts。清单里的 IkaRec 和 IkaRec 2 是早期作品的 Android 工具。未核实到三代同等功能的原生移动采集器。

## 不经 stat.ink 的数据路径

- **本地逐局文件**　[s3si.ts 文件导出器](https://github.com/spacemeowx2/s3si.ts/blob/6ee07a91cab6e5951b2fa22bdef393289f166484/src/exporters/file.ts)能只写本机而不上传。文件由 `type`、`data`、版本和导出时间组成。`VS` 表示对战，`COOP` 表示打工，另有 `SIDEORDER` 和 `SUMMARY`。Matchstamp 支持单个或多个 `VS` 对战文件、`VS` 数组，以及单个或多个 `COOP` 打工文件（自动识别并分开核对，不支持 `VS` 与 `COOP` 混选）。只有战绩文件适合导入，采集器的登录配置应留在原工具里。
- **Splashcat**　接收采集器上传的对战。已验证公开 GraphQL 可以按用户名分页读取阵容与结算，REST 也有编号映射路径。详见[云端来源筛查](community-apis.md#p4-云端来源筛查)。当前 Matchstamp 可按用户名同步公开对战，文件导入仍限含 SplatNet 原文的单场 JSON。
- **Sendou 站内和实时采集**　[SendouQ 赛季统计](https://docs.sendou.ink/features/sendouq-match/repositories/)会用到 SendouQ 与排名赛事结果。[Scanner 指南](https://docs.sendou.ink/guides/scanner/)另说明，浏览器可分析采集卡、OBS 虚拟摄像头、录像或截图。只有实时采集的私房和 X 比赛支持登录后上传识别结果，原视频留在本地。私房可在报分后关联站内比赛。指南称 X 比赛暂只保存。录像文件扫描可以预填录像条目，缺少可靠的真实开赛时间，不能自动关联并上报历史战绩。
- **SplatLab 录像**　[Google 登录](https://splat-lab.net/zh/privacy)用于账号、收藏和提交公开视频解析请求。解析由运营者决定，未发现授权第三方同步个人 NSO 战绩的接口。录像中可核对局内事件，阵容和比分仍可能识别错误。

## Matchstamp 如何使用这些接口

- [网页版](vercel.md)由浏览器直接读取公开战绩。两个来源都支持跨站读取，所以网页复用[公开列表与详情路径](../plugins/splatoon3/import/statPath.ts)及[固定对战查询](../plugins/splatoon3/import/splashcatRequest.ts)。每个站点串行读取，间隔至少两秒，单次响应最多 32 MiB。公开请求不携带密钥、Cookie 或本地档案，遇到跳转停止读取。
- Sendou 查询由浏览器携带令牌直连。选择密钥核对后，只有 stat.ink 的两个近期上传编号请求经过[本站函数](../api/stat-uploads.ts)。两类[网页社区凭证](../README.md#网页版社区凭证)默认只在导入窗口使用，可按档案分别加密保存。切到公开列表后不会继续使用密钥。
- [本机转发服务](../plugins/splatoon3/server/proxy.ts)只接受本机同源请求，按站点和路径限制出站请求。Splashcat 只发送固定的 GraphQL 只读 POST，其余社区读取使用 GET。服务不转发 Cookie，不跟随重定向。开发与演示服务在支持的 Node 版本上沿用 HTTPS 代理环境变量。stat.ink 请求串行，前一次结束后至少间隔两秒。白名单覆盖对战列表 `/@{user}/spl3/index.json`、打工列表 `/@{user}/salmon3.json`、匿名单局详情 `/api/v3/battle/{id}` 和 `/api/v3/salmon/{id}`，以及本人上传编号 `/api/v3/s3s/uuid-list` 与 `/api/v3/salmon/uuid-list`。
- [stat.ink 适配器](../plugins/splatoon3/import/communitySync.ts)与[自动检查模块](../plugins/splatoon3/import/autoSync.ts)按页读公开列表。本机密钥由服务端读取，浏览器只发送使用本机密钥的标记。手填和本机两种密钥都只用于查询本人上传编号。支持「自动匹配近期上传」、「增量同步（依据本地已入库对局与跨源关联水位自动早停）」以及「完整历史补录（纯公开列表，不受 500 条编号限制，带单页指数退避重试、部分结果保留与按档案存放的本地续传断点，断点不含任何密钥）」。开启本机服务并配置本机密钥后，可在个人档案前台串行核对对战、打工上传编号并分别提醒，不写 IndexedDB、不干扰手动同步，离线单文件构建完全不发起网络请求。
- [单局与历史核对](../plugins/splatoon3/import/statReview.ts)沿用公开读取和导入预览。单局链接只提取用户名和服务端编号，逐项校验返回账号、编号和记录类型。历史核对最多读取 100 页，不更新补录断点。手动增量会比对实际读取的已知对局，使用密钥时只比对近期上传编号命中的记录。编号全覆盖时也能补全旧局。
- [Splashcat 同步](../plugins/splatoon3/import/splashcat.ts)从最新一端向前翻页。用户名和站内账号 ID 必须在各页一致。每次由用户触发，串行请求，间隔至少两秒，不自动轮询。客户端不能指定上游地址或查询内容。[共用查询模板](../plugins/splatoon3/import/splashcatRequest.ts)不读取私人令牌、用户内部的 Nintendo 标识或采集器附加变量。
- [文件读取](../plugins/splatoon3/import/importFile.ts)支持 stat.ink、s3si.ts、s3s、nxapi 和部分 Splashcat 单场文件。[对战](../plugins/splatoon3/import/splatnetExport.ts)与[打工](../plugins/splatoon3/import/coopImport.ts)按可用上传编号进行跨来源查重。原始结算提供的字段随采集器和模式而变，补录可回填可确认的缺项。打工单独存于 `coops`，可按批次撤销，历史补录进度与对战分开。
- [日程](rotations.md)在本机版和 HTTPS 网页版查询比赛和打工排班。本机版的 [Splatoon3.ink 公开资料](../plugins/splatoon3/ui/PublicData.tsx)还可查打工奖励、祭典历史和 X 排名节选。公开资料不写入档案。
- [Sendou 适配器](../plugins/splatoon3/import/sendou.ts)读取选手资料、当前比赛、SendouQ 或赛事单场。当前比赛返回站内编号时会继续读取对应对阵。比赛结果留在本次查询窗口，未找到可按令牌获取本人全部历史的对外端点。

## 复盘注意事项

- **来源与身份单独核对。** stat.ink 用户名可用于查询公开列表，不能证明本人身份。Sendou 的[个人 API 令牌](https://docs.sendou.ink/api/)提供站内权限，未发现该令牌可读取完整 NSO 战绩。跨站不要仅凭昵称、地图或接近的时间合并玩家和比赛。
- **录像和结算相互补充。** [Sendou Scanner 技术说明](https://docs.sendou.ink/features/scanner/)记录了如何把多帧重复出现的击杀提示归并为一次事件，再用局内时钟与目标分数、存活状态对齐。Matchstamp 可以参考这种纯代码处理思路。结算总击杀数只能辅助核对，不足以生成逐秒标记。

各站端点、鉴权、限流和时间换算见[社区 API 与数据来源](community-apis.md)。已用个人密钥实测 stat.ink 的只读编号查询和列表匹配。未执行上传，Sendou 查询使用模拟响应验证。

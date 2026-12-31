# 斯普拉遁 3 的记录与外部助手

启用插件和 [MCP](../../../docs/runtime-mcp.md) 后，接口仍受窗口、档案与各项授权限制。对战和打工分别使用 `battle` 与 `coop`。旧档案缺少游戏标识时沿用 `splatoon3`，旧打工记录迁入 `collections.coop`。

胜率为百分比。内置游戏按[已有指标](../model/metrics.ts)排除异常、未结算和三色对局，缺少某一指标只影响该指标分母。分析时按 `mode` 筛选或分组，活动比赛归入 `event`，独立于普通规则。逐局查询和详情仍提供原局玩法。自建游戏复用[通用统计](../../../sdk/analysis.ts)。打工通关率仅计已知结果。读取视频时先看 `status`，可取 `idle`、`running`、`ready`、`cancelled`、`error` 或 `unavailable`。解析线索有误差，应保留时间点和证据，不能当作官方结算。

## 工具参数

| 工具 | 规则 |
| --- | --- |
| `matchstamp_list_records` | `kind` 默认为 `battle`，打工用 `coop`。可按 `from`、`to`、`mode`、`stage`、`weapon`、`outcome` 筛选。新到旧排序，先筛选再取 `recent` 条。打工没有单一武器筛选。 |
| `matchstamp_get_record` | 用记录句柄获取个人和队伍统计、波次与头目等详情。按授权附上笔记、建议和关联素材。 |
| `matchstamp_analyze` | 使用相同条件，`groupBy` 可选日期、模式、场地、武器或结果。合计覆盖完整筛选范围，分页只作用于分组。 |
| `matchstamp_list_media` | 按 `kind` 选 `video`、`image` 或 `code`，按 `record` 筛选关联的对局或打工。用 `loaded` 判断浏览器能否读取原件。 |
| `matchstamp_get_media` | 查看素材的关联区间、打工、书签句柄、时间和已授权的文字。`inspect: true` 可让浏览器解码已载入原件核对宽高与时长，响应不含画面。回放码只提供记录和关联。 |
| `matchstamp_open` | `target` 可选 `home`、`battles`、`analysis`、`coop`、`notes`、`media`、`highlight`、`record`、`plugin`。指定对应的 `handle` 打开记录、高光或素材，录像可附 `time`。插件页用 `tab`，必须来自当前的 `pluginTabs`。有未关闭的对话框或正在编辑时请先回到页面完成操作。 |

## 从记录定位录像

1. 先读上下文。每项 `mediaCapabilities` 都会列出工具名 `tool`、需要的 `requires`、缺少的 `missing` 和当前是否授权 `available`。例如同一个 `read_frames` 工具分为 `image_preview` 和 `video_frames`。原件、添加、解析、标签与修改各自检查。授权与原件是否可读分别判断，后者看 `loaded`。不要请求用户把令牌发给模型。
2. 从 `get_record` 取关联的 `media`。对局的 `ranges` 预览前 50 个区间，打工的 `time` 是用户标记的录像点。按素材句柄查 `get_media` 可翻完所有区间和书签。两个详情都按授权附带已收录的 `highlights`。
3. 传录像句柄给 `get_video_analysis`。未连接时 `status` 为 `unavailable`。有 `scan` 才能发起解析，用 `progress` 查看进度。重跑、出错或取消时 `hasResult` 为真表示仍可查询上一次完成的结果。`canCancel` 只对本会话拥有的运行中任务生效。远程发起解析本身不会写档。
4. 例如查一局内的击杀，传入 `section: "events"`、`eventKind: "kill"`、`record` 对局句柄及可选的 `from`、`to`。查询含起止点，录像的对局区间含起点不含终点。打工关联只有单个时间点，按打工筛选时只匹配这个点或包含该点的区间。没有打工关联时间时不会推测整局时段。
5. `counts` 是全片五类线索数量，`selectedCounts` 在时间、记录筛选后统计，`byKind` 为事件分项，`eventKind` 仅作用于事件。两者均先于分页。响应还包括 `media`、`range`、`links`、`coops`、实际采样尺寸、时长、步长和样本数。时间点附对应对局句柄，校时后有 `matchTime`。事件含标题与证据，转场有分值，趋势图与分段有原因，分段附相交的对局句柄。HUD 提供采样时刻的提示行数、队色差、呼喊与赛果信号。自建游戏没有专属 HUD。

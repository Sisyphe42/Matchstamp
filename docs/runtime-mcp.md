# Matchstamp 的本机 MCP 服务

在 Matchstamp 的本机页面里直接启停 MCP。前端和外部助手使用同一端口。只有点击 **开启 MCP** 才会创建当前窗口的会话。打开页面、进入设置、添加插件和刷新页面都不会自动授权。

[公开网页版](vercel.md)不提供 `/mcp` 或浏览器连接端点。要向助手共享网页里的档案，请从网页版备份，到本机版恢复并按需重新连接素材，再开启共享。

## 从桌面窗口或开发页连接

1. 打开 Matchstamp，首次使用按需安装游戏插件或添加自建游戏，并选定档案。如果已打开开发页、演示页或本机预览，直接在当前页面操作即可。
2. 进入 **资料与设置 → 软件设置 → 外部 AI · MCP**。默认只读战绩、统计和匿名队伍数据。需要读写更多内容时，先展开 **额外权限**，再点 **开启 MCP**。
3. 点击 **复制客户端配置**，在可信客户端中使用。分开配置时，传输方式选择 Streamable HTTP，用 **复制地址** 和 **复制令牌** 填写对应字段。Bearer 令牌栏只填令牌，自定义请求头填写 `Authorization: Bearer <令牌>`。配置包含临时令牌，请勿发到聊天、粘进源码或纳入版本库。
4. 保持桌面窗口或开发页运行。收至托盘保留会话，轻量模式会关闭当前视图并撤销共享。切换工作区不影响授权。设置页可查看最近五次调用。要结束时，在页面顶部或设置中点 **关闭 MCP**。本机页面可以继续使用，其他窗口各自的授权也保持不变。

令牌最多有效 30 分钟。关闭或刷新页面、切换档案或游戏、进入练习、存储冲突、退出本机版都会撤销对应授权。更改权限需要关闭后重新开启，并更新客户端配置。撤销不会收回已经发给客户端的数据或撤销已提交的写入。

可以让助手先做一次只读复盘，比如「查最近十场失利，按场地归类，再找出有关联录像的场次」。需要保存时，再开放写入，例如「只给这局和对应录像的 48 秒各加一条 AI 建议，保留我的笔记」。

## 打开本机版

| 入口 | 使用方式 |
| --- | --- |
| Windows 本机版 | 双击 `Matchstamp.exe` 后在独立窗口的软件设置中启用 MCP，无需另装 Node.js。 |
| Windows Scoop | 按 [Scoop 安装说明](release.md#scoop-安装与升级)安装后运行 `matchstamp`。升级前停止共享并退出程序，运行 `scoop update matchstamp` 后重新启动和授权。 |
| macOS 本机版 | 解压对应处理器的[发行包](release.md)，双击 `Matchstamp.app`。端口与 Windows 相同。模型密钥仅在本次连接使用。 |
| 开发、演示、预览 | 在 `npm run dev`、`npm run demo`、`npm run preview` 或 `npm run plugin:preview` 提供的页面中开启。客户端地址以当前页面显示的为准。 |
| 兼容命令 | `npm run mcp` 仍然可用，默认与 Windows 本机版共用同一地址。需要指定端口时可用 `npm run mcp -- --port 4180`。端口被占用时会提示，避免静默切换到空档案。 |
| 离线单文件 | 直接打开 `dist/index.html` 时，页面禁止联网，不能自行启动本机程序。启动桌面程序，在独立窗口中恢复档案并开启 MCP。 |

浏览器按来源隔离 IndexedDB。换浏览器、主机名或端口后看到的档案可能不同。要沿用另一入口的数据，请先从原页面[备份档案](../README.md#备份与迁移)，然后在目标入口恢复。录像和截图需要在媒体页重新连接。页面间的链接不会携带档案或令牌。

## 浏览器访问与本机权限

桌面程序会在回环地址启动服务，默认端口 4175。独立窗口通过私有管道取得入口，验证后清除地址中的参数。**浏览器访问** 默认关闭。软件设置或「选择游戏」页的地球按钮可切换范围、复制完整链接、更换密钥或修改浏览器端口。

- **本机** 只接受来自本机的回环请求。默认沿用桌面端口和原有站点数据。更换浏览器端口不改变独立窗口或 MCP 的端口。
- **局域网** 同时在本机的私有、共享或链路本地 IPv4 地址上监听，按网卡列出链接。只在可信网络中使用，HTTP 未加密。网络变化后切回本机，再启用局域网可重新读取地址。若端口已占用，保留原来的范围与链接。
- 访问链接携带随机密钥。校验后重定向到首页，通过 HttpOnly、SameSite=Strict 的会话 Cookie 验证后续请求。密钥仅存在进程内存中，配置文件只保存范围和端口。切换范围、端口、密钥或重启后需重新复制链接。撤销访问会拒绝后续请求，无法收回已下载的内容或删除浏览器保存的档案。
- 浏览器只获取独立页面和发行插件下载、版本检查。模型、桌面更新、目录读取、服务配置、MCP 和浏览器访问管理只向桌面窗口开放。档案、媒体、插件和偏好按浏览器及来源隔离。轻量模式保留用户选择开启的浏览器服务，退出会关闭所有监听。

## 权限

| 页面开关 | 运行时字段 | 范围 |
| --- | --- | --- |
| 默认开放 | 始终限当前档案 | 日期、模式、场地、战绩、收藏以及当前插件支持的记录与统计。玩家联系方式、玩家名称、回放码、同步密钥、文件路径、原始来源和整个档案均不作为返回字段。 |
| 名称与笔记 | `privateText` | 档案名、对局标题、笔记、标签、AI 建议和获准访问的素材名称。 |
| 素材目录与关联 | `media` | 目录、类型、字节数、时长、尺寸、关联和书签时间。其他素材开关依赖此项。 |
| 读取录像解析 | `analysis` | 解析状态、采样信号、事件、证据与档案保留的检测线索。允许读取高光时可查本机推导出的推荐。 |
| 读取高光片段 | `highlights` | 片段区间、来源、收录状态、收藏、对局和集锦顺序。文字另需 `privateText`。 |
| 图片预览 | `images` | 一张已载入的图片，最长边 1280 像素，转换为 JPEG。 |
| 录像静帧 | `frames` | 已载入录像的指定画面，单次最多四帧，不含音频，按请求顺序返回。 |
| 启动录像解析 | `scan` | 还需 `analysis`。发起本机解析，或取消同一会话启动的任务。不能取消用户在页面发起的任务。 |
| 读取原文件 | `originals` | 分块读取完整原件。原件可以包含画面、声音、定位等元数据，独立于预览权限。 |
| 允许写入 | `write` | 新增对局、修改收藏、追加标签和 AI 建议。另有素材权限时可添加书签及关联。 |
| 修改书签与高光 | `editMarkers` | 还需 `write`。可修改已有书签。另选 `highlights` 可调整已收录高光和集锦顺序。标题、标签修改需 `privateText`。 |
| 添加新素材 | `upload` | 同时需要 `media` 和 `write`。将新图片、录像分块传到当前页面，累计最多 256 MiB。 |
| 操作当前窗口 | `navigate` | 切换工作区、打开记录或已启用的插件页。打开媒体仍需 `media`。 |

MCP 客户端及其模型服务商可能保存或转发收到的数据。请按需授权。清单中的插件权限、外部助手会话和社区同步凭证互相独立。共享不会开启自动同步。

## 工具

Matchstamp 1.0 起公布的工具名统一以 `matchstamp_` 开头。旧版工具名仍可直接调用，服务端映射到相同操作并沿用参数校验和授权要求。工具列表只列新名。使用 `tools/list` 读取参数 Schema。所有入参严格校验，服务端和浏览器都会拒绝未知字段、倒序区间、越界触发点、空修改和重复的集锦句柄。浏览器还会核对当前授权、句柄版本、录像时长和对局边界。先调用 `matchstamp_get_context` 了解当前游戏、可用权限、记录数量、时区和到期时间。列表返回的是当前会话内的 `handle`，重新授权后需重新查询。任何工具都不能按档案 ID 指定其他档案。

### 查询与复盘

| 工具 | 用法 |
| --- | --- |
| `matchstamp_get_context` | 无参数。获得 `grants`、`mediaCapabilities`、`mediaLimits`、游戏名、档案范围和时间单位。允许操作页面时附带插件入口。 |
| `matchstamp_list_records` | `kind` 默认为 `battle`。其他记录类型取决于当前游戏。可按 `from`、`to`、`mode`、`stage`、`weapon`、`outcome` 筛选，具体字段取决于记录类型。按时间倒序筛选后取 `recent` 条。 |
| `matchstamp_get_record` | 用记录句柄获取个人和队伍统计、波次与头目等详情。按授权附上笔记、建议和关联素材。 |
| `matchstamp_analyze` | 使用相同条件，`groupBy` 可选日期、模式、场地、`weapon` 或结果。合计覆盖完整筛选范围，分页只作用于分组。 |
| `matchstamp_list_media` | 按 `kind` 选 `video`、`image` 或 `code`，按 `record` 筛选关联的游戏记录。用 `loaded` 判断浏览器能否读取原件。 |
| `matchstamp_get_media` | 查看素材的关联区间、其他记录、书签句柄、时间和已授权的文字。`inspect: true` 可让浏览器解码已载入原件核对宽高与时长，响应不含画面。回放码只提供记录和关联。 |
| `matchstamp_read_frames` | 图片只传句柄，录像另传 `times` 数组。客户端从 `content` 的图片块读取 JPEG。使用独立解码器，播放位置不变。 |
| `matchstamp_get_video_analysis` | 查询进度或结果。按 `section` 选择 `events`、`graphs`、`cuts`、`segments`、`hud` 或 `saved`。用 `from` 和 `to` 限定录像秒数，候选片段按区间相交筛选。 |
| `matchstamp_start_video_analysis` | 启动已载入录像的本机确定性解析。每个会话同时启动一项。已有结果或正在运行时返回当前状态。主动重跑已完成的解析需传 `rerun: true`。 |
| `matchstamp_cancel_video_analysis` | 只停止本会话正在解析的那段录像。 |
| `matchstamp_open` | `target` 可选 `home`、`battles`、`analysis`、`notes`、`media`、`highlight`、`record`、`plugin`或当前游戏支持的扩展目标。指定对应的 `handle` 打开记录、高光或素材，录像可附 `time`。插件页用 `tab`，必须来自当前的 `pluginTabs`。有未关闭的对话框或正在编辑时请先回到页面完成操作。 |

日期按浏览器本地日，形如 `2026-09-12`，含起止日。开局和创建时间使用 Unix 毫秒。局时、录像时间和区间使用秒。分页参数为 `offset` 和 `limit`，每页默认 20 条，最多 50 条，用返回的 `nextOffset` 继续，值为 `null` 时结束。详情中各列表独立分页。列表会随当前档案实时更新。

胜率为百分比。各插件说明自己的统计口径，自建游戏复用[通用统计](../sdk/analysis.ts)。读取视频时先看 `status`，可取 `idle`、`running`、`ready`、`cancelled`、`error` 或 `unavailable`。解析线索有误差，使用时保留时间点和证据。

### 从授权到录像证据

1. 先读上下文。每项 `mediaCapabilities` 都会列出工具名 `tool`、需要的 `requires`、缺少的 `missing` 和当前是否授权 `available`。例如同一个 `read_frames` 工具分为 `image_preview` 和 `video_frames`。原件、添加、解析、标签与修改各自检查。授权与原件是否可读分别判断，后者看 `loaded`。不要请求用户把令牌发给模型。
2. 从 `get_record` 取关联的 `media`。对局的 `ranges` 预览前 50 个区间，单点关联的 `time` 是用户标记的录像点。按素材句柄查 `get_media` 可翻完所有区间和书签。两个详情都按授权附带已收录的 `highlights`。
3. 传录像句柄给 `get_video_analysis`。未连接时 `status` 为 `unavailable`。有 `scan` 才能发起解析，用 `progress` 查看进度。重跑、出错或取消时 `hasResult` 为真表示仍可查询上一次完成的结果。`canCancel` 只对本会话拥有的运行中任务生效。远程发起解析本身不会写档。
4. 查询单局内的事件，传入 `section: "events"`、`record` 对局句柄及可选的 `eventKind`、`from`、`to`。查询含起止点，录像的对局区间含起点不含终点。单点关联只匹配该点或包含它的区间，不推测整局时段。
5. `counts` 在全片范围统计，`selectedCounts` 按记录和时间筛选后统计，`byKind` 为事件分项，`eventKind` 仅作用于事件。统计先于分页。响应还包括关联信息、实际采样尺寸、时长、步长和样本数。校时后提供 `matchTime`。专属事件及其证据取决于当前插件。
6. 用返回的录像句柄和 `time` 请求静帧或打开原片。读取解析不附带画面和原件。只有用户手动启动的解析与演示页自动解析会在档案保存[高光线索](video-analysis.md#高光片段)，完整采样随缓存失效。
7. 未连接原片时也可传 `section: "saved"`，按时间、记录和分页参数读取档案保留的检测点。`savedSignalCount` 表示保存的全片线索数，`total` 是筛选后的数量。每条含类型、时间和可用的对局定位，读取保存的标题与证据需 `privateText`。`status` 和 `hasResult` 仍描述当前原片的完整解析。此处没有书签、手动片段和 AI 提案，也不要求授权高光。

### 高光与标记

以下工具同样使用 `matchstamp_` 前缀。启用素材和高光后，可读取已保存的片段、忽略记录与待确认的外部提案。另选解析可见由本机事件、书签和带时间建议实时推导的候选，列表用 `includesDerived` 表示此权限。标题、标签、笔记、AI 理由和手记引用需名称与笔记权限。

| 工具 | 使用方式 |
| --- | --- |
| `list_highlights` | 可传 `media`、`record`、`from`、`to`、`tag`、`query`、`favorite`。`query` 在获准读取的名称、标签和手记中搜索文字，与精确匹配的 `tag` 均需 `privateText`。`state` 取 `pending`、`accepted`、`ignored`，`source` 取 `local`、`manual`、`builtin`、`external`。对局筛选包含实际所属对局及获准读取的手记引用。 |
| `get_highlight` | 传高光句柄。查看原录像句柄、`start`、`end`、`validRange`、关联、来源和分页的 `triggers`。本机推荐的触发点需要解析权限。仍存在的书签附 `bookmark` 句柄。 |
| `suggest_highlight` | 另需写入。传录像句柄 `handle`、`key`、`title`、`reason`、`start`、`end`，可指定区间内触发点 `time`。始终创建待确认的外部 AI 建议。只有用户能在界面确认或忽略，确认后重新查询。 |
| `update_bookmark` | 使用 `get_media.bookmarks.items` 或 `create_bookmark.bookmark` 中的书签句柄和版本。可改 `time`、`end`、`title`、`tags`。显式传 `end: null` 转成单点。无需高光权限。 |
| `update_highlight` | 使用已收录高光的句柄和版本。可改 `start`、`end`、`favorite`、`title`、`tags`。不会改写触发证据、原始检测或手记。 |
| `get_highlight_reel` | 按顺序分页取集锦，`reelIndex` 从零开始。 |
| `set_highlight_reel` | 用集锦版本和完整的有序 `handles` 替换顺序，最多 500 个不同的已收录片段。空数组仅清空顺序。实际导出和原声确认在页面进行。 |

后三类修改操作（更新书签、更新高光、设置集锦）均需写入和修改书签与高光权限。传查询时的 `version` 与要改的字段即可，不要把完整响应传回。传 `tags` 会替换标签。若版本过期、目标已删除或句柄失效，应先重新读取并核对。页面正在编辑时会保留本地草稿，提示冲突。助手无权删除原件、删除片段或代替用户收录。

### 写入

| 工具 | 行为 |
| --- | --- |
| `matchstamp_create_match` | 必填 `key`、`time`、`mode`、`stage` 和 `result`。结果可用 `win`、`lose` 或 `other`。只写用户确认的事实，记录来源为外部 AI。 |
| `matchstamp_update_record` | 传 `handle` 和 `favorite` 或 `addTags`。保留原有标签和手写笔记。 |
| `matchstamp_write_review` | 传 `handle`、`key`、`title` 和 `text`，建议最长 4000 字符。目标可以是游戏记录、截图或录像。只有录像可以指定 `time` 和可选的 `end`。 |
| `matchstamp_create_bookmark` | 为有时长的录像新增书签或片段。传 `handle`、`key`、`time`、`title`，可附 `end`、`notes` 和 `tags`。片段不能跨越对局边界。 |
| `matchstamp_link_media` | 传素材句柄 `handle` 和对局句柄 `record`。录像另需 `start`，可传 `end` 和局内时间 `offset`。区间不能重叠或截断已有片段。图片和回放码只关联一局。 |

新增时由客户端生成 UUID 作为 `key`。重试同一写入时保持编号和内容一致，换目标或内容时换新编号。写入使用[现有保存队列](../src/storage.ts)，成功应答在 IndexedDB 提交之后。如果超时，先查询确认，再用原编号重试。多个窗口同时写同一份存储会触发版本冲突保护。

AI 建议单独存放在 `Profile.aiReviews`，以纯文本显示。可从复盘页或对应详情移除。删除目标时同步移除建议，撤销导入会保留有关联建议的记录。完整备份包含建议、素材记录和手动标记。普通战绩导出不含建议。重连了更短的录像时保留建议原文，越界时间不提供播放跳转。

### 原件传输

一般复盘优先读取解析和静帧。只有需要原始画质、声音或新增素材时才使用以下工具。客户端直接处理 Base64 块，无需把编码后的文件内容交给模型。

- `matchstamp_read_media_bytes` 接受素材句柄、`offset` 和 `length`，后两项单位为字节。每次默认取 48 KiB，最多 192 KiB。按 `nextOffset` 继续，拼接每次解码的 `data`。
- `matchstamp_write_media_chunk` 每块传入相同的 `key`、`name`、`mimeType` 和文件总字节数 `size`。从 `offset: 0` 开始，`data` 为标准 Base64，每块解码后最多 192 KiB。按 `nextOffset` 顺序发送，每份文件最多 8192 块，同时只接收一份。支持 PNG、JPEG、WebP、MP4 和 WebM，需要当前浏览器能解码。最后一块完成后返回 `handle`。
- `matchstamp_cancel_media_upload` 使用同一 `key` 丢弃尚未完成的传入。撤销共享也会清理未完成的数据。原文件只在该页面内存中保留，发送方应保留原件，刷新后可在媒体页重连。

## 服务边界

桌面窗口和 MCP 只监听 IPv4 回环地址。Vite 的开发与预览服务使用同一套[接入逻辑](../mcp/endpoint.ts)，接受当前端口的 `127.0.0.1`、`localhost` 和 `[::1]`。MCP 检查连接来源、Host、端口与浏览器 Origin。开启浏览器局域网访问也不会共享 MCP。原有的社区读取和静态素材接口保留原权限。MCP 没有转发任意请求或读取任意磁盘路径的工具。

每个开启 MCP 的窗口各持有一条 WebSocket。服务器只在内存中保存会话和待处理请求，用随机 Bearer 令牌找到对应窗口，不接受查询参数里的令牌。最后一个窗口停止共享后，服务器停用 `/mcp`。本机版的默认客户端地址是 `http://127.0.0.1:4175/mcp`。

| 响应 | 检查事项 |
| --- | --- |
| `404` | 当前端口没有开启的会话，或路径错误。先从页面开启 MCP，再复制地址。 |
| `401` | 该端口有会话，但没有提供有效令牌。请在对应档案重新复制配置。 |
| `403` | 检查客户端是否运行在同一台电脑，以及请求的主机名、端口和来源。 |

每次 HTTP 请求正文上限 384 KiB。每个窗口最多同时处理八个工具调用，单次等候 45 秒。工具返回 `isError` 时先查看具体的权限或文件提示。录像解析用状态轮询，无需长时间阻塞一个请求。

## 扩展和验证

[输入协议](../src/runtime/protocol.ts)由服务端和浏览器共用。[工具注册](../mcp/tools.ts)处理 MCP 描述和输出，[会话分发](../src/runtime/session.ts)负责授权、档案身份和操作。[内置 AI](builtin-ai.md)使用相同的记录摘要、统计、抽帧和建议写入校验，单独管理模型连接。它不会启用 MCP，MCP 也不能调用模型代理。读取已授权的建议时，`source` 为 `builtin` 或 `external`。`matchstamp_write_review` 始终写入外部来源。

运行 `npm test` 验证输入校验、备份、会话隔离和两种协议客户端。运行 `npm run mcp:test` 自动构建并使用临时回环端口、独立 Edge 窗口和 FFmpeg 合成素材，覆盖读写、撤销、归档冲突和分块传输。可以用 `BROWSER_CHANNEL` 选择已安装的 Chromium 渠道。[十道只读问题](../e2e/evaluation.xml)基于新建的演示档案，测试用[官方客户端的查询结果](../e2e/evaluate.ts)核对，不调用模型。

需要验证其他入口时，使用同一套浏览器和客户端验收脚本。

| 验证对象 | 执行命令 |
| --- | --- |
| 开发页 | `npm run mcp:test -- --dev` |
| 本机预览 | `npm run mcp:test -- --preview` |
| Windows 和 macOS 启动器 | 使用 Node.js 26，先运行 `npm run build:app`，再运行 `npm run mcp:test -- --app` |
| 离线入口 | 先运行 `npm run build`，再运行 `node e2e/settings.mjs` |

[打包脚本](../scripts/desktop/package.ts)将本机前端、服务与第三方许可一同打进 `dist-app/Matchstamp.exe`。重新打包前请从托盘退出程序。验收在隔离进程内组合使用 `MATCHSTAMP_TEST_HEADLESS=1` 和 `--no-open` 禁用图形窗口，改用隔离的测试窗口。原始素材、个人档案与 `.env` 均不打入程序。启动器在自身所在的文件夹查找社区同步配置。

软件设置、MCP 握手和 Windows 文件属性共用根目录 [package.json](../package.json) 的 `version`，仅软件设置加 `v` 前缀。Windows 打包时将[应用图标](../brand/favicon.ico)和[版本信息](../scripts/desktop/windows.ts)写入启动器。文件版本和产品版本的文字保留完整版本号，数值部分依次为主版本、次版本、修订号和零。前三项各自不能超过 65535。需要签名时，在打包完成后对最终文件签名。

## 依据

- [Node.js 单文件应用](https://nodejs.org/api/single-executable-applications.html) 说明如何以 `--build-sea` 打包入口和内嵌资源。采用此方式让用户双击一个文件即可启动，保留离线 HTML 的网络限制。
- [Microsoft · VERSIONINFO 资源](https://learn.microsoft.com/en-us/windows/win32/menurc/versioninfo-resource)区分四个 16 位整数和用于显示的版本字符串。分别写入这两组字段，既便于系统比较版本，也能显示预发布后缀。
- [resedit · Windows 资源编辑示例](https://github.com/jet2jet/resedit-js#examples)说明如何更新图标和版本资源。打包时只处理生成的单文件应用，让文件属性显示 Matchstamp 及其版本，同时保留运行时的版权说明。
- [Vite 插件接口](https://vite.dev/guide/api-plugin.html) 说明开发和预览服务器的中间件注册时机。两种入口都在页面回退前处理 MCP 请求，避免未开启时返回前端 HTML。
- [Vite 开发服务器文件监听](https://vite.dev/config/server-options.html#server-watch) 说明如何设置监听的排除项。排除生成的录像和启动器目录，避免 Windows 复制大文件时中断正在使用的开发页。
- [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http.md) 规定了 HTTP 传输和来源校验。为了让同一进程同时接待浏览器和 MCP 客户端，使用独立路径并校验请求来源。
- [TypeScript SDK 的 Node.js 适配器](https://raw.githubusercontent.com/modelcontextprotocol/typescript-sdk/main/packages/middleware/node/README.md) 说明了 `toNodeHandler` 如何接入已有 HTTP 服务。使用它来共用端口和请求限制。
- [MCP Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md) 说明了工具输入、结构化结果和图片内容。查询同时返回结构化数据和文本，静帧单独作为图片块返回。
- [ws 的共享 HTTP 服务示例](https://github.com/websockets/ws/blob/master/README.md) 说明了 `noServer` 与 `handleUpgrade`。在升级前检查路径和来源，省去额外的监听端口。
- [MDN · Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts) 说明回环地址与局域网 HTTP 的能力差异，受限入口单独验证插件安装和媒体摘要。
- [MDN · Crypto.randomUUID](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/randomUUID) 和 [Crypto.getRandomValues](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues) 说明接口的上下文要求。局域网缺少随机 UUID 接口时使用浏览器提供的随机字节生成标识。
- [MDN · Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) 说明脚本访问和跨站发送限制。入口验证后使用仅 HTTP、严格同站的会话 Cookie，避免在后续请求地址中携带密钥。

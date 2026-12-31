# Matchstamp · 素材来源与引用

游戏原图权利归原权利人所有。项目尚未取得任天堂对外发行许可。公开分发与商业使用需另行核实授权。关闭游戏主题只影响显示，文件中仍含素材。

## 公开网页版

[网页版](docs/vercel.md)用于非商业个人复盘。网页保留 Matchstamp 标志、内置游戏图形与标题字体、Lucide、Archivo Black 和 Game-icons.net 图形。开源依赖许可和游戏字体版权信息随单文件提供。打开网页后不从外站加载图标或字体。

预装网页版和桌面版的独立游戏插件共用[内置图片](plugins/splatoon3/assets/previewImages.ts)与[主题纹理](plugins/splatoon3/assets/previewTextures.css)，确保导入的战绩在两个入口都能显示对应场地、配装和打工图标。[构建校验](scripts/check-web.mjs)逐一比对 `plugins/splatoon3/assets/art` 的 27 张图、`plugins/splatoon3/assets/stages` 的 33 张[高清场地图](STAGES.md)（WebP）、`plugins/splatoon3/assets/splatAssets` 的 393 张图，并核对样式表里嵌入的 `BlitzMain.woff2` 和 `DFP_GBZY7.woff2` 与 `plugins/splatoon3/assets/fonts` 中的文件一致。基础网页版与桌面程序本体不含这些游戏资源。个人录像、单独下载的 `splat-assets/` 扩展包及未列入构建范围的本机文件不随网页发布。

## Matchstamp 标志

标志取自项目提供的 `Matchstamp-Brand.zip`。基础 Mlogo 由 M 和上方的橙色标记组成。界面统一使用英文标志，用 Mlogo 替换 Matchstamp 的首字母。中文图稿只作归档，界面和发布产物不引用。[侧栏和设置](src/workspace.css)随应用配色切换深浅色版本。[播放器](src/replayPlayer.css)用独立橙色指针标出当前时间。见[标志文件与使用说明](brand/README.md)和[深浅色预览](brand/Matchstamp-Identity.png)。

## 按界面查找

| 界面 | 来源 | 引用位置 |
|---|---|---|
| 游戏切换、总览、复盘与武器专题 | [任天堂日本官网](https://www.nintendo.com/jp/switch/av5ja/index.html)，逐图链接见下表 | [拼贴组件](plugins/splatoon3/ui/InkArt.tsx)、[游戏主题](plugins/splatoon3/ui/inkTheme.css) |
| 地图卡、搜索缩略图、逐局预览、单局结算与地图矩阵 | [26 张场地图及多语言对照](STAGES.md) | [场地匹配](plugins/splatoon3/assets/stageArt.ts)、[场景组件](plugins/splatoon3/ui/StageGallery.tsx)、[对局卡片](plugins/splatoon3/ui/BattleCards.tsx) |
| 选手卡片装备图、铭牌底图与徽章 | [Leanny/splat3](https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189)（© Nintendo，Data provided by Lean） | [本地素材解析](plugins/splatoon3/assets/splatAssets.ts)、[选手卡片](plugins/splatoon3/ui/PlayerCardModal.tsx)、[本地同步脚本](scripts/sync-splat-assets.mjs) |
| 游戏切换图标、规则、比赛、技能与个人统计 | [对战图标与标题字体](#对战图标与标题字体)、[内置高精图](#装备铭牌徽章表彰章与高精图素材) | [统计](plugins/splatoon3/ui/Stickers.tsx)、[规则](plugins/splatoon3/ui/RuleIcon.tsx)、[图标库](plugins/splatoon3/ui/GameIcons.tsx)、[回放标记](plugins/splatoon3/media/CueIcon.tsx) |
| 打工模式、救援、场地与特殊武器 | [打工图标与纹理](#打工图标与纹理) | [模式图标](plugins/splatoon3/ui/GameIcons.tsx)、[打工主题](plugins/splatoon3/ui/coopTheme.css) |
| 自建游戏的四款预设主题 | [Game-icons.net](https://game-icons.net/)，作者和原始图形链接见下方社区资源 | [预设主题](src/community.tsx) |
| 导航、操作图标与计分/标题字体 | [Lucide](https://lucide.dev/)、[Archivo Black](https://fontsource.org/fonts/archivo-black)、[Splatoon 3 Fonts](https://github.com/North-West-Wind/splatoon3-fonts) | [主界面](src/main.tsx)、[计分字体](src/themes.css)、[游戏字体](plugins/splatoon3/assets/previewTextures.css) |

## 对战图标与标题字体

《斯普拉遁 3》的简中和繁中配置使用不同的中文字库。下表按游戏配置核对字形组合。L 和 S 是两份配置的后缀，不能据此判断中文笔画粗细。

| 游戏配置 | 西文 | 中文 | Matchstamp 用法 |
|---|---|---|---|
| 简中 [BlitzMain_L](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/NintendoFormat/Font_CNzh.Nin_NX_NVN/fcpx/BlitzMain_L.bfcpx)、[BlitzMain_S](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/NintendoFormat/Font_CNzh.Nin_NX_NVN/fcpx/BlitzMain_S.bfcpx) | BlitzMain | 华康新综艺 W7（`DFP_GBZY7`） | 内嵌，用于场地、模式和规则标题 |
| 繁中 [BlitzMain_L](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/NintendoFormat/Font_TWzh.Nin_NX_NVN/fcpx/BlitzMain_L.bfcpx)、[BlitzMain_S](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/NintendoFormat/Font_TWzh.Nin_NX_NVN/fcpx/BlitzMain_S.bfcpx) | BlitzMain | 华康华综体 W5（`DFPT_AZ5`，细字） | 仅核对字形，不打包 |
| [简中 BlitzBold_L](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/NintendoFormat/Font_CNzh.Nin_NX_NVN/fcpx/BlitzBold_L.bfcpx)、[繁中 BlitzBold_L](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/NintendoFormat/Font_TWzh.Nin_NX_NVN/fcpx/BlitzBold_L.bfcpx) | BlitzBold | 简中 `DFP_GBZY9`、繁中 `DFPT_ZY9` | 用于区分粗字配置，不打包 |

华康字型的[華康華綜體](https://www.dynacw.com.tw/product/product_download_detail.aspx?fid=97)产品页用于确认字体名称和 W5 字重。游戏繁中版的 [DFPT_AZ5.ttf](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/Decrypted/DFPT_AZ5.ttf) 内部名称为 `DFPHuaZongW5-B5`。按[场地词表](plugins/splatoon3/model/stageNames.ts)逐字检查，这一份 W5 能完整显示全部 33 个繁中场地名，但只能完整显示 1 个简中场地名，缺少「鱼」「场」「赛」等字。简中 W7 可完整显示 33 个简中场地名，因此沿用 W7，避免一个标题里混入系统字形。

- [BlitzMain.woff2](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/ExtraFormat/BlitzMain.woff2) 提供英文字母、数字等字形，保留仓库已有的原文件，字体内部名称为 `Splatoon2`。
- [华康新综艺 W7 简体版 DFP_GBZY7.ttf](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/Decrypted/DFP_GBZY7.ttf) 提供汉字。用 FontTools 4.65.0 转成 [DFP_GBZY7.woff2](plugins/splatoon3/assets/fonts/DFP_GBZY7.woff2)，保留全部 7,703 个字符映射、字宽和字体内部名称 `DFPZongYiW7-GB`，以覆盖不同场地、武器和后续活动名称。

[游戏主题](plugins/splatoon3/assets/previewTextures.css)把两份字体直接嵌入样式表。开发预览和各版本都不要求系统预装。关掉游戏主题后标题恢复常规字形，场地数据表和逐局记录始终用常规字体。[字体版权信息](plugins/splatoon3/licenses/SplatoonFonts.txt)保留在游戏设置中。游戏字体的对外再分发许可尚未确认。

`plugins/splatoon3/assets/splatAssets/battleUI` 收录 16 张透明 PNG，按 192 像素高度渲染。[SplatNet 3 公开前端](https://api.lp1.av5ja.srv.nintendo.net/static/js/main.8f32ce85.js) 用于确定比赛与规则的对应关系，提取祭典、鱿鱼、章鱼和墨点的矢量图形。与打工图标采用相同的本地渲染方式，避免缩放低分辨率描边图时丢失细节。

| 用途 | 图形来源与处理 |
|---|---|
| 规则 | [真格区域](https://api.lp1.av5ja.srv.nintendo.net/static/media/area.9646e1c5924e1a4ba75f78dfff70b178.svg)、[真格塔楼](https://api.lp1.av5ja.srv.nintendo.net/static/media/yagura.bce0171fe3570f810acc0660a6b4f9c3.svg)、[真格鱼虎对战](https://api.lp1.av5ja.srv.nintendo.net/static/media/hoko.4b66a2007e10a2f09d35c97113995e87.svg)、[真格蛤蜊](https://api.lp1.av5ja.srv.nintendo.net/static/media/asari.4ac6c1b3965f6122dece4c90943338c2.svg)。场地卡、战绩和日程共用同一套图。 |
| 比赛 | [一般比赛与占地对战](https://api.lp1.av5ja.srv.nintendo.net/static/media/regular.3eb4232dea50f0ac4572f9b74528ad64.svg)、[蛮颓比赛](https://api.lp1.av5ja.srv.nintendo.net/static/media/bankara.74016634881fdb9c06de56050f97c989.svg)、[X 比赛](https://api.lp1.av5ja.srv.nintendo.net/static/media/x.4ddb5cf1dfe052c5aaf6f6a6bdacb4e6.svg)、[活动比赛](https://api.lp1.av5ja.srv.nintendo.net/static/media/event.cdd57bd0ac316ee52e94925269881bd1.svg)、[私人比赛](https://api.lp1.av5ja.srv.nintendo.net/static/media/private.055700d3775bf4835d7e6de297df9caa.svg)。祭典图形按三种固定界面色填充，不代表实际阵营。 |
| 统计与回放 | 从上述公开前端的击倒、阵亡图形中分别渲染鱿鱼、章鱼、击倒和阵亡标记。调色并加深色边线，方便在亮暗背景辨认。助攻配鱿鱼，特殊武器次数和结算分别复用内置能力图和金表彰章。 |
| 三色夺宝与游戏切换 | 用三枚墨点组合三色夺宝标记，进攻和防守用 Lucide 的交叉剑与盾牌。游戏切换图标用三枚墨点与已有字体的数字 3 组合。这些是 Matchstamp 的界面标识。 |

## 打工评价字体

游戏主题下，打工详情的评价用 BlitzMain 显示英数，用华康新综艺 W7 显示简体汉字，确保离线环境下的混排字形一致。随单文件保留[字体版权信息](docs/licenses/SplatoonFonts.txt)，对外再分发许可尚未确认。

- [华康新综艺 W7 简体版 DFP_GBZY7.ttf](https://github.com/North-West-Wind/splatoon3-fonts/blob/670f36b51047623d6d37ff81001e08b5d7823c98/Decrypted/DFP_GBZY7.ttf) 提供汉字。用 FontTools 4.65.0 转成 [DFP_GBZY7.woff2](plugins/splatoon3/assets/fonts/DFP_GBZY7.woff2)，保留全部 7,703 个字符映射、字宽和字体内部名称 `DFPZongYiW7-GB`，以覆盖不同场地、武器和后续活动名称。

## 打工图标与纹理

[任天堂 SplatNet 3 公开前端](https://api.lp1.av5ja.srv.nintendo.net/static/js/main.8f32ce85.js) 和 [样式表](https://api.lp1.av5ja.srv.nintendo.net/static/css/main.11b7f7dd.css) 用于核对图标用途、救援方向、角色类型和三档潮位。为保证单文件可以离线打开，直接保留原始 PNG，将 SVG 按四倍尺寸渲染为透明 PNG，不从截图抠图。打工详情与选手卡沿用网页布局。

| 素材 | 来源与用途 |
|---|---|
| 模式 | [Salmon Run 标志](https://api.lp1.av5ja.srv.nintendo.net/static/media/logo.19b64142375951fe1854.png)、[平时的打工](https://api.lp1.av5ja.srv.nintendo.net/static/media/coop.c0281f8b501eff85948dbf5831476e8a.svg)、[大型跑](https://api.lp1.av5ja.srv.nintendo.net/static/media/big_run.858f022b8f0f9b68908af3dee67a4b54.svg)、[团队打工竞赛](https://api.lp1.av5ja.srv.nintendo.net/static/media/team_contest.357dd51d6904d5d0d2bcc6b6de641a10.svg)用于历史标题和模式标识。 |
| 战绩 | [金鲑鱼卵](https://api.lp1.av5ja.srv.nintendo.net/static/media/gold-ikura.542af9c3faf6cd81f558fb11d2206995.svg)、[鲑鱼卵](https://api.lp1.av5ja.srv.nintendo.net/static/media/ikura.b84a6213dc0a5053e99b63d9be7dd4d3.svg)用于交付量和个人统计。 |
| 救援 | [鱿鱼救援](https://api.lp1.av5ja.srv.nintendo.net/static/media/helped-squid.de450df6088a71f5519d242fc581d49c.svg)、[鱿鱼被救助](https://api.lp1.av5ja.srv.nintendo.net/static/media/holpen-squid.4913eb25a33651ac3d452c5c379e84b8.svg)、[章鱼救援](https://api.lp1.av5ja.srv.nintendo.net/static/media/helped-octo.c7786b3a4fdd902140c09ea2a8cb2d86.svg)、[章鱼被救助](https://api.lp1.av5ja.srv.nintendo.net/static/media/holpen-octo.ca8ece4bf04f5846f864ec9de29c77f6.svg)分别表示主动和被动救援。选手卡依据记录中的角色类型切换，缺失时沿用鱿鱼图标。 |
| 头目鲑鱼 | [横纲](https://api.lp1.av5ja.srv.nintendo.net/static/media/boss1_color.08b7d8b199e5966ceac6.png)、[辰龙](https://api.lp1.av5ja.srv.nintendo.net/static/media/boss3_color.137dfea4c40d505f54c9.png)、[巨颚](https://api.lp1.av5ja.srv.nintendo.net/static/media/boss2_color.fbd2a31def86fcf940ea.png)、[头目联合](https://api.lp1.av5ja.srv.nintendo.net/static/media/boss_all_color.8d04a94f9da6dc06cb8a.png)用于统计和联合标识。 |
| 玩家名牌 | [Leanny/splat3 名牌底图](https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189/images/npl)和[徽章](https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189/images/badge)按资源编号匹配。单文件内置六款打工名牌和下表中的徽章，其余可由本机素材库提供。新导入的记录有名牌信息时沿用玩家原有选择。 |
| 纹理 | [打工背景](https://api.lp1.av5ja.srv.nintendo.net/static/media/bg.9d2c285fb81ccb8df524.png)、[潮位波纹](https://api.lp1.av5ja.srv.nintendo.net/static/media/wave-bg.91c46cd1065b6e467f09.svg)用于结算页和 WAVE，按深浅色调整混合方式。 |
| 场地与危险度 | [Leanny/splat3 游戏徽章](https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189/images/badge)（© Nintendo，Data provided by Lean）提供七张场地基础徽章和危险度 MAX 图标。按场地照片的标识匹配，保留素材原有描边。徽章仅标识场地和 333% 危险度，不代表玩家取得徽章。 |
| 随机配发 | Inkipedia 收录的 SplatNet 3 [普通随机](https://splatoonwiki.org/wiki/File:S3_Weapon_Main_Random_2D_Current.png)、[稀有随机](https://splatoonwiki.org/wiki/File:S3_Weapon_Main_Random_Rare_2D_Current.png)用于绿、金两种随机武器。 |
| 特殊武器 | 依据 Inkipedia [Salmon Run Next Wave 配发范围](https://splatoonwiki.org/wiki/Salmon_Run_Next_Wave)核对演示数据。打工专用彩色图标取自 [螃蟹坦克](https://splatoonwiki.org/wiki/File:S3_Weapon_Special_Crab_Tank.png)、[扩音器镭射 5.1ch](https://splatoonwiki.org/wiki/File:S3_Weapon_Special_Killer_Wail_5.1.png)、[赞气弹](https://splatoonwiki.org/wiki/File:S3_Weapon_Special_Booyah_Bomb.png)、[三重龙卷风](https://splatoonwiki.org/wiki/File:S3_Weapon_Special_Triple_Inkstrike.png)、[喷射背包](https://splatoonwiki.org/wiki/File:S3_Weapon_Special_Inkjet.png)、[鲨鱼坐骑](https://splatoonwiki.org/wiki/File:S3_Weapon_Special_Reefslider.png)、[弹跳声呐](https://splatoonwiki.org/wiki/File:S3_Weapon_Special_Wave_Breaker.png)、[帝王鱿鱼](https://splatoonwiki.org/wiki/File:S3_Weapon_Special_Kraken_Royale.png)、[终极着陆](https://splatoonwiki.org/wiki/File:S3_Weapon_Special_Triple_Splashdown.png)，在深色圆底上保留原图白色细节。 |

## 任天堂官网

下表各图 © Nintendo，来自《斯普拉遁 3》日本官网的[首页](https://www.nintendo.com/jp/switch/av5ja/index.html)、[祭典](https://www.nintendo.com/jp/switch/av5ja/fes/index.html)、[蛮颓镇](https://www.nintendo.com/jp/switch/av5ja/world/index.html)、[鱿鱼圈 3](https://www.nintendo.com/jp/switch/av5ja/online/index.html)和[武器与装备](https://www.nintendo.com/jp/switch/av5ja/customize/index.html)。原始 PNG 放在 plugins/splatoon3/assets/art，通过 CSS 分层、定位、遮罩和缩放。使用条件参见[任天堂网站政策](https://www.nintendo.com/jp/about_hp.html)。

| 文件与原图链接 | 界面位置 | SHA-256 前 12 位 |
|---|---|---|
| [customize-pc-buki-img_1.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/customize/pc/buki/img_1.png) | 常用武器 | 30c59ff65f47 |
| [fes-pc-hero-bg.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/fes/pc/hero/bg.png) | 游戏选择器 | 5ef27733b506 |
| [fes-pc-hero-main.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/fes/pc/hero/main.png) | 总览主图 | d7cb545e7928 |
| [index-pc-battle-img_1.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/img_1.png) | 空档案引导 | f5789a3fe6b6 |
| [index-pc-battle-img_2.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/img_2.png) | 游戏选择器 | 5ffb0e68e3fd |
| [index-pc-battle-ink-1.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/ink/1.png) | 单局详情队伍头墨渍背景与涂鸦 | 376a59143722 |
| [index-pc-battle-ink-2.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/ink/2.png) | 单局详情队伍头墨渍贴图 | ebd0df27fd22 |
| [index-pc-battle-ink-3.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/ink/3.png) | 单局详情队伍头副墨渍剪影 | d0f81c9077cb |
| [index-pc-battle-ink-4.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/ink/4.png) | 单局详情队伍头墨渍贴图 | 7de130d134d6 |
| [index-pc-battle-ink-5.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/ink/5.png) | 单局详情与选手卡动态随机墨渍池 | ed59fda2caa7 |
| [index-pc-battle-ink-6.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/ink/6.png) | 单局详情与选手卡动态随机墨渍池 | 3b0d02331433 |
| [index-pc-battle-ink-7.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/ink/7.png) | 总览主图、单局详情涂鸦与随机墨渍池 | 2607d5685cea |
| [index-pc-battle-ink-8.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/battle/ink/8.png) | 单局详情队伍头副墨渍剪影 | 0c380aa7b0d3 |
| [index-pc-style-img_buki1.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/style/img_buki1.png) | 武器分析 | 6de6e867bc39 |
| [index-pc-style-img_buki2.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/pc/style/img_buki2.png) | 武器分析 | 09ea34a0de33 |
| [online-pc-decoration13.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/online/pc/decoration13.png) | 复盘 | 6d4d52a212a9 |
| [online-pc-decoration15.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/online/pc/decoration15.png) | 复盘 | 20af5818a2a4 |
| [online-pc-decoration_top.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/online/pc/decoration_top.png) | 单局、复盘、武器分析底纹 | 8ffdb3fdde71 |
| [world-pc-description_img.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/world/pc/description_img.png) | 总览主图 | d56778f0a181 |
| [world-pc-mylocker_obj1.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/world/pc/mylocker_obj1.png) | 复盘 | 6c8920d0da4f |
| [world-pc-mylocker_obj2.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/world/pc/mylocker_obj2.png) | 复盘 | c2fcd27f9500 |
| [world-pc-mylocker_obj3.png](https://www.nintendo.com/jp/switch/av5ja/assets/images/world/pc/mylocker_obj3.png) | 复盘 | 3aba26ff2324 |

## 对战场地

26 张对战和 7 张打工场景图 © Nintendo，取自 [Splatoon3.ink 日程中的高清场地资源](https://splatoon3.ink/data/schedules.json) 和 [Inkipedia 的场地图库](https://splatoonwiki.org/wiki/Category:Splatoon_3_stage_icons)。详见[逐图来源、校验值与多语言对照](STAGES.md)。总览、对局卡片、详情和地图矩阵用图帮助识别地点，不能据此推断某个版本或规则下的准确布局。

## 装备、铭牌、徽章、表彰章与高精图素材

下表随仓库保留的内置用图 © Nintendo，Data provided by Lean（取自同一固定提交 [Leanny/splat3 @ `b669d55e0eef`](https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189) 的 `images/gear`、`images/npl`、`images/badge`、`images/brand`、`images/medal`、`images/skill`、`images/subspe`、`images/weapon_flat`、`images/zakka`），未获得任天堂对外再分发或商业使用许可。运行 `npm run sync:assets` 可将完整本地素材包同步到已被 Git 忽略的 `splat-assets/` 目录，由本机开发/演示服务通过 `/__matchstamp/splat-assets/` 只读加载，不随源码或公开产物分发。

- **表彰章（`plugins/splatoon3/assets/splatAssets/medal/`，2 张）**：`IconMedal_00.png`（金章，SHA-256 `5ca1bef5ecb8`）、`IconMedal_01.png`（银章，SHA-256 `7e24ba8124d7`）。
- **技能词条（`plugins/splatoon3/assets/splatAssets/skill/`，27 张）**：全部 26 项装备技能 + `Unknown.png` 官方高精图（用于选手详情卡片）。
- **副武器与特殊武器（`plugins/splatoon3/assets/splatAssets/subspe/`，33 张）**：全部 14 种对战副武器（`Wsb_*00.png`）与 19 种特殊武器（`Wsp_*00.png`）官方高精图（用于选手详情卡片）。
- **装备品牌（`plugins/splatoon3/assets/splatAssets/brand/`，21 张）**：全部 21 个游戏内品牌 Logo（`B00.png`–`B99.png`）。
- **主武器（`plugins/splatoon3/assets/splatAssets/weapon/`）** 收录 174 把对战武器及 8 把熊先生印章武器的原生透明图。按 [Leanny/splat3 武器图](https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189/images/weapon_flat)的文件名匹配各语言名称和来源键。各版本使用相同原图，避免缩小像素贴纸后产生白边，也能区分同一武器的不同套装。
- **打工高清素材（50 张）** 包括 7 张[场地横幅](STAGES.md#打工场地)、3 枚鳞片、18 张巨大鲑鱼与头目鲑鱼图和 22 套[打工工作服](https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189/images/coopSkin)。按[简体中文名称表](https://github.com/Leanny/splat3/blob/b669d55e0eef1f1a7f18cb7468c636ed7746c189/data/language/CNzh.json)和[英文名称表](https://github.com/Leanny/splat3/blob/b669d55e0eef1f1a7f18cb7468c636ed7746c189/data/language/USen.json)的 `CommonMsg/Coop/CoopSkinName` 核对编号，让导入不同语言的班次都能在选手卡显示同一套服装。
- **新增 X 徽章与涂鸦贴纸**：`Badge_XRank_Lv02.png`（`713dc7d81ca2`）、`Badge_Fest10xBattle_Win_Lv02.png`（`5bf1985dcdbf`）、`Badge_XPower_Atlantic_Lv00.png`（`120fede77873`）以及 4 张 `plugins/splatoon3/assets/art/Emi_Sti_Decoration_{18,19,20,31}.png`（`42202afe2a9b`、`28e220e69bb9`、`fd972733faaf`、`6fec8353926b`）。

| 类型 | 文件名 | 游戏内名称 / ID | SHA-256 前 12 位 |
| --- | --- | --- | --- |
| 装备（头） | `plugins/splatoon3/assets/splatAssets/gear/Hed_CAP000.png` | 海胆BB帽 / Urchins Cap (`1000`) | `18f236c5eb2b` |
| 装备（头） | `plugins/splatoon3/assets/splatAssets/gear/Hed_EYE002.png` | 飞行员护目镜 / Pilot Goggles (`3002`) | `c119d16f04a3` |
| 装备（头） | `plugins/splatoon3/assets/splatAssets/gear/Hed_HDP000.png` | 工作室耳机 / Studio Headphones (`5000`) | `9549252ecd22` |
| 装备（衣） | `plugins/splatoon3/assets/splatAssets/gear/Clt_PRK014.png` | 巴哈连帽上衣 天蓝色 / Sudadera Celeste (`10014`) | `610ccc8edc78` |
| 装备（衣） | `plugins/splatoon3/assets/splatAssets/gear/Clt_TES067.png` | 无法无天T恤配手链 / Annaki Bracelet Tee (`1067`) | `4ed3ded36eea` |
| 装备（衣） | `plugins/splatoon3/assets/splatAssets/gear/Clt_VST012.png` | 长腿护甲 莱姆绿 / Lime Battlecrab Shell (`9012`) | `8818e330fcda` |
| 装备（鞋） | `plugins/splatoon3/assets/splatAssets/gear/Shs_BOT020.png` | 磨砂皮革靴xSJ / Skipjack Work Boots (`6020`) | `e460adee1f5a` |
| 装备（鞋） | `plugins/splatoon3/assets/splatAssets/gear/Shs_BOT025.png` | 摇滚靴 粉红色 / Punk Pinks (`6025`) | `afb95351ab38` |
| 装备（鞋） | `plugins/splatoon3/assets/splatAssets/gear/Shs_SHT026.png` | 虾蛄关节运动鞋 / Blue Shrimpsiders (`3026`) | `0a6a67fb0fb8` |
| 打工名牌 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Coop_Season07_Lv03.png` | `NameplateBackground-2303` | `2d5a34af360f` |
| 打工名牌 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Coop_Season03_Lv01.png` | `NameplateBackground-2101` | `8ece6aadb72d` |
| 打工名牌 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Coop_Season01_Lv01.png` | `NameplateBackground-2001` | `a26ad2d31d05` |
| 打工名牌 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Coop_Season01_Lv03.png` | `NameplateBackground-2003` | `ce42cc6f0278` |
| 打工名牌 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Coop_Season01_Lv04.png` | `NameplateBackground-2004` | `84da8aa9a734` |
| 打工名牌 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Coop_Season05_Lv02.png` | `NameplateBackground-2202` | `5a7daf1be31f` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopGrade_Normal_Shakeup_Lv00.png` | `Badge-5000010` | `e8d80ac5aac1` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopGrade_Normal_Shakespiral_Lv00.png` | `Badge-5000020` | `ba558fe24ef8` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopGrade_Normal_Shakelift_Lv00.png` | `Badge-5000040` | `29dc57de73df` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopGrade_Normal_Shakeship_Lv00.png` | `Badge-5000060` | `60ffc4e6ea09` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopGrade_Normal_Shakedent_Lv00.png` | `Badge-5000070` | `c661c5dd424f` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopGrade_Normal_Shakehighway_Lv00.png` | `Badge-5000080` | `dfbfaef54bbb` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopGrade_Normal_Shakerail_Lv00.png` | `Badge-5000090` | `0edd1e024951` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopClearDangerRateMax.png` | `Badge-5110000` | `00dc9100c560` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopBossKillNum_SakelienGiant_Lv00.png` | `Badge-5210000` | `278e10f76273` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopBossKillNum_SakeRope_Lv00.png` | `Badge-5210100` | `e76b135a2b5f` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopBossKillNum_SakeJaw_Lv00.png` | `Badge-5210200` | `b1d1be670db9` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopKillTripleBoss_Lv00.png` | `Badge-5211000` | `f57b51ce37e4` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopBigRunTrophy_Lv00.png` | `Badge-5220000` | `31795acdfb69` |
| 打工徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CoopContestTrophy_Lv00.png` | `Badge-5230000` | `8a6001da6563` |
| 铭牌底图 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Catalog_Season01_Lv01.png` | `NameplateBackground-11001` | `18a604722a8a` |
| 铭牌底图 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Catalog_Season01_Lv02.png` | `NameplateBackground-11002` | `36109546205d` |
| 铭牌底图 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Catalog_Season01_Lv03.png` | `NameplateBackground-11003` | `6ce41d3c7c95` |
| 铭牌底图 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Catalog_Season01_Lv04.png` | `NameplateBackground-11004` | `2e4a89285f23` |
| 铭牌底图 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Catalog_Season01_Lv15.png` | `NameplateBackground-11015` | `b325cc9332ef` |
| 铭牌底图 | `plugins/splatoon3/assets/splatAssets/npl/Npl_Catalog_Season01_Lv16.png` | `NameplateBackground-11016` | `1991d169994e` |
| 铭牌徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CatalogueLevel_Lv00.png` | `Badge-3102000` | `b6d3f84c6bbd` |
| 铭牌徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_CatalogueLevel_Lv01.png` | `Badge-3102001` | `a6a7a1689d5b` |
| 铭牌徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_PlayerRank_Lv00.png` | `Badge-4100800` | `9888e5ae1e7a` |
| 铭牌徽章 | `plugins/splatoon3/assets/splatAssets/badge/Badge_PlayerRank_Lv01.png` | `Badge-4100801` | `192a4086e2a3` |

## 社区资源

- [名牌称号词表](plugins/splatoon3/data/byname.json)根据 [Leanny/splat3 游戏语言文件](https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189/data/language)的 USen 与 CNzh 对齐称号前后两部分。完整匹配后才翻译，避免改写未知组合。
- plugins/splatoon3/data/weaponNames.json 对照 [stat.ink 武器目录](https://stat.ink/api/v3/weapon)与 [Leanny/splat3 语言文件](https://github.com/Leanny/splat3/tree/main/data/language) 的 USen、CNzh 武器名。每组别名最后一项为原图文件名（不含扩展名）。四种文件名差异已显式对照，包括两个双重清洁枪套装、秩序射击枪和竹筒枪甲。
- 通用主题采用 [Game-icons.net](https://game-icons.net/) 的 [Joystick](https://game-icons.net/1x1/delapouite/joystick.html)（Delapouite）、[Race car](https://game-icons.net/1x1/skoll/race-car.html) 与 [Chess knight](https://game-icons.net/1x1/skoll/chess-knight.html)（Skoll）、[Trophy](https://game-icons.net/1x1/lorc/trophy.html)（Lorc），采用 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。保留路径，调整颜色、比例、旋转、描边、阴影并配上几何背景。
- 软件操作图标来自 Lucide，数字字体为 Archivo Black。依赖许可和游戏字体版权信息分别在软件设置和《斯普拉遁 3》游戏设置提供。

## 官方对局演示

| 内容 | 发布方及出处 | Matchstamp 中的使用方式 |
| --- | --- | --- |
| 《斯普拉遁 3》鳗鲶区涂地对战，约 3 分 50 秒 | Nintendo 公式チャンネル [完整对局](https://www.youtube.com/watch?v=sdI6COLDMEo) · [香港官网](https://www.nintendo.com.hk/switch/av5ja/battle-nawabari/index.html) · [日本官网公告](https://www.nintendo.com/jp/topics/article/cfaa5449-634e-422d-b925-87a58b62bf1d) | 仅作文档对照。 |
| 美版《Splatoon 3 – Release Date Revealed》，约 3 分 50 秒 | [Nintendo of America 官方视频](https://www.youtube.com/watch?v=Rkz-PjCQjWk) · [本机使用的存档](https://archive.org/details/youtube-Rkz-PjCQjWk) | `video-lab/nawabari.webm`，1920 × 1080，60 fps，VP9 / Opus。播放器直接播放原片，仅扫描可选用本地抽帧副本。 |
| 美版《Splatoon 3 – Release Date Revealed》，约 3 分 50 秒 | Nintendo 制作，[3DJuegos México 发布的完整预告](https://www.dailymotion.com/video/x8a8vev) · [任天堂对鳗鲶区这场比赛的介绍](https://www.nintendo.com/my/news/article/2qvZKIahlH7xyuXESBlLXO) | 缺少 WebM 时兼容旧版开发样片 `video-lab/nawabari.mp4`，848 × 480，H.264 / AAC。与日版为同一场比赛，语言和片尾不同。 |
| 涂地对战短片，约 25 秒 | Nintendo [日本官网](https://www.nintendo.com/jp/switch/av5ja/index.html) · [官网短片](https://www.nintendo.com/jp/switch/av5ja/assets/images/index/movie/nawabari_pc.mp4) | 本机短片 `video-lab/nawabari-short.mp4`，996 × 560，无音轨。 |

[任天堂视频与图片分享指引](https://www.nintendo.co.jp/networkservice_guideline/en/index.html)的问答第 1 项列出直接复制宣传片或赛事录像等情况。本次未确认上述视频有随源码再分发的许可。Git 记录来源说明和代码。媒体页只展示本机文件与纯文字来源。

后续可纳入 Git 的视频应有可核对的分发依据，例如自行创作且画面、配音和音乐均有分发权的样片，或明确允许随项目复制分发的开放授权素材。记录作者、原址、许可版本、改动及署名要求。解析测试优先保留合成脚本，临时文件留在仓库外。

## 社区产品参考

[SplatLab 中文版](https://splat-lab.net/zh)、[stat.ink](https://stat.ink/) 和 [Sendou.ink](https://sendou.ink/) 的具体页面、用途及与 Matchstamp 现有功能的对应关系见[社区参考](docs/design.md#斯普拉遁-3-社区参考)。此处列出产品参考，实际使用的素材及署名见上文。

## 视频解析参考

原始录像、开发样片、抽帧及解析输出均不随项目分发。事件识别与交互参考见[视频解析说明](docs/video-analysis.md)。

- 参考 [PySceneDetect 的场景图像导出](https://www.scenedetect.com/docs/latest/cli.html#save-images)核对镜头边界的思路。当前播放器不再展示普通转场。

- Inkipedia 的[真格蛤蜊趋势图](https://cdn.wikimg.net/en/splatoonwiki/images/6/69/S3_Battle_Replay_Graph_Clam_Blitz.png)、[涂地趋势图](https://cdn.wikimg.net/en/splatoonwiki/images/4/47/S3_Battle_Replay_Graph_Turf_War.png)和[普通回放画面](https://cdn.wikimg.net/en/splatoonwiki/images/e/e8/S3_Replay_EN.jpg)用于核对全屏回放布局。[定位逻辑](plugins/splatoon3/media/replayGraph.ts)只检测画面区域特征。
- [2024 世界锦标赛](https://www.nintendo.com/jp/wcs2024/splatoon/index.html)及[真格王总决赛](https://www.nintendo.com/jp/bankara-king/grandfinal/index.html)可供了解赛事。查看[任天堂视频与图片分享指引](https://www.nintendo.co.jp/networkservice_guideline/ja/index.html)后，未确认可随软件再分发完整赛事录像。

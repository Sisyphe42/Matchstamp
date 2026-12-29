# 局刻 Matchstamp

局指一场对局，刻指值得回看的时刻，也呼应时间轴上的刻度。Match 指对局，stamp 取自 timestamp（时间戳），合起来就是给对局打上时间标记。图标中的 M 也是播放器的打点快捷键。橙色标记可以单独放到播放器时间轴上。

## 选用

| 场景 | 文件 |
| --- | --- |
| 软件侧栏、仓库头像 | matchstamp.svg |
| 中文、英文、双语组合 | lockup-zh.svg、lockup-en.svg、lockup-zh-en.svg |
| 英文字标 | wordmark.svg |
| 录像打点 | playhead.svg |
| 浏览器标签页 | favicon.svg，可随系统深浅色切换。fallback 为 favicon.ico（16、32、48 px） |
| 桌面与移动端 | app-icon.svg 或 png/ 下的 180、192、512 px 图标 |
| 效果预览 | Matchstamp-Identity.png |

标准版用在浅色背景，-inverse 为深底反白，-mono 为单色。SVG 标志与字标均已转为路径。浅底推荐 #F7F5EF，墨黑 #121214，标记橙 #FF401A。小于 24 px 时优先用 favicon 版本，组合标志周围建议至少留出半个橙色标记的宽度。

## 接入

保留原有存储键、插件接口与 MCP 工具名，确保既有档案和接入仍可使用。移动单文件版或更改文件名之前，请先从原入口备份档案。

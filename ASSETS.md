# Matchstamp 素材与许可

本仓库的原创代码和文档使用 [MIT 许可](LICENSE)。品牌标志、第三方组件、字体、游戏素材及数据集保留各自的权利和许可。发布前请核对[插件列表](README.md#插件)所链接目录中的来源与使用范围。

## Matchstamp 标志

标志取自项目提供的 `Matchstamp-Brand.zip`。基础 Mlogo 由 M 和上方的橙色标记组成。界面统一使用英文标志，用 Mlogo 替换 Matchstamp 的首字母。中文图稿只作归档，界面和发布产物不引用。[侧栏和设置](src/workspace.css)随应用配色切换深浅色版本。[播放器](src/replayPlayer.css)用独立橙色指针标出当前时间。见[标志文件与使用说明](brand/README.md)和[深浅色预览](brand/Matchstamp-Identity.png)。

## 通用界面

- [Lucide](https://lucide.dev/) 为[导航和操作](src/main.tsx)提供图标。[Archivo Black](https://fontsource.org/fonts/archivo-black)用于[数字和计分](src/themes.css)。软件设置提供随包依赖的许可文本。

- [自建游戏主题](src/community.tsx)采用 [Game-icons.net](https://game-icons.net/) 的 [Joystick](https://game-icons.net/1x1/delapouite/joystick.html)（Delapouite）、[Race car](https://game-icons.net/1x1/skoll/race-car.html) 与 [Chess knight](https://game-icons.net/1x1/skoll/chess-knight.html)（Skoll）、[Trophy](https://game-icons.net/1x1/lorc/trophy.html)（Lorc），采用 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。保留路径，调整颜色、比例、旋转、描边、阴影并配上几何背景。

## 桌面和浏览器运行时

- [Microsoft · Distribute your app and the WebView2 Runtime](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) 说明 Windows 窗口依赖的运行时与加载器。发行包包含 WebView2 SDK 的控件、加载器和许可文本，运行时由系统提供。
- [noble-hashes](https://github.com/paulmillr/noble-hashes) 提供 MIT 许可的 SHA-256 实现。局域网 HTTP 缺少原生摘要接口时沿用相同的内容校验，许可文本随页面提供。

## 公开网页版

网页将使用的图片、图标、字体和依赖许可嵌入单文件。基础版只含通用资源。预装版另按插件清单携带其声明的资源和许可。[构建检查](scripts/check-web.mjs)比对资源、连接策略和体积。个人媒体、开发扩展包和未声明的本机资源不得上传。

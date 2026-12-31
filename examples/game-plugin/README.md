# 联赛手记

这是用于自建游戏的 v2 沙箱插件。[清单](plugin.json)声明页面、权限和兼容范围。[宿主指南](../../docs/game-plugins.md)介绍如何创建自己的插件。

## 运行示例

在项目根目录安装依赖后执行以下命令。浏览器验收默认使用本机 Edge，可通过 `BROWSER_CHANNEL` 指定其他已安装的 Playwright 浏览器通道。

```powershell
npm run plugin:test
npm run plugin:preview
```

打开终端显示的预览地址，点 **切换游戏 → 添加游戏** 创建「周末联赛」。进入 **资料与设置 → 插件设置**，选择「联赛手记」。侧栏会新增「赛季战报」和「训练清单」。勾选训练任务后切回战报能看到剩余任务数。允许读取摘要后，手记一局就能从战报打开这条记录。

要确认页面使用的 SDK 版本，在浏览器开发者工具里选中「赛季战报」的 iframe，读取 `window.matchstamp.apiVersion`，示例返回 `2`。宿主顶层窗口没有这个对象。切换到其他游戏后，两项插件导航和「插件设置」都应消失。

## 页面与授权

[赛季战报](report.html)把未授权、已授权但档案为空、有比赛三种状态分开。未授权时解释读取用途，并调用 `navigate("settings.plugin")` 打开权限开关。空档案可以用 `createMatch()` 打开手记。点击比赛时把摘要中的 ID 交给 `openMatch(id)`。

[训练清单](training.html)使用原生复选框和按钮，按回车添加任务。页面数据会随订阅更新。可以在脚本开始时绑定事件，在订阅里只更新必要的节点，保留键盘焦点和未提交的输入。沙箱限制原生表单提交，可用 `type="button"` 和输入框的键盘事件处理交互。

## 打包

在项目根目录运行 `npm run plugin:pack -- examples/game-plugin`。插件包只收录清单和页面。[浏览器验收](tests/preview.ts)留在源码目录。

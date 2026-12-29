# Matchstamp 游戏插件

这里存放自建游戏的可选插件。内置《斯普拉遁 3》由宿主直接加载，`splatoon3` 是保留 ID。开发前可先查看[游戏接入方式](../docs/game-plugins.md#游戏接入方式)。

从项目根目录运行 `npm run plugin:new -- club "俱乐部手记"`。编辑 `plugins/club/plugin.json` 和相邻页面，或将自有工具生成的单文件页面放进目录，再在 `tabs` 声明入口。

```powershell
npm run plugin:verify
npm run plugin:test -- club
npm run plugin:preview
```

预览里创建自建游戏，进入 **资料与设置 → 插件设置**，选择「俱乐部手记」。新页面会出现在工作区侧栏。想先试[联赛手记示例](../examples/game-plugin/plugin.json)，运行不带 ID 的 `npm run plugin:test`。

[开发指南](../docs/game-plugins.md)列出了强制要求、[清单类型](../src/plugins/api.ts)、[编辑器 Schema](../docs/game-plugin.schema.json)和[页面 SDK](../sdk/matchreel.d.ts)。项目当前在本机验收。`npm run plugin:advice -- club` 和[可选建议](../docs/game-plugin-guidance.md)不参与发布判定。

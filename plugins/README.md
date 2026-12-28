# MatchReel 游戏插件

在项目根目录运行 `npm run plugin:new -- club "俱乐部手记"`，再编辑生成的 `plugins/club/plugin.json`。每个插件独占一个与 ID 同名的目录。构建会校验这些清单，示例放在 [examples/game-plugin](../examples/game-plugin/plugin.json)，普通构建不会自动启用它。

```powershell
npm run plugin:check
npm run plugin:test -- club
npm run plugin:preview
```

预览里创建一款自建游戏，在 **资料与设置 → 游戏设置 → 启用插件** 中选「俱乐部手记」。想先试内置示例，直接运行不带 ID 的 `npm run plugin:test`，再运行预览命令。

[开发指南](../docs/game-plugins.md)列出了设置范围、步骤目标、测试方法和数据保留规则。新建清单会关联[编辑器 Schema](../docs/game-plugin.schema.json)，命令行和应用共用[接口定义与校验](../src/plugins/api.ts)。

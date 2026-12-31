# Matchstamp 游戏插件

[插件列表](../README.md#插件) · [开发指南](../docs/game-plugins.md) · [兼容约定](../docs/compatibility.md) · [SDK v3](../sdk/v3/index.ts) · [沙箱示例](../examples/game-plugin/README.md)

## 选择插件类型

给自建游戏增加训练清单、统计或手记页面，可以在沙箱里编写 HTML、CSS 和 JavaScript。使用以下命令在仓库根目录创建一个带独立版本号的 v3 沙箱插件。

```sh
npm run plugin:new:v3 -- club "俱乐部手记"
npm run plugin:check
npm run test:compat
npm run plugin:pack -- club
```

将 `dist-plugins/` 中的 `.mspkg` 上传到 **软件设置 → 插件管理**，审查来源和权限，在自建游戏的 **插件设置** 中启用。原有 v1、v2 项目继续使用[页面 API](../sdk/matchstamp.d.ts)。需要同类脚手架时运行 `npm run plugin:new -- <id>`。

完整游戏工作区使用 SDK v3 的模块接口。模块与宿主共用运行时，能够访问页面和本地档案，只安装受信任的包。新增本机服务还需在[本机服务清单](localServices.ts)中单独审查，安装插件不会执行包里的服务器代码。代码、数据和文档的归属见[维护规则](AGENTS.md)。

## 更新插件

1. 保持 `id` 不变。新包的 `plugin.json` 必须声明 `compatibility`，覆盖已测试的软件版本范围、支持的档案版本和本机设置版本。
2. 用旧档案与已保存设置复测，包含取消、权限变更、更新失败和卸载重装。更改设置结构前先提供迁移与回滚。发布新 v3 包时提高插件 `version`。
3. 执行 `npm run plugin:verify`。页面布局、引导与图标可另用 `npm run plugin:advice` 检查。验证宿主更新行为见[本地测试与 CI](../docs/release.md#本地测试与-ci)。

## 随软件发行

[发行配置](../package.json)的 `distribution.plugins` 指定可分发模块。桌面程序只带下载清单和经过审核的服务，用户确认后安装。预装网页与离线版内嵌游戏，基础网页可单独安装。放入此目录的自定义插件不会自动进入官方发行列表。插件包和凭证均不随档案备份。

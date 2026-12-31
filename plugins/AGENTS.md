# 插件开发约定

继承[仓库规则](../AGENTS.md)。本目录每个插件以自己的 `plugin.json` 为入口。

- 插件携带自己的说明、清单、兼容声明、数据集、素材、许可、工具和特有测试。对外只发布清单、运行文件及声明需要的材料。示例同样保持独立。
- 新模块只使用 [SDK v3](../sdk/v3/index.ts)、[通用分析](../sdk/analysis.ts)与必要的[兼容接口](../sdk/compat/index.ts)。通过 `moduleServices()` 获取宿主提供的能力。禁止引用 `src/`、构建工具、宿主私有全局变量和其他插件。沙箱页面只用声明并获准的页面 API。
- 数据字典和资源只在自己的目录内互相引用。模型层解释数据，不依赖 UI 或素材。显示层组合模型与资源。生产入口不得引用测试、文档和生成工具。数据更新记录来源、版本或采集范围、许可与旧记录处理策略。
- 站点服务在插件的 `server/` 下实现，路由与仅供服务端使用的域名写入 `server/web.json`。通用入口只负责接线。新增请求先审查目的、允许来源、凭证范围与缓存。只有[本机](localServices.ts)和[站点](webServices.ts)明确选择的处理器随软件发布。下载安装包不能执行服务器代码。
- 内置和自定义插件都声明 [compatibility](../docs/compatibility.md)。更新插件先核对旧档案和本机设置。运行 `npm run plugin:verify`、`npm run test:boundaries` 和 `npm run test:compat`，再按需验证移除、重装、离线和网页基础版。

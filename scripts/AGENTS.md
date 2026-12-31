# 工具开发约定

- 通用工具只读显式输入、发行清单与 SDK。插件的数据生成、采集和导入核验脚本放到对应插件的 `tools/`。不要在打包器中维护具体游戏的名称、域名、数据表或文件特例。
- [桌面构建](desktop/package.ts)与 [Web 校验](check-web.mjs)核对产物边界。宿主安装包不能嵌入插件数据集或素材。网页按预装选择核对路由与许可。共享的文件格式和平台校验放在 [distribution](../distribution/)，运行时不引用工具。
- [启动入口](desktop/start.ts)只组装开发版。跨层验收放到 [e2e](../e2e/) 和 [tests](../tests/)。构建产物、测试数据和个人凭证不得提交或混入上传目录。
- 调整工具后运行 `npm run test:boundaries` 和相关构建。发行变更按[打包与发布](../docs/release.md)组装并复验，Windows 别忘记 Scoop。

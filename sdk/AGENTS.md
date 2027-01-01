# SDK 开发约定

- [SDK 包](package.json)独立版本和发布。改动导出入口时同步模块打包器和 [SDK 使用说明](README.md)，运行 `npm run package:sdk` 检查仓库外安装与类型。
- [SDK](v3/index.ts)只包含可独立编译的通用契约、校验、纯函数和运行时入口。宿主提供实现。禁止导入应用、插件、私有数据、打包工具或根包版本，类型引用同样遵守边界。
- [模块服务](v3/services.ts)定义注入类型。新增能力同步宿主实现、权限校验、模块打包器的公开入口和契约测试。既有私有别名只为已发布二进制保留。
- [沙箱契约](sandbox.ts)、[声明](matchstamp.d.ts)、[页面运行时](runtime.js)和宿主校验保持一致。调整清单同步 Schema、脚手架、旧版样本和[开发文档](../docs/game-plugins.md)。
- 历史读写兼容集中到 [compat](compat/) 和现有迁移器。变更版本检查先补边界测试，覆盖自定义插件、旧包、未来版本和写入保护。先运行 `npm run test:boundaries`，再运行 `npm run test:compat` 和 `npm run test:sdk`。

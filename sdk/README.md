# Matchstamp SDK

通过 GitHub Packages 的 npm 注册表获取 `@sisyphe42/matchstamp-sdk`。先将 `@sisyphe42` 作用域指向 `https://npm.pkg.github.com` 并用具有 `read:packages` 权限的账号登录。不要把凭证提交到工程。

```sh
npm install @sisyphe42/matchstamp-sdk
npm install -D @types/react@19
```

```ts
import { parseManifestV3, assertPluginCompatibility } from "@sisyphe42/matchstamp-sdk"
const manifest = parseManifestV3(input)
assertPluginCompatibility(manifest, hostVersion)
```

包根和 `/v3` 提供模块契约、清单和打包校验，`/analysis` 提供分析函数，`/compat` 提供兼容接口。模块打包时这些入口连接宿主共享实例。`/sandbox` 用于工具端解析，`/page` 仅提供页面类型，`/runtime.js` 由宿主注入沙箱。SDK 包版本独立于插件 API、档案格式及宿主版本，插件仍须声明兼容范围。

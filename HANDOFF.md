# Matchstamp · 斯普拉遁 3 SDK 化重构交接说明

## 当前发行方式

桌面版从同版本 GitHub Release 按需安装独立游戏包。运行 `npm run mcp` 可在发布前用本机包体验安装。预装网页、基础网页分别通过 `npm run build:web` 和 `npm run build:web:base` 生成。公开站点仍用预装网页，普通离线版继续断网。浏览器按站点保存手动安装的插件，档案备份不包含插件。

先运行 `npm ci` 和 `npm run test:local`。原生三端构建、下载清单、签名状态、CI 和手动发布流程以[打包与验证](docs/release.md)为准。下文保留 SDK 迁移时的历史约定。

## SDK 迁移背景

本文记录分支 `refactor/splatoon3-sdk` 的架构演进（已合入本地 `main` 提交 `15e3f76`）、关键架构边界、验证清单与发布注意事项；并行 Cloudflare Workers 部署见分支 `feat/cloudflare-workers` 与 [Cloudflare Workers 部署](docs/cloudflare-workers.md)。

## 里程碑总览

1. **里程碑 1（已提交）**
   - 设计并落盘 [SDK v3 架构 RFC](docs/architecture-sdk-rfc.md) 与 [sdk/v3/](sdk/v3/index.ts) 契约。
   - 新增 `.mspkg` 插件包格式与打包脚本 [scripts/plugin-pack.ts](scripts/plugin-pack.ts)。
   - 落地 Hash 路由 [src/host/router.ts](src/host/router.ts)（`#/g/<gameId>/p/<profileId>/<page>[/<subpath>...][?<query>]`）。
   - 落地 `VaultV2` / `ProfileV2`（`schemaVersion: 2`，无损幂等 `v1 → v2` 迁移，兼容 v1/v2 备份）。
   - 实现插件注册表、加载器、三种安装渠道（本地上传、开发目录同步、HTTPS URL 下载）、`PluginManager`、`MissingPluginView`、本机插件服务 [server/pluginServer.ts](server/pluginServer.ts) 与 2B 严格移除语义。
2. **里程碑 2（已提交）**
   - 将《斯普拉遁 3》模型、导入、社区同步、本机代理、录像解析、Cue 图标与 AI/MCP 适配器迁移到 `plugins/splatoon3/`，拆分 Node 安全的 `core.ts` 与浏览器入口 `index.ts`。
   - 宿主 MCP 输出严格逐字段投影、外部媒体引用计数保护、AI 部分适配器回退合并、视频分析缓存实例隔离与世代失效。
3. **里程碑 3（本次交付）**
   - 全部斯普拉遁 UI、CSS、轮换日程、引导课程、5 份数据表、420 张 PNG + 33 张高清 WebP 场地封面、2 份 WOFF2 字体与版权文件迁入 `plugins/splatoon3/`，删除全部 27 个过渡垫片，并同步 `main` 的 15 项新功能（100 局演示、快筛/列排序/三色得分、日程故障转移与 `/api/schedules`、场地直达记录、内置视图保护、随页讲解练习与持久存储结果弹窗）。
   - 宿主外壳、设置、引导、媒体、存储迁移（`migrate.ts`）彻底与 `plugins/splatoon3` 解耦；仅保留薄入口 [src/bootstrap.ts](src/bootstrap.ts) 与 [src/bootstrapCore.ts](src/bootstrapCore.ts)。
   - 将插件工作区 `<Surface>` 改为持久化挂载，并通过持久化 `pageSlot` Portal 与 `toolbarSlot` / `bannerSlot` / `notesSlot` 消除切页状态丢失与双重挂载问题。
   - 扩展 `HostRuntimeShared`（暴露 `env` 与 22 个宿主共享模块），实现 [scripts/build-plugin-module.ts](scripts/build-plugin-module.ts) 独立 ES 模块打包器，`npm run plugin:pack -- splatoon3` 生成可动态重装的 `dist-plugins/splatoon3-0.5.0.mspkg`。
   - 将 `sdk/v3/package.ts` 的 `base64Decode` 改为线性无递归分块解码，避免大体积插件包触发正则栈溢出。
   - 新增静态架构边界守卫 [tests/architecture-boundary.test.ts](tests/architecture-boundary.test.ts) 与卸载→重装闭环测试 [e2e/splatoon-plugin-lifecycle.mjs](e2e/splatoon-plugin-lifecycle.mjs)。

## 关键入口与约束

- `src/bootstrap.ts` / `src/bootstrapCore.ts`：唯二允许导入 `plugins/splatoon3` 的前端宿主入口，用于默认预装。
- `vite.config.ts` / `mcp/server.ts`：本机开发与预览模式下的服务端代理挂载点（公开网页版不启用）。
- `src/host/registry/builtins.ts`：纯注册表实现，不含任何具体游戏静态引用。
- `src/host/registry/loader.ts` / `src/host/registry/sharedModules.ts`：Node 安全的运行时安装器/加载器，与浏览器端共享模块注册表。
- `plugins/splatoon3/plugin.json`：清单驱动字体、图片分组数量与许可模板校验，与 `vite.config.ts`、`scripts/check-web.mjs`、`mcp/server.ts`、`.vercelignore` 同步。
- **2B 移除语义**：移除预装插件后不提供内置恢复目录或按钮，仅能通过外部 `.mspkg` 上传、开发目录同步或 HTTPS URL 重新安装；已有档案和媒体安全保留并展示 `MissingPluginView`。
- **兼容约束**：`defaultGameId` 仍为 `"splatoon3"`，兼容历史无 `Profile.game` 的档案与 v1/v2 备份；禁止在源码、脚本、注释或测试中写入 URL、标题或出处注释。

## 后续发布与操作注意事项

- `dist-plugins/` 已在 `.gitignore` 中忽略，切勿误提交构建产物。
- 网页版与 Cloudflare Workers / Vercel 部署继续使用 `npm run build:web`，`scripts/check-web.mjs` 自动核对 469 项内嵌二进制资源、三处 CSP 一致性与 25 MiB 上限。
- 向远端推送分支（`git push`）、创建 PR/Issue 或触发正式部署前，必须先取得人工明确同意。

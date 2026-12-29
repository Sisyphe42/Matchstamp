# Matchstamp 下一阶段数据导入与同步规划

基于 `@encrust` 账号 188 局 stat.ink 实测结果，系统升级 Matchstamp 的数据同步、历史补录、自动提醒、对战字段丰富化与打工模式（Salmon Run）能力，同时保持离线单文件构建零网络请求、个人密钥不出本机服务端以及既有 83 项单测与全套 E2E 零回归。

## 已确定范围

本次规划覆盖五个协同模块，按依赖顺序分阶段落地：

1. **增量同步与完整历史补录**
   - 增量同步：基于本地已入库 stat.ink 对局 ID（含跨源关联记录）构建水位集合，从第 1 页逐页拉取并在连续命中已知记录或整页已覆盖时自动早停。
   - 完整历史补录：面向公开列表（不受 `uuid-list` 500 条上限约束）提供单页指数退避重试、部分成功保留、跨批次滚动导入与按档案保存的本地续传断点（仅存公开元数据，不含密钥，续传自动回叠 1 页防删局漏读）。
2. **自动同步检查与温和新增提醒**
   - 仅在本机服务模式、非演示/非自建档案、且服务端已配置本机密钥时，以只读方式在启动与低频前台轮询（5/10/30 分钟可调）中核对 `uuid-list` 未入库数量。
   - 全程不写 IndexedDB，避免多窗口写入冲突；普通单文件构建完全剥离相关请求。
   - 检测到新局后在顶栏下方展示温和提醒条，一键直达 `stat.ink` 同步页，不改动「导入」按钮名称。
3. **对战数据丰富化**
   - 从 stat.ink v3 JSON 与 s3si.ts VS JSON 结构化提取段位（含 S+ 等级与升段战）、战力分（X / 开放 / 活动 / 祭典）、局内徽章、对战记忆代码（`replay_code`）、队伍阵营/角色/连胜，以及成员配装（头/衣/鞋主副技能）与名牌称号/皇冠。
   - 支持同源重同步与跨源合并自动回填历史记录的新增字段，保留用户笔记、标签与收藏。
   - 在单局详情弹窗紧凑展示段位/战力/徽章/回放码与队伍摘要，配装放入默认折叠区，保证 360px 窄屏无横向溢出，并支持 `Ctrl+K` 检索。
4. **打工模式接入（Salmon Run）**
   - 在 `Profile` 上以可选字段 `coops?: CoopShift[]` 独立建模，完全不混入双队对战统计，100% 兼容旧版 `ink-archive v1` 备份。
   - 扩展本机代理白名单支持 stat.ink `salmon3.json` 与 `/api/v3/salmon/uuid-list`；支持 stat.ink 打工分页同步与 s3si.ts `COOP` 本地 JSON 批量导入及批次撤销。
   - 保持 6 个顶级侧栏导航不变，在「对局记录」页内提供「对战 / 打工」轻量分段切换（默认「对战」），提供打工总览统计、筛选、班次列表与单班次 Wave/武器/Boss 详情弹窗，并在总览页有数据时展示紧凑打工近况卡。
5. **端到端验证与交接**
   - 补齐覆盖全部新能力的单元测试与 Playwright E2E，验证 `npm run build` 与 `npm run build:demo` 双构建及本机密钥隔离。

## 架构边界与安全约束

- **密钥隔离**：`.env` 中的 stat.ink 密钥仅在本机 Node 代理 `communityServer.ts` 中使用，绝不进入前端构建产物、IndexedDB、备份文件、`localStorage` 或 Git 历史。
- **备份向后兼容**：维持 `{ type: "ink-archive", version: 1, profile }` 封装不变；所有新增 `Battle`、`Player`、`Profile` 字段均在 `src/validation.ts` 的 `shape()` 中以 `maybe(...)` 注册，旧备份零迁移报错。
- **单文件离线保障**：所有自动检查和社区代理调用均受 `import.meta.env.LOCAL_SYNC && location.protocol === "http:" && isLoopback(location.host)` 守卫。
- **性能与体积控制**：结构化配装与打工数据使用紧凑键结构；打工导入写入 `profile.coops` 与 `profile.batches`，不写入 `profile.history`（避免破坏 `history` 对 `battles` 的引用约束与快照膨胀）。

## 分阶段执行与验收标准

| 阶段 | 交付内容 | 验收标准 |
| --- | --- | --- |
| Phase A 共享基础层 | `src/model.ts`、`src/validation.ts`、`communityServer.ts` | TypeScript 严格检查通过，既有 83 项单测全绿 |
| Phase B 核心同步与解析 | 增量/补录/重试/断点、自动同步只读 hook、双源丰富字段提取、`src/coopImport.ts` | 新增单测覆盖漂移、重试、部分结果、断点、丰富字段回填、打工解析与备份往返 |
| Phase C 界面集成 | `CommunityPanel`、`DataTools`、`HistoryPanel`、`Battles`/`BattleCards`、`CoopView`、`Home`、`main` | 桌面与 360px 窄屏无横向溢出，所有既有按钮名与焦点行为零回归 |
| Phase D 全面测试与构建 | 单元测试 + 全量 Playwright E2E + 普通与演示双构建 | 全部单测与 E2E 通过，离线产物零外网请求且不含密钥 |
| Phase E 收尾与交接 | 整理原子提交、更新 `README.md`、`docs/*` 与 `HANDOFF.md` | 工作区干净、无未追踪临时文件、文档与实测一致 |

## 验收结果（2026-12-24）

- **类型检查与双构建**：`npm run build`（离线单文件 `dist/index.html`，`connect-src 'none'`）与 `npm run build:demo`（`video-lab/web/index.html`，`connect-src 'self'`）通过；已核验两份产物均不包含 `.env` 中的个人密钥。
- **单元测试**：`npm test` 全部 **105 / 105** 通过（含既有 83 项与新增 22 项，覆盖增量早停、翻页漂移容忍、单页重试与部分结果断点、自动检查只读守卫、双源丰富字段提取与无损回填、打工双源解析/跨源去重/批次撤销与备份校验往返）。
- **端到端验证**：**12 组** Playwright E2E 全部通过（`nextStageSync`、`communitySync`、`import`、`batchReview`、`navigation`、`stages`、`archive`、`analysis`、`scale`、`games`、`covers`、`film`），包含 360px/380px 窄屏弹窗不溢出、自动同步新局提醒与归零、补录断点保留与续传、Ctrl+K 检索回放码与打工导入/视图/批次撤销。


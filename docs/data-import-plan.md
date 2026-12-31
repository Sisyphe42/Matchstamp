# Matchstamp 数据导入与同步维护

[来源与字段覆盖](import-coverage.md) · [社区接口](community-apis.md) · [个人战绩来源](personal-sync.md) · [旧版档案迁移](compatibility.md#数据入口)

## 分清两个入口

**以前用 Matchstamp 存下的档案**由宿主在启动时检查。相同浏览器配置和地址会自动打开，旧格式在事务内迁移。换地址或设备时，从原入口备份，在新入口选[从备份恢复](../README.md#备份与迁移)。恢复后新建档案，继续保留原档案。没有安装对应游戏时也能备份。

**外部逐局数据**由游戏插件解释。《斯普拉遁 3》从“导入”读取文件或社区站点。先核对玩家、记录类型、查重和待补字段，再确认写入当前档案。导入批次可撤销。切勿将社区账号配置、凭证文件或整份档案当作逐局文件导入。

## 《斯普拉遁 3》维护路径

| 需求 | 实现与约束 |
| --- | --- |
| 读本机文件 | [文件入口](../plugins/splatoon3/import/importFile.ts)识别外层结构，[对战](../plugins/splatoon3/import/splatnetExport.ts)和[打工](../plugins/splatoon3/import/coopImport.ts)各自转换。只有逐局详情能还原结算。 |
| 补录 stat.ink | [增量与历史同步](../plugins/splatoon3/import/communitySync.ts)分别处理对战和打工，串行翻页，保留部分结果和不含密钥的续传位置。[历史核对](../plugins/splatoon3/import/statReview.ts)不推进补录断点。 |
| 提醒新上传 | [自动检查](../plugins/splatoon3/import/autoSync.ts)仅在允许的本机个人档案使用已配置的本机密钥。核对两个近期编号列表，只提醒，不自动导入。 |
| 同步 Splashcat | [公开对战](../plugins/splatoon3/import/splashcat.ts)按用户分页，逐页核对用户名和账号。与 stat.ink 的重复对局按可验证的编号关联。 |
| 查询 Sendou | [查询适配器](../plugins/splatoon3/import/sendou.ts)展示选手与比赛信息。查询结果不会自动写入战绩。 |
| 写入档案 | [身份核对](../plugins/splatoon3/import/importIdentity.ts)与[导入逻辑](../plugins/splatoon3/import/importer.ts)区分新增、重复与补全。保留用户的手记、收藏、标签和素材关联。打工单独统计。 |

## 存储和网络

- [宿主档案](../src/storage.ts)沿用历史键。当前工作格式使用 `schemaVersion: 2`。新增字段先更新[校验和转换](../src/host/vault/migrate.ts)，保留 `ink-archive` v1 和 v2 读取能力。对局扩展字段和打工集合随备份保留。
- [本机代理](../plugins/splatoon3/server/proxy.ts)只响应允许的站点与路径。本机环境密钥不进入网页包、档案或浏览器存储。普通离线单文件禁止联网。
- 网页版由浏览器匿名读取公开战绩。Sendou 直连，stat.ink 密钥只在用户主动选择后交给同站只读函数核对上传编号。[网页凭证](../README.md#网页版社区凭证)另行加密，随档案删除，排除在备份之外。

## 回归检查

运行 `npm test` 和 `npm run test:compat`。变更逐局转换时对照[来源矩阵](import-coverage.md#选择来源)保留脱敏样本，检查重复导入、跨来源合并、撤销、刷新和备份往返。变更用户入口时运行 `npm run build` 与 `node e2e/import.mjs`。公开网页用 `npm run test:web`，本机档案迁移用 `npm run test:client`。这些流程使用隔离数据，无需真实账号或密钥。
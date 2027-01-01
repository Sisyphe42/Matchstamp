# Matchstamp 版本兼容

## 版本号和插件声明

软件、插件和档案分别发布或保存。宿主只比较与操作相关的版本号。新插件在自己的 `plugin.json` 里声明兼容范围，内置游戏、第三方模块与自定义沙箱插件共用同一套检查。

| 标识 | 谁维护 | 使用位置 |
| --- | --- | --- |
| [软件版本](../package.json) `version` | Matchstamp | 构建、安装、更新、MCP 握手。浏览器和 Node 通过 `#matchstamp-version` 读取同一来源 |
| 插件 `apiVersion` | SDK | v1、v2 走沙箱适配，v3 按 `runtime` 选择沙箱或模块。未知接口在解析时拒绝 |
| v3 插件 `version` | 插件作者 | 插件独立发版与定向更新。插件版本与软件版本可不同 |
| `compatibility.minHost`、`beforeHost` | 插件作者 | 软件最低版本包含在内。可选上限不包含在内。只写三段正式版号 |
| `compatibility.vaultVersions` | 插件作者 | 支持的宿主档案格式版本列表，按完成迁移后的 `schemaVersion` 判断 |
| `compatibility.stateVersion` | 插件作者 | 按游戏和插件保存的本机设置、授权与页面状态的格式，正整数，省略时为 1 |
| [档案格式](../sdk/v3/model.ts) `schemaVersion` | 宿主存储层 | 当前工作格式为 2。`rev` 与 `commit` 只用于识别跨窗口写入冲突 |
| 备份 `version` | 宿主导入导出 | 当前接受 `ink-archive` 版本 1、2。文件版本与软件、SDK 和浏览器存储键分别演进 |

软件和插件使用独立的发行号。一个面向宿主 1.0.x 的模块可以声明 `minHost: "1.0.0"`、`beforeHost: "1.1.0"`、`vaultVersions: [2]` 和 `stateVersion: 1`。能否运行取决于这些范围和 SDK 契约。

~~~json
{
  "compatibility": {
    "minHost": "1.0.0",
    "beforeHost": "1.1.0",
    "vaultVersions": [2],
    "stateVersion": 1
  }
}
~~~

软件版本按数字段比较，`1.0.10` 高于 `1.0.9`。`1.0.0-rc.1` 低于 `1.0.0`。没有验证硬性上限的作者可以省略 `beforeHost`。`vaultVersions` 至少包含一个不重复的正整数。尽量保持 `stateVersion` 稳定，在同一版本内添加字段时为缺失字段提供默认值。

### 在哪里检查

1. **开发与发行**　[清单类型与校验](../sdk/versions.ts)和两套编辑器 Schema 共用声明。`plugin:check` 检查仓库内的插件，`plugin:pack` 检查指定目录。缺少声明、字段拼错、上下界倒置或不支持当前软件和档案格式时退出。预装构建及发行清单执行同一检查。
2. **安装与更新**　[宿主](../src/host/registry/compatibility.ts)先检查[版本范围](../sdk/v3/compatibility.ts)，再核对各游戏中同 ID 插件保留的设置版本。在暂存和执行脚本前拒绝不兼容的候选包。定向更新不能丢失原声明。开发目录中声明变动后需要重新审查。已装旧插件没有声明时，仅按历史支持的档案 v2、本机设置 v1 和原 API 加载，审查页标出未声明。
3. **启动和使用**　重新核对安装记录、实际包与模块导出的版本声明。失败时停用出错的插件，保留包、档案和本机数据。沙箱[读写设置](../src/plugins/settings.ts)也要校验版本。软件更新面板会列出超出插件上限的名称，升级后仍由用户决定何时更换插件。
4. **数据变更**　宿主不猜测第三方自定义 JSON 的含义。已有本机设置版本与候选插件不同时先拒绝加载。要改变其含义或结构，先提供旧数据样本与显式迁移、验证、回滚，再提高 `stateVersion`。档案中的 `ext`、`collections` 属于档案备份，插件作者需为自定义记录保留旧字段读取能力，并测试往返。插件声明不能保证第三方代码的实际行为。
5. **插件升级函数**　[档案升级入口](../src/host/vault/upgrade.ts)只传入对应游戏的副本。对同一插件涉及的所有档案一起校验，拒绝更改档案 ID 或游戏归属，以及丢失或重复已有对局、集合记录、素材等 ID 的结果。失败时丢弃副本，动态更新尝试恢复旧包，预装模块只在本次启动暂停。高权限模块仍需用户信任，宿主无法撤销插件另行执行的操作。

### 从 0.5.x 更新

旧模块可能将软件版本上限设为 1.0.0 之前的版本。升级后若提示缺少插件，请从 **插件管理** 安装兼容版本，或上传作者提供的新版 `.mspkg`。保留档案和站点数据，避免直接改旧清单。安装后检查记录和素材关联，按需重新授权。预装网页随站点更新，主动移除的插件仍需用外部包重装。各插件的迁移说明见[插件列表](../README.md#插件)。

自定义插件由作者决定支持范围。作者应先用目标宿主测试旧包与已保存的本机数据，再更新声明并重新打包。沿用同一份设置时保留 `stateVersion`。v3 修改包内容后还须提高插件自身的 `version`。

## 数据入口

客户端、Scoop、网站和离线 HTML 使用同一份[启动检查](../src/host/vault/open.ts)和[保存队列](../src/storage.ts)。浏览器配置、协议、主机、端口共同限定可访问的数据。桌面版默认使用 `127.0.0.1:4175`。升级程序、改变可执行文件的位置不会改变这个地址。浏览器对本地 HTML 的存储隔离方式可能不同，迁出前请在原文件中导出备份。

| 输入 | 处理 | 失败行为 |
| --- | --- | --- |
| 从未保存 | 按当前发行版进入选择游戏或演示档案，首次编辑时保存 | 无法访问 IndexedDB 时停止启动 |
| 无版本或 `schemaVersion: 1` | 校验 v1，保留原档案、标识与修订关系，建立游戏索引，保存为 v2 | 无效引用、重复档案 ID 或找不到当前档案时停止写入 |
| v2 的本机工作格式 | 使用扁平档案，按需补齐内存中的游戏索引 | 结构异常时停止启动，不用新建档案覆盖 |
| v2 的 SDK 快照 | 校验 `gameId` 和游戏元数据，通过[投影](../src/host/vault/migrate.ts)还原工作格式，保留扩展与集合 | 拒绝混合格式和无法归属的游戏 |
| 更高或未知的本机版本 | 提示使用支持该版本的软件 | 不进入编辑器，不加载已装模块，不降级写入 |
| `ink-archive` v1 / v2 文件 | [按封装版本校验](../src/validation.ts)，确认目标后用新 ID 创建档案 | 任一文件无效则整批取消，不写入部分结果 |

浏览器沿用 `keyval-store` 的 `keyval` 表与 `inkarchive.v1` 键。键名保留历史身份，格式看顶层 `schemaVersion`。文件的 `version` 独立判定。无显式游戏的历史档案继续通过 `gameId()` 解析。未安装或已移除的插件不能阻止档案迁移，也不会被自动安装或重新授权。

IndexedDB 的数据库版本升级到 2，只为原表添加按 `schemaVersion`、`rev`、`commit` 建立的联合索引。档案和备份格式保持不变。普通保存先在写入事务中用索引查询父提交的主键，命中时省去读取完整旧档案。首次保存、缺少提交标识或未命中时仍读取原值，区分首次写入、其他窗口更新和新版档案。首次升级如被旧窗口占用，请关闭旧窗口后重试。

同一保存队列里尚未开始、前后相接的普通修改合并为一次快照写入。每次修改仍检查父提交和已删除档案的副本。需要独立保存确认的操作单独提交。只有事务完成后才通知保存成功。写入的快照大小仍随记录增长，安装包和媒体原件不会随每次档案保存重写。

## 事务与恢复

1. 先在同一个 IndexedDB 读写事务内读取并判定格式。转换时为每个档案生成可恢复的旧格式 JSON，增加 `rev` 并更换 `commit`，同时保存副本和新值。转换前不调用游戏插件的档案升级钩子。
2. 任何校验、空间或写入错误都会中止事务。另一个窗口会看到提交后的同一份数据。普通保存再次核对版本、修订号和父提交。保留 `Profile.id` 和素材 ID，避免改变文件句柄关联。当前格式重新打开不会重复生成副本或增加修订号。
3. 副本按 `inkarchive.v1.before-migration.<档案 ID>` 分开保存。每份只含该档案及其所属游戏信息，与常规档案备份一样含私人记录。插件安装记录、插件本机设置、凭证、浏览器授权、媒体文件和模型配置不进入副本。手动删除副本只清除此键。删除档案或游戏时在同一事务清理对应副本。
4. 无法直接访问原站点时，按[备份与迁移](../README.md#备份与迁移)选择旧文件。软件不会扫描磁盘或读取其他浏览器的数据库。同一次选择中内容完全相同的备份只导入一次，再次主动恢复可创建独立档案。

## 维护和验收

- **修改软件或插件**　先运行 `npm run test:compat`。提升软件版本至某个插件的上界时，先验证该插件在新旧软件中的行为。确认支持后再修改声明并更新插件版本。清单格式有变动时，同步类型、解析器、[Schema 生成器](../scripts/plugin-schema.ts)、[示例](../examples/game-plugin/plugin.json)和两套脚手架，执行 `npm run plugin:schema` 与 `npm run plugin:verify`。
- **修改档案**　破坏旧读写语义时，增加新的 `schemaVersion` 和逐版转换，保留历史读取分支。测试旧档案到新档案、二次打开、备份恢复、未来版本拒写、异常回滚。保留[固定的 0.1.0 样本](../tests/fixtures/vault-0.1.0.json)，样本取自仓库提交 `3dad2d3` 的合成对局并固定了标识与时间。新格式单独增加样本，避免用当前生成器覆盖历史证据。
- **发布前**　`npm run build:app` 后可分别运行 `npm run migration:test`、`npm run plugin:update:test` 和 `npm run update:test`。Windows 另跑 `npm run scoop:test`。全量验证用 `npm run test:local`。已发布且缺少未来版本保护的旧程序无法补上此检查，回退前先备份，并避免同时运行不同版本。

[CI](../.github/workflows/ci.yml) 的 Linux 任务运行全套单元测试、SDK 和网页验收。Windows x64 和两种 macOS 架构分别运行 `test:compat`、实际客户端迁移与升级。检查包括[版本边界和自定义插件](../tests/compatibility.test.ts)、[旧档案与未来版本](../tests/vault-migration.test.ts)、[SDK 转换](../tests/vault-v2.test.ts)、双窗口冲突、空间不足、旧插件、无效更新与失败恢复。Windows 用临时 Scoop 根目录检查同源旧档案。[发布工作流](../.github/workflows/release.yml)复用同一 CI，任一必需任务失败都会停止发布。

## 参考

- [MDN · Same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy) 说明协议、主机和端口决定浏览器存储隔离。因此保留原本机地址，跨来源迁移由用户选择文件。
- [MDN · IDBTransaction](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction) 说明读写事务的提交和中止。将旧副本、新档案和修订号写在一个事务中，避免升级失败后只保存半份结果。
- [MDN · IDBObjectStore.createIndex](https://developer.mozilla.org/en-US/docs/Web/API/IDBObjectStore/createIndex) 说明联合键的定义方式。用数据库维护的索引跟踪所有写入，含旧客户端写入，避免另存一份可能过时的修订信息。
- [MDN · IDBIndex.getKey](https://developer.mozilla.org/en-US/docs/Web/API/IDBIndex/getKey) 说明按索引查主键的行为。用它核对父提交可避免把完整旧快照复制到页面。
- [MDN · IDBOpenDBRequest blocked event](https://developer.mozilla.org/en-US/docs/Web/API/IDBOpenDBRequest/blocked_event) 说明其他连接阻止数据库升级时的事件。遇到阻塞时提示关闭旧窗口，避免加载页一直等待。

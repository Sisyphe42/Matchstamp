# 开发 Matchstamp 游戏插件

[公开网页版](vercel.md)只预装发行清单中的模块，不扫描本机开发目录。开发时使用本机页面或插件预览命令，已安装的插件与个人档案备份分开管理。

新建带独立版本号的沙箱插件可从 `npm run plugin:new:v3` 开始。SDK v2 也支持在自建游戏的侧栏添加多个页面。页面可自行编写 HTML、CSS 和 JavaScript，或使用其他工具生成单文件页面。可以只做一个记分板，也可以把训练清单、战报、设置和实操入门连成一套工具。只需要手记默认值或引导的插件可继续使用 v1。

- [清单类型与校验](../sdk/sandbox.ts)、[编辑器 Schema](game-plugin.schema.json)和[页面 API 类型](../sdk/matchstamp.d.ts)定义接口。
- 本文「强制要求」说明 Matchstamp 会拒绝什么、在哪里拒绝。[可选设计建议](game-plugin-guidance.md)和[沙箱示例](../examples/game-plugin/README.md)可按需选用。

## 游戏接入方式

[发行清单](../package.json)选定的模块在预装网页、普通离线版和开发预览中随页面加载。桌面客户端单独分发游戏包，首次使用时可以选择下载、上传或自建游戏。内置插件和第三方插件共用侧栏、Hash 路由、随页讲解和引导组件。v1/v2 沙箱插件通过适配器接入，按清单与 `window.matchstamp` 使用授权能力。

[内置 AI 复盘](builtin-ai.md)由宿主管理，适用于自建游戏。启用插件或授权读取摘要不会连接模型，也不会向插件开放模型凭证、复盘资料或生成接口。用户可以在宿主的对局、媒体详情或「复盘」页选择资料并确认保存。

内置游戏、自建游戏和外部助手共用宿主的档案保存、媒体关联和[分析函数](../sdk/analysis.ts)。插件通过有权限的页面上下文获取摘要，不能直接打开宿主数据库。需要让助手查看或写入当前档案时，按[本机 MCP 指南](runtime-mcp.md)单独授权。启用插件不会授予 MCP 权限。授权了窗口操作的助手可查看当前插件已启用的页面入口，并用 `matchstamp_open` 打开对应的侧栏页，仍由宿主校验清单和页面数据权限。

| 开发目标 | 从哪里开始 | 可以做什么 |
|---|---|---|
| 维护完整游戏模块 | [模块契约](../sdk/v3/index.ts)和[目录约定](../plugins/AGENTS.md) | 实现工作区、数据解释和专属交互。运行 `npm run plugin:pack -- <id>` 生成独立包。 |
| 改进所有自建游戏的基础体验 | [通用页面与手记](../src/Generic.tsx) | 修改未启用插件时也能使用的记录、分析和复盘功能。 |
| 为自建游戏提供可选功能 | [示例清单](../examples/game-plugin/plugin.json)和[页面 SDK](../sdk/matchstamp.d.ts) | 声明独立侧栏页、总览入口、偏好和入门步骤。在隔离页面内自定布局与交互。 |

例如，战报页可用授权后的 `context.records` 计算胜率，用 `matchstamp.openMatch(id)` 打开当前自建游戏的手记。它不能读取其他游戏的记录或凭证。`matchstamp.navigate("analysis")` 只负责切到当前游戏的分析页，不会授予该页的数据访问权。

Matchstamp 入门由宿主维护，游戏入门由当前模块提供。沙箱插件入门由 [compileSteps()](../sdk/sandbox.ts) 将清单里的 `guide.steps` 转成步骤，再交给[同一套引导组件](../src/Onboarding.tsx)。`tab.<id>` 定位侧栏按钮，页内操作由插件脚本处理。

## 运行示例

在项目根目录安装依赖后执行以下命令。浏览器验收默认使用本机 Edge，可通过 `BROWSER_CHANNEL` 指定其他已安装的 Playwright 浏览器通道。

```powershell
npm run plugin:test
npm run plugin:preview
```

按[示例说明](../examples/game-plugin/README.md)在预览页创建自建游戏并启用插件。切换到未绑定插件的游戏后，专属导航、偏好和引导应一同消失。

检查沙箱 SDK 版本时，在浏览器开发者工具选中插件页的 iframe，读取 `window.matchstamp.apiVersion`。宿主顶层窗口没有这个对象。

## 创建和验证

```powershell
npm run plugin:new -- club "俱乐部手记"
npm run plugin:verify
npm run plugin:advice -- club
npm run plugin:test -- club
npm run plugin:preview
```

| 命令 | 用途 |
|---|---|
| `plugin:new -- <id> [名称]` | 在 `plugins/<id>/` 生成清单和示例页面。已有同名目录会退出并保留原文件。 |
| `plugin:new:v3 -- <id> [名称]` | 生成带独立版本号、兼容声明和页面入口的 v3 沙箱插件。用 `plugin:pack` 打包后从插件管理导入。 |
| `test:compat` | 同时检查软件版本、插件声明、旧格式档案迁移与包格式。 |
| `plugin:check` | 校验全部清单、页面入口、示例和 Schema 同步情况。错误带有文件路径和字段位置。 |
| `plugin:verify` | 一次完成 `plugin:check` 和所有项目插件的离线浏览器验收。项目未安装插件时跑示例。 |
| `plugin:test [-- <id>]` | 测试指定插件，省略 ID 测示例。构建写到 `test-results/plugin-preview`，独立于普通版和演示版。 |
| `plugin:preview` | 用本机 4174 端口展示最后一次测试构建。重测后刷新页面。可在宿主的「软件设置」开启 MCP，验证外部助手打开插件页。 |
| `plugin:advice [-- <id>]` | 对合法插件给出可选建议。省略 ID 查看示例。 |
| `plugin:schema` | 清单结构或字段约束改变后，重新生成编辑器使用的 JSON Schema。 |

这里的预览命令用于源码中的沙箱插件，示例目录独立。独立发布请运行 `npm run plugin:pack -- <id>`。桌面发行清单和两种网页的打包范围见[发行配置](../package.json)。新增或修改清单、页面后，请重启 `npm run dev` 或重新构建。每款自建游戏一次启用一个插件，可添加多个页面。未启用该插件的游戏都不会加载这些页面。

## 强制要求

[CI](../.github/workflows/ci.yml) 运行清单、SDK、迁移和升级测试。`npm run test:compat` 和 `npm run plugin:verify` 可在本地复验。

| 执行位置 | 失败条件与处理 |
|---|---|
| `plugin:check`、`plugin:pack` 和发行清单 | 每个新编写或重新打包的插件都要声明 `compatibility`。内置与自定义插件使用相同字段，缺失、拼写错误、范围无效或与当前版本不符时退出。 |
| 插件安装、更新和重载 | 在加载脚本前校验 API、软件、档案和本机设置版本。无法兼容时保留旧包与数据。模块导出的兼容声明必须与包清单相符，否则停止挂载。 |
| `plugin:check`、`dev`、`build`、`build:demo` | 发现无效清单、冲突的页面、无效引导路径或入口文件错误时退出。构建会读取每个项目插件。`plugin:check` 另外检查示例和生成的 Schema。 |
| `plugin:test`、`plugin:verify` | 桌面或窄屏的页面加载出错、页面为空、出现横向溢出、发起外部请求、焦点或引导步骤不符合预期时验收失败。浏览器验收需要本机主动运行。 |
| Matchstamp 运行时 | 在受限的独立页面里执行插件。只接受当前页面的消息，拒绝越权访问、未经声明的目的地和无效状态写入。页面报错时提供重试和返回插件设置的入口。 |

### 清单与入口

清单文件固定为 `plugins/<id>/plugin.json`。以下清单提供一页训练清单和一个个人默认值。配套页面见下方「页面 API」中的 HTML 片段。把它保存到同目录的 `training.html` 即可试用。

```json
{
  "$schema": "../../docs/game-plugin.schema.json",
  "apiVersion": 2,
  "id": "club",
  "name": "俱乐部手记",
  "permissions": ["state:write"],
  "tabs": [
    {
      "id": "training",
      "label": "训练清单",
      "icon": "target",
      "hint": "安排训练任务，逐项记录进度。",
      "entry": "training.html",
      "showOnHome": true
    }
  ],
  "settings": [
    {
      "scope": "profile",
      "field": "weapon",
      "label": "惯用位置",
      "hint": "给当前档案的新对局预填场上位置。",
      "options": ["前锋", "中场", "后卫"]
    }
  ]
}
```

- 必填 `apiVersion`、`id`、`name`。`tabs`、`settings`、`guide` 至少提供一项有效内容。可选 `$schema` 指向仓库中的 Schema。未知字段会报错。
- 插件 ID 与目录名相同。插件、页面、偏好键和步骤 ID 使用小写字母开头，允许小写字母、数字和分隔单词的单个连字符。宿主保留 `app`、`generic`、[旧档案默认标识](../sdk/compat/games.ts)、`prototype`、`constructor`。显示文字为首尾不带空白的非空单行文本。
- `tabs` 按声明顺序插到「资料与设置」之前。每页必填 `id`、`label`、`icon`、`hint` 和 `entry`。页面 ID、导航名在本插件和内置工作区间不得冲突。`hint` 用于随页讲解。可选 `showOnHome: true` 增加总览快捷入口。
- `icon` 支持 `activity`、`calendar`、`chart`、`clipboard`、`flag`、`grid`、`map`、`notebook`、`puzzle`、`target`、`timer`、`trophy`、`users`。
- `entry` 是同目录的非空 UTF-8 普通文件，名称采用上述 ID 格式加 `.html`。不接受目录、路径跳转或符号链接。多个页面可共用同一文件，通过 `context.tab` 区分。页面可内联样式和脚本，资源随文件打包。

### 设置与权限

插件选项统一放在 **插件设置**。`scope: "profile"` 在「当前档案」分组，`scope: "game"` 在「游戏共用」分组。`app` 作用域不可用。启用与停用按游戏生效，读取授权按档案生效。

| 清单字段 | 接口约定 |
|---|---|
| `settings` | 控件包含 `scope`、`field`、`label`、`hint`、`options`。支持模式 `mode`、场地 `stage` 和角色 `weapon`，各出现一次以内。Matchstamp 自动加「不预填」，只为新手记预填，已有空字段照常保留。 |
| `preferences` | 需要声明页面。每项有唯一 `key`、`label`、`hint`、`scope`、`type`、`default`。`toggle` 用布尔值，`text` 用单行字符串，`select` 还需 `options` 且默认值属于其中。所有选项数组必须非空且无重复。 |
| `permissions` | 需要声明页面。只接受 `records:read` 和 `state:write`，不得重复。可全部省略。 |
| `records:read` | 允许用户在当前档案打开「允许读取对局摘要」。初始关闭。授权前 `records` 为 `null`，授权后空档案为 `[]`。关闭后不再提供摘要，已经保存的页面数据可另行清除。 |
| `state:write` | 每个游戏、插件、档案拥有一份独立 JSON 状态，各页面共享。单份序列化后的 UTF-8 上限为 64 KiB。写 `null` 清空。 |

### 页面 API

Matchstamp 1.0 起在页面脚本执行前注入全局对象 `matchstamp`。新页面使用 `window.matchstamp` 时将 `minHost` 设为 `1.0.0` 或更高。旧页面仍可通过原来的全局对象调用同一套 API，已有数据与权限规则保持不变。下例可直接保存为 `training.html`。读写状态需要在清单中声明 `state:write`。

```html
<button id="done" type="button">完成一次训练</button>
<output id="total" aria-live="polite"></output>
<script>
  let total = 0;
  matchstamp.subscribe(({ state }) => {
    total = state?.total ?? 0;
    document.querySelector("#total").textContent = "已完成 " + total + " 次";
  });
  document.querySelector("#done").onclick = () => {
    matchstamp.saveState({ total: total + 1 });
  };
</script>
```

| 方法 | 行为 |
|---|---|
| `matchstamp.subscribe(render)` | 首次收到上下文和后续变化时调用 `render(context)`。返回取消订阅的函数。`matchstamp.apiVersion` 为 2。 |
| `matchstamp.navigate(destination)` | 跳转到 `home`、`battles`、`analysis`、`media`、`notes`、`settings`、`settings.plugin` 或本插件声明的 `tab.<id>`。 |
| `matchstamp.createMatch()` | 打开真实手记表单，用户确认保存后才会写入档案。 |
| `matchstamp.openMatch(id)` | 只允许打开当前已授权摘要中的对局。 |
| `matchstamp.saveState(value)` | 保存一份 JSON 值，替换上一份状态。无权限或超过上限会抛出错误。成功写入后的界面通过订阅更新。 |

`context` 包含 `tab`、`practice`、`theme`、`reducedMotion`、`preferences`、`defaults`、`records`、`summary`、`canSave` 和 `state`。每条摘要只含 `id`、`time`、`duration`、`result`、`mode`、`stage`、`weapon`、`ours`、`theirs`，可选字段见[类型声明](../sdk/matchstamp.d.ts)。插件拿不到标题、笔记、标签、素材、凭据或其他档案。

`summary` 与 `records` 使用同一项授权。未授权时两者均为 `null`。授权后 `summary` 提供当前自建游戏档案的全部记录数、胜负与未定局数、胜率、已知时长的记录数和累计秒数。空档案和没有已知胜负时 `rate` 为 `null`。页面内的筛选不会改变整份档案的统计。在构建插件时可引入[公共分析函数](../sdk/analysis.ts)，对筛选后的记录重新运行 `summary(rows)`。`aggregate` 按指标分别保留纳入和排除的记录，`grouped` 负责分组，`dateKey` 按浏览器的本地日期归类。

页面以 `sandbox="allow-scripts"` 运行。导航、打开对局和新建手记需要用户操作。宿主开启随页讲解或弹窗时暂停页面指令。引导中使用临时数据，插件页只供查看，不能通过页面指令跳出引导。Matchstamp 不提供联网接口、直接操作宿主 DOM、读写浏览器档案库或原生表单提交能力。离线验收不代替发布前的代码审查，只打包可信的页面。

### 实操入门

`guide` 包含入口标题 `title`、介绍 `summary` 和 `steps`。每步填写唯一 `id`、`chapter`、`target`、`title` 和 `text`。章节连续排列。从总览开始，至少一个操作步骤，最后一步为 `finish`。Matchstamp 只定位已注册控件。

| target | 何时进入下一步 |
|---|---|
| `nav.home`、`nav.battles`、`nav.analysis`、`nav.media`、`nav.notes` | 点击总览、对局、分析、媒体或复盘导航 |
| `tab.<id>` | 点击已声明的侧栏页面，例如 `tab.report` |
| `nav.settings` | 点击资料与设置，默认进入档案资料 |
| `settings.game`、`settings.profile`、`settings.plugin` | 在设置内点击游戏设置、档案资料或插件设置 |
| `default.mode`、`default.stage`、`default.weapon` | 在插件设置选择清单声明的有效默认值 |
| `manual` | 在总览点击「手记一局」，下一步必须为 `title` |
| `title` | 输入非空标题并保存到临时档案，回到总览 |
| `finish` | 点击完成返回原入口，或退出练习后打开真实手记表单 |

打开手记后先完成表单再导航。恢复和跳步只重开对应界面。提示层跟随当前页面或顶层弹窗，遮罩覆盖整个视口。暂停后从插件设置继续。

### 界面语言

模块插件可自行管理语言偏好。在内容、工具栏或设置的稳定容器上用 `lang` 标记当前语言，切换时同步更新属性。侧栏标题、入门课程、档案统计等共享界面的文案应在读取时按当前语言生成。宿主观察工作区的语言变化并就地更新这些内容，不读取插件的私有存储键。软件语言独立生效，切换时保留当前路由、输入和用户数据。

### 升级和存储

针对 Matchstamp 1.0.x 开发时，可对照[发行插件声明](compatibility.md#版本号和插件声明)。从 0.5.x 迁移的自定义插件请先验证已有档案能打开、设置可继续读写、权限未扩大，再提高支持上限。

内置与自定义插件都在自己的 `plugin.json` 里写[版本声明](compatibility.md#版本号和插件声明)。默认脚手架和 v3 脚手架都会填写当前软件与档案版本。`minHost` 是可运行的最早正式版，可选 `beforeHost` 是首个不支持的版本。`vaultVersions` 是可读写的档案格式。`stateVersion` 只标记该插件本机数据的含义。修改插件发布号不会自动改变设置格式。

修改页面排版时保留原声明。若新字段需要旧宿主没有的 API，提高 `minHost`。若要把已保存的偏好改成不兼容的结构，先为旧值提供读取或迁移办法，再考虑提高 `stateVersion`。直接提高该值会阻止已有设置的用户安装新版。旧包未声明时仅按档案 v2、设置 v1 加载。

`npm run test:web` 会在[基础网页版](../e2e/web-base.mjs)创建自建游戏，安装 v2 沙箱并保存一项训练任务。随后用同 ID 的 v3 包尝试替换。设置版本不兼容时应在审查前拒绝，兼容时应在重新加载后保留原任务和勾选状态。

v1 清单可保留原有 `settings` 和 `guide`。Matchstamp 按旧的作用域验证步骤，再为旧教程自动补上打开插件设置的操作。升级到 v2 后，默认值步骤的前置路径改为 `nav.settings`、`settings.plugin`，然后依次选择所需字段。保留插件 ID 和原步骤 ID 即可沿用有效进度。

[本机存储](../src/plugins/settings.ts)分别保存启用选择、设置、权限和页面数据。停用、换插件或临时移除文件时保留设置。清单删掉的选项不会继续预填。用户可单独清除当前档案的页面数据。删除档案会清除个人选项、授权和页面数据，删除游戏会清除该游戏的插件绑定和保存值。档案备份保留已保存的对局字段，插件本机数据需要在新设备上重新设置。

引导进度按插件 ID 与游戏 ID 保存在当前浏览器，升级后沿用已有进度。Matchstamp 给步骤 ID 加 `plugin-` 前缀。已删除的步骤会回到起点。

## SDK v3 模块插件与 `.mspkg` 安装

SDK v3（[sdk/v3/](../sdk/v3/index.ts)）提供面向完整游戏功能的进程内模块接口（`runtime: "module"`），同时通过适配器兼容 v1/v2 沙箱 `iframe` 插件：

- [v3 清单](game-plugin-v3.schema.json)使用 `apiVersion: 3`，声明插件自身 `version`、`runtime`、`entry` 与 `compatibility`，支持 `tabs`、`network` 和 `assets`。`npm run plugin:new:v3 -- club-v3` 创建可直接打包的沙箱示例。
- **工作区与持久化挂载**：模块插件通过 `workspace.surface` 挂载到宿主持久层，利用 `pageSlot`、`toolbarSlot`、`bannerSlot`、`notesSlot` 渲染内容并保留跨页弹窗与状态；通过 `GameWorkspaceBridge` 与宿主导航、搜索、引导和设置协作。
- **共享运行时**　模块经 [SDK v3](../sdk/v3/index.ts) 的 `moduleServices()` 访问已声明的宿主能力。公开入口为 `sdk/v3`、`sdk/analysis` 和 `sdk/compat`。禁止导入 `src/`、跨插件读取数据或使用宿主私有全局变量。宿主与打包器复用同一份 React 和 SDK。
- **独立打包**：执行 `npm run plugin:pack -- <pluginIdOrDir>`。对于提供 `index.ts`/`index.tsx` 的 v3 模块插件，[build-plugin-module.ts](../scripts/build-plugin-module.ts) 将源码与内联图片/字体 CSS 编译为自包含 ES 模块，在 `mount()` 注入样式与许可文本、在卸载时按挂载令牌清理，并生成 `.mspkg` 与 `.SHA256SUMS.txt`（限制：压缩 ≤ 32 MiB，解压 ≤ 64 MiB，文件数 ≤ 1024）。
- **三个外部安装渠道**：在 **资料与设置 → 软件设置 → 插件管理** 中支持本地上传 `.mspkg`、开发目录同步（含变更监测与权限变更重审）以及 HTTPS URL 下载（离线版禁用下载）。Matchstamp 自动检查路径、大小、入口、各文件 SHA-256、清单及兼容范围。上传或从网址取得的包只有与内置清单中的整包摘要、大小和模块信息完全相符，才显示清单匹配。模块来源无法核实时需要用户单独授权。开发目录同步首次安装也要授权。监测期间会比较目录、插件 ID、接口、运行模式、兼容范围、权限、直连路径、代理路由和凭证用途。即使域名不变，修改代理的目标路径或凭证类型也需要重新确认。
- **预装移除**　移除后隐藏专属页面并保留原档案、记录和素材关联。预装版不提供内置恢复按钮，可从上述外部渠道重装。桌面版的列表提供独立发行包，每次重装都需要用户确认。

### 两种网页版

默认用 `npm run build:web` 构建 `dist-web/index.html`，Vercel 与 Cloudflare 继续使用这一入口。构建脚本只将发行清单所选模块、素材和许可编入页面，浏览器无需为预装包再写一份 IndexedDB。清除站点数据后重新打开可使用预装功能，已丢失的个人档案仍需从备份恢复。

软件发行只附带无预装插件的 `web.zip`。用 `npm run build:web:base` 单独生成 `dist-web-base/index.html`，适合只用自建游戏或自行安装插件的站点。可将两份 HTML 分别作为各自站点的 `index.html`，建议使用不同域名或子域名。仅更换同一站点的路径不会隔离浏览器存储。基础版仍按公开网页的权限和存储策略运行。

两种网页的插件安装均不需要额外后端。手动安装的插件按浏览器和站点保存，受可用空间和站点数据清理影响。需要同站服务的插件应另行声明路由并接入站点。运行 `npm run build:plugins` 及基础网页构建后，`node e2e/web-base.mjs` 用只提供 HTML 的隔离站点验证安装与移除。

### 桌面版插件列表

游戏界面从包中按需加载。本机只读服务由维护者在[审核清单](../plugins/localServices.ts)单独注册，只有发行配置选中且当前已加载的插件可以启用关联服务。安装包、网络链接和开发目录都不能给本机进程添加新的服务器代码。

[发行配置](../package.json)中的 `distribution.plugins` 指定可下载的游戏。运行 `npm run build:plugins` 生成独立的 `.mspkg` 和摘要。桌面构建从同一份包提取 ID、名称、插件版本、文件名、大小与 SHA-256。浏览器首次打开时无需联网获取列表，点击下载后才向本机服务提交 ID。联网首装和更新优先选择独立发布的最高兼容正式版，缺少兼容独立版时按[历史附件规则](release.md#独立发布插件)检查已发布的插件包。软件构建时记录的版本和摘要只用于本机镜像。列表与“已安装”分开，进入 **资料与设置 → 软件设置 → 插件管理** 可以随时查看。

本机服务和客户端分别核对包大小和摘要。安装页区分已核对的正式发行包、与软件内置清单一致的包和只能核对内部完整性的包。前两类查看权限、域名和来源后点 **确认安装** 即可。**校验详情** 中可查看完整摘要。包内摘要只能证明文件和清单相符，无法证明发布者身份或代码安全。自称内置、名称或 ID 相同都无法获得清单匹配标记。模块可访问应用和本地档案，沙箱插件按声明和用户授权运行。只有确认后才导入模块代码。挂载前核对模块导出的权限、联网域名、代理路由和凭证用途，声明与插件包不符时停止挂载。重新加载时还会对照安装记录检查整包摘要、标识、版本、运行模式、兼容范围、权限和联网声明。包保存在当前桌面窗口或浏览器对应来源的 IndexedDB 中，卸载时删除，不进入档案备份。换端口、换浏览器或清理站点数据后需重新安装。仅加载随应用审核过的本机网络适配器，下载的模块不会作为 Node.js 代码执行。

源码命令 `npm run mcp` 从本次生成的 `dist-plugins` 读取发行包。测试打包程序时可传 `--plugin-dir <绝对路径>` 使用本机包目录，仍按客户端内置的清单逐项核对，缺包时不会回退联网。运行 `npm run build:app` 后用 `npm run client:test` 实测安装、持久化、移除、重新安装和无插件自建游戏。

### 检查插件更新

从 **资料与设置 → 软件设置 → 插件管理** 操作已安装的插件。启动、打开列表和升级软件都不会自动下载或运行新版。

| 原安装方式 | 更新方式 |
| --- | --- |
| 在线预装版 | 在 **关于 Matchstamp** 中检查当前站点。已移除的预装插件和被手动安装包替代的预装插件不会单独提示站点更新。 |
| 桌面发行版 | 点 **检查更新**，核对已安装版本和[独立发布的兼容版本](release.md#独立发布插件)。有新版时先展示版本和体积，点 **下载并审查** 后才取包。 |
| 网址 | 点 **检查更新** 从原地址重新取包。仅保留来源和路径，查询参数及片段不保存。需要临时签名、地址已变或使用固定版本链接时，请重新填写新链接。 |
| SDK v3 本地文件 | 点 **选择新版** 选择同 ID 的 `.mspkg`。离线使用时也可选文件。 |
| 开发目录 | 继续使用目录同步和变更监测。更换同一插件的安装来源后停止原有监测。 |
| 旧版沙箱 | v1、v2 没有独立版本号，仍可通过 **上传插件包** 手动替换。 |

定向更新只接受相同 ID、相同运行模式且版本更高的正式版。同版本换包、降级和切换运行模式会停止更新。确需切回旧版时可使用通用上传入口，重新核对要替换的插件。第三方插件即使与发行插件同名同 ID，也不会自动转向官方来源。

审查页列出新版权限和联网域名并标出新增项。无法核对来源的模块级插件必须重新勾选信任。确认前不运行新版。若已安装的包在其他窗口发生变化，本次更新会停止。更新保留安装时间、档案、媒体和插件已保存的数据，成功后撤销各档案曾授予该插件的数据读取权限。模块启动或保存失败时尝试恢复旧包。第三方代码可自行修改数据，恢复插件文件不能撤回其已执行的操作。

### 路由与存储

工作区使用 `#/g/<gameId>/p/<profileId>/<page>[/<subpath>...][?<query>]`。本机工作格式保留扁平档案。SDK 快照使用 `ProfileV2.gameId` 与游戏索引。两者均为 `schemaVersion: 2`，通过[启动检查与投影](compatibility.md#数据入口)区分。支持导入 v1 和 v2 备份。

### 参考

- [GitHub REST API · Release assets](https://docs.github.com/en/rest/releases/assets) 说明发行附件可直接返回内容或重定向。为支持官方附件且避免开放任意跳转，清单下载只允许一次指向指定 GitHub 资源域的 HTTPS 跳转，手动填写的 URL 仍禁止重定向。

## 维护 SDK

清单适合声明宿主需要识别的入口、字段和权限。页面内的图表、筛选或交互通常只需改插件自身。确实需要宿主提供新数据或操作时，先定义所需的最少字段、授权范围和拒绝后的行为，再按[仓库约定](../AGENTS.md)更新涉及的接口。

| 改动 | 同步位置 | 本地验证 |
|---|---|---|
| 清单字段或权限 | [类型与解析](../sdk/sandbox.ts)、[Schema 生成器](../scripts/plugin-schema.ts)、[脚手架示例](../examples/game-plugin/plugin.json) | 运行 `npm run plugin:schema`，检查生成差异，再运行 `npm run plugin:check`。 |
| 页面上下文或命令 | [公开类型](../sdk/matchstamp.d.ts)、[页面运行时](../sdk/runtime.js)、[宿主消息处理](../src/plugins/PluginPage.tsx)、[授权与参数校验](../src/plugins/bridge.ts) | 用 [SDK 测试](../tests/plugins.test.ts)覆盖允许和拒绝两条路径，按需更新[示例交互测试](../examples/game-plugin/tests/preview.ts)。 |
| 侧栏或引导目标 | [步骤编译](../sdk/sandbox.ts)、[页面切换与恢复](../src/main.tsx)、[随页讲解](../src/PageHelp.tsx)、[插件验收](../e2e/test-plugin.ts) | 核对桌面与窄屏、键盘焦点、暂停和续练。切换到内置游戏后，插件入口应消失。 |

运行 `npm test` 和 `npm run plugin:verify`。项目已有插件时，额外运行 `npm run plugin:test` 可单独验收仓库示例。若改动影响宿主共用界面，再按[开发和验证](../README.md#开发和验证)构建并复测游戏切换、设置和内置引导。

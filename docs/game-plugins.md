# 开发回场游戏插件

游戏插件 API v1 让自建游戏拥有自己的手记默认值和实操入门。开发者提供 JSON 清单，回场负责渲染控件、保存偏好、定位目标和隔离练习。插件随项目构建。清单没有脚本执行、网络请求、导入数据或读取其他档案的接口。

## 先试一次

在项目根目录安装依赖后运行以下命令。浏览器测试默认使用本机 Edge。可用环境变量 `BROWSER_CHANNEL` 指定已安装的 Playwright 浏览器通道。

```powershell
npm run plugin:check
npm run plugin:test
npm run plugin:preview
```

打开终端输出的预览地址。点 **切换游戏 → 添加游戏**，创建「周末联赛」。进入 **资料与设置 → 游戏设置 → 启用插件**，选择「联赛手记」。点击「联赛手记入门」可以在临时档案里练习。

也可以直接在 **游戏设置** 选常用赛制、在 **档案资料** 选惯用位置，再打开 **手记一局**。创建另一个档案后，赛制会保留，位置留空。这个例子展示了如何区分游戏和档案偏好。

## 创建自己的插件

```powershell
npm run plugin:new -- club "俱乐部手记"
npm run plugin:check
npm run plugin:test -- club
npm run plugin:preview
```

| 命令 | 读取与写入 |
|---|---|
| `plugin:new -- <id> [名称]` | 从[联赛手记示例](../examples/game-plugin/plugin.json)生成 `plugins/<id>/plugin.json`。同名目录已存在时退出，保留原内容。 |
| `plugin:check` | 核对编辑器 Schema 与接口，校验示例和项目中的全部插件，报告清单路径、字段或出错的步骤下标。 |
| `plugin:schema` | 宿主开发者修改接口后，用此命令重新生成 [JSON Schema](game-plugin.schema.json)。一般插件开发无需运行。 |
| `plugin:test [-- <id>]` | 不传 ID 时测试示例。传入 ID 时测试已创建的插件。在临时浏览器档案里离线操作，单独构建到 `test-results/plugin-preview/index.html`。 |
| `plugin:preview` | 在本机 4174 端口展示上一次测试构建。切换测试对象后需要刷新预览页面。 |
| `npm run dev`、`npm run build`、`npm run build:demo` | 读取项目的 `plugins/` 目录。新增、删除或修改清单后重启开发服务或重新构建。 |

提交时只带上实际需要分发的清单。项目没有插件时，普通自建游戏保持原有通用界面。安装多个插件后每款游戏可以选一个，默认不启用。插件在本机启用后才会显示相应的设置和教程。

## 最小清单

下面的插件只给个人档案增加角色默认值。完整例子还包含游戏偏好和跨页面引导。

```json
{
  "$schema": "../../docs/game-plugin.schema.json",
  "apiVersion": 1,
  "id": "club",
  "name": "俱乐部手记",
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

以 [GamePlugin 类型和清单校验](../src/plugins/api.ts)为准。顶层只允许 `$schema`、`apiVersion`、`id`、`name`、`settings`、`guide`。版本固定为数字 1。设置与引导至少提供一项，可以仅提供引导。

脚手架自动填写可选的 `$schema`，指向仓库中的 [JSON Schema](game-plugin.schema.json)。支持 JSON Schema 的编辑器可据此补全字段、选项类型和引导目标。字段冲突、章节连续性和跨页面的先后顺序由 `plugin:check` 校验。

- `id` 与目录名相同，用小写字母开头，可包含小写字母、数字和分隔单词的单个连字符。宿主保留 `app`、`generic`、`splatoon3`、`prototype` 和对象原型的键名。发布后尽量保持 ID 不变，显示名可改。
- `name` 是启用列表中的名称。显示文字为非空单行文本，首尾不带空格。
- `settings` 是控件数组。每个控件都需要 `scope`、`field`、`label`、`hint` 和非空的 `options` 字符串数组。选项不能重复。回场自动添加「不预填」。`hint` 同时用于行内说明、随页讲解和读屏描述。
- `field` 支持 `mode`（模式）、`stage`（地图或场地）、`weapon`（角色或配置）。一个字段在整个插件中只能声明一次。默认值只在打开新手记时填入，用户仍可覆盖。编辑已有记录时保留原值，包括空值。

## 设置显示在哪里

| 入口 | 范围 | 适合放置的内容 |
|---|---|---|
| 档案资料 | `profile` | 个人角色、个人常用场地。换档案后使用各自的值。 |
| 游戏设置 | `game` | 同一游戏的所有档案共用的赛制、场地。插件选择和游戏入门也在这里。 |
| 软件设置 | 宿主管理 | 回场入门、全局外观、导航、动态效果、存储总量和通用署名。清单传入 `app` 会校验失败。 |

内置《斯普拉遁 3》由回场直接管理。它的 stat.ink 检查、补录断点、对战和打工导入、专属教程、素材及许可均留在该游戏下。插件不能接替内置游戏，也不能通过名称匹配自动绑定。

## 编写实操入门

`guide` 包含入口标题 `title`、简短介绍 `summary` 和 `steps` 数组。每一步都需填写稳定的 `id`、章节名 `chapter`、目标 `target`、标题 `title` 和操作说明 `text`。步骤 ID 使用与插件 ID 相同的字符格式，整条路线内唯一。同一章节的步骤连续排列。

练习从 **总览** 开始。目标用下表中的名称，宿主将目标转换为实际控件，自动检查步骤顺序。步骤里不接受 CSS 选择器、脚本或自定义跳转。最后一步固定为 `finish`，之前至少有一个操作步骤。

| target | 从哪里操作 | 何时进入下一步 |
|---|---|---|
| `nav.home`、`nav.battles`、`nav.analysis`、`nav.media`、`nav.notes` | 未打开手记表单的任意工作区 | 点击总览、对局、分析、媒体或复盘导航 |
| `nav.settings` | 未打开手记表单的任意工作区 | 点击资料与设置，默认进入档案资料 |
| `settings.game`、`settings.profile` | 资料与设置 | 点击游戏设置或档案资料 |
| `default.mode`、`default.stage`、`default.weapon` | 清单声明该字段的设置子页 | 用户选中一个有效值。打开下拉框或选「不预填」均不推进 |
| `manual` | 总览 | 点击「手记一局」，下一步必须是 `title` |
| `title` | 手记表单 | 输入非空标题并保存到练习档案，回到总览 |
| `finish` | 任意工作区，手记表单已关闭 | 点击完成返回原入口，或退出练习后打开真实手记表单 |

例如，讲解个人位置和共用赛制时，先用 `nav.settings`、`default.weapon` 操作档案，再用 `settings.game`、`default.mode` 操作游戏。接上 `nav.home`、`manual`、`title` 和 `finish` 即可练习保存。参见[完整清单](../examples/game-plugin/plugin.json)。

引导复用回场的光标、键盘、触控和步骤目录。提示层跟随当前页面或顶层弹窗，遮罩覆盖整个视口。从回场入门直接进入插件入门时，会重新建立临时档案。用户按 Esc 暂停后，可以从游戏设置继续。恢复和跳步只重开对应界面，已退出的练习数据不会重放。文案要允许用户直接从中间步骤进入。

## 存储和升级

- [本机数据](../src/storage.ts)按游戏 ID、插件 ID 和档案 ID 隔离。插件选择与默认值只保存在当前浏览器。改游戏名称或封面不会换绑。切换、停用或暂时移走插件后，已有偏好保留，缺失的插件不提供控件和引导。
- [偏好读取](../src/plugins/settings.ts)只使用当前清单仍支持的选项。删除选项后，旧默认值不会再填入新对局。已保存的对局字段照常随档案备份。插件选择和默认值不写入档案备份，恢复到同一游戏的新档案会沿用本机的游戏级偏好。
- 练习只写临时数据。插件进度按 `matchreel-onboarding:plugin:<插件 ID>:<游戏 ID>` 单独保存，步骤名由宿主加上 `plugin-` 前缀。调整顺序时保留步骤 ID，已删除的步骤会回到起点。回场和内置游戏沿用原来的进度键。

## 验收和排错

先运行 `npm run plugin:check`。出现「无法操作」时，从上一条导航开始检查目标所在子页及字段范围。引导选项改名后要一起核对说明文字。若找不到启用列表，确认清单在项目的 `plugins/<id>/` 下，重启开发服务，进入自建游戏的游戏设置。

运行 `npm run plugin:test -- club`，验证桌面和窄屏布局、切换档案、默认值、随页讲解、暂停继续以及停用插件。修改宿主时再运行 `npm test`、`npm run build`、`node e2e/settings.mjs` 与 `node e2e/onboarding.mjs`，核对软件设置、原有两套引导和未启用插件的游戏。

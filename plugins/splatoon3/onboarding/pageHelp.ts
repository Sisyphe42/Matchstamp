import type { HelpRule } from "../../../sdk/v3";

export const splatoon3PageIntros: Record<string, string> = {
  rotations:
    "从上到下按本地时间看比赛和打工日程。点场地看统计，再点「去对局」查看该场地的记录。",
};

export const splatoon3ActiveControls: string[] = [
  ".battleView button",
  ".battleColumns summary",
  ".scopeTools button[aria-expanded]",
];

export const splatoon3HelpDescriptions: [string, string, string][] = [
  [
    ".rotationMap",
    "场地数据",
    "查看当前档案在这张地图上各规则的胜率或通关率。展开有记录的规则就能回看原局。",
  ],
  [
    ".stageFoot button",
    "查看同场地记录",
    "前往对局列表并按这张场地筛选。对战显示全部记录，打工显示公开班次。公开排班不会写入战绩。",
  ],
  [
    ".rotationSource",
    "排班更新时间",
    "联网时每小时更新，括号里是当前使用的本地时区偏移。过期缓存只供查阅，不能确认哪些比赛正在进行。",
  ],
  [
    ".rotationFilters",
    "切换日程类型",
    "在「对战」与「打工」排班间切换。活动比赛在对战的模式筛选里查看。",
  ],
  [
    ".rotationTools select[aria-label=日程模式]",
    "筛选日程模式",
    "按一般、蛮颓、X、活动、祭典或打工类型筛选时间轴。",
  ],
  [".rotationJump", "快速跳转时段", "直接定位到指定时段或活动卡片。"],
  [
    ".eventSchedule,.eventTimes",
    "活动比赛时间轴",
    "同一活动共用规则与场地，时间轴标出当前场次、空档与下一场。",
  ],
  [
    ".rotationSupply,.shiftKit,.rotationKing",
    "配发武器与头目",
    "查看本班次配发武器、随机武器标记和已公布的头目鲑鱼。",
  ],
  [
    ".rotationExport",
    "导出排班",
    "保存当前公开排班 JSON，供普通离线版在日程页读取。",
  ],
  [
    "[data-guide=period]",
    "时间范围",
    "最近活跃日会定位到有记录的最后一天。选择全部日期可以扩大样本。",
  ],
  [
    ".scopeTools select[aria-label=样本范围]",
    "样本范围",
    "常规模式统计一般比赛、蛮颓挑战、蛮颓开放和 X 比赛。要找没有计入统计的记录，去「对局」选「全部记录」。",
  ],
  [
    ".durationChip",
    "调整局时范围",
    "下拉框里的秒数向前、向后各算一次。选「精确」只保留相同局时，点左边的 × 撤掉这一项。",
  ],
  [
    ".filters .filterRow",
    "组合筛选",
    "同一行选多项，满足其中一项即可。不同行要同时满足。再点已选项会取消，退出讲解后可以试试。",
  ],
  [
    ".filters input[type=date]",
    "起止日期",
    "起止两天都包含在范围内。只填一边也可以。自选日期会替代原来的时间范围。",
  ],
  [
    ".scopeBar > .row > .chip,.drillBar > .chip",
    "已选条件",
    "点击带 × 的条件可单独移除，其他条件会保留。点列表内相同内容不会取消已选条件。",
  ],
  [
    ".scopeTools button[title=保存视图],.scopeTools select[aria-label=我的视图]",
    "保存筛选视图",
    "点书签保存当前范围、日期和筛选条件。选「我的视图」恢复，使用已有的自定义名称可更新条件。内置视图有锁标记。",
  ],
  [
    ".scopeViews button[title=删除视图],.scopeViews button[title=内置视图不能删除]",
    "删除筛选视图",
    "选中自定义视图后，点垃圾桶并确认删除。内置视图已锁定。删除视图会保留当前筛选和对局记录。",
  ],
  [
    ".scopeTools button[title=撤销筛选]",
    "撤销筛选",
    "回到上一次调整之前的筛选条件，保留原有的对局数据。",
  ],
  [
    ".scopeReadout",
    "当前范围",
    "前一个数字是匹配当前条件的局数，后一个是档案的对战总数。重置可清除筛选。",
  ],
  [
    ".drillBar",
    "从统计查看原局",
    "当前列表来自选中的统计项。点字段可以在其中继续筛选，返回后可继续查看原图表。",
  ],
  [
    ".scopeTools,.filters",
    "筛选条件",
    "打开面板可多选场地、武器和徽章，也能搜标题、日期与笔记。同一项内任选其一，不同项之间同时满足。",
  ],
  [
    ".battleView",
    "对局视图",
    "卡片突出场地和结算，表格便于逐列比较。可以在讲解中切换，已有筛选和勾选会保留。",
  ],
  [
    ".battleColumns .orderOptions button,.battleColumns",
    "显示列与排序",
    "单击列名切换显示，长按后拖动调换列的位置。键盘可按 Alt 加左右方向键换位。对局顺序由表头控制。",
  ],
  [
    ".battleTable thead button",
    "表头排序",
    "点击列头按该项排序，再点反转方向。按住 Shift 点击另一列，前一列相同时再按这一列排序。",
  ],
  [
    ".battleTable th.btCheckCol,.bcToolbar label",
    "全选此页",
    "只勾选或取消当前页的对局。已选条数显示在批量操作栏，翻页后仍可继续选。",
  ],
  [
    ".bcCheck,.battleTable td.btCheckCol",
    "选择对局",
    "勾选后可以批量收藏、加标签、分配场次、导出或分组比较。勾选只改变选择范围。",
  ],
  [
    ".bcFav,.btFavCol",
    "收藏对局",
    "星标会把这一局加入收藏。用「仅收藏」筛选，或在复盘页回看。再点一次可取消。",
  ],
  [
    ".bcToolbar",
    "卡片排序",
    "选择排序字段，再切换升降序。在表格中设置的多列排序也适用于卡片，改选字段会替换原来的排序。",
  ],
  [
    ".battlePages",
    "翻页",
    "每页最多 50 局。这里显示当前页在全部筛选结果中的位置。",
  ],
  [
    ".battleCard,.btOpenBtn",
    "对局详情",
    "点卡片空白处、箭头或表格里的「查看」打开结算、配装、笔记和素材。点场地、武器等字段会追加筛选。",
  ],
  [
    ".battleTableWrap",
    "对战表格",
    "点单元格里的内容追加条件，双击行内空白处查看详情。紧凑模式下可悬停图标查看全称。",
  ],
  [
    ".coopGradeBadge",
    "当前打工评价",
    "优先显示最近一次平时打工的评价，不随场地筛选改变。进度条到 99 点填满，传说仍显示实际点数。",
  ],
  [
    ".coopBoardHead .btn",
    "导入打工记录",
    "选择打工记录文件后，先核对档案与新增、重复的场次，确认后才写入。",
  ],
  [
    ".coopStageCard",
    "场地表现",
    "横条表示结果已知场次的通关率，金鲑鱼卵旁是场均交付量。点卡片筛选场地，再点一次取消，其他场地仍可比较。",
  ],
  [
    ".coopRules",
    "打工规则",
    "按平时打工、大型跑或团队打工竞赛筛选，也可以单看随机配发或熊先生印章武器的班次。",
  ],
  [
    ".coopOutcomes",
    "打工结果",
    "按通关、失败或出现头目鲑鱼筛选。出现过头目也包括未成功击退的场次。",
  ],
  [
    ".coopFilters",
    "筛选打工",
    "规则、结果、场地和仅收藏可以组合。还可以搜武器、头目、玩家或笔记。重置会清除当前条件。",
  ],
  [
    ".coopFav",
    "收藏打工",
    "把这场打工标上星号。在「仅收藏」或「复盘」中可快速找到它。",
  ],
  [
    ".coopWeaponRack",
    "我的逐波武器",
    "图标从左到右对应本人在各波使用的武器，空槽表示这一波没有武器记录。点开详情还可以核对队友的武器。",
  ],
  [
    ".coopRowGrade",
    "打工后的评价",
    "这里显示该场打工结算后的评价和点数。箭头表示与打工前相比的变化方向。",
  ],
  [
    ".coopRowEggPod",
    "全队交付",
    "上行是全队交付的金鲑鱼卵，下行是鲑鱼卵。打开详情可看各波配额和个人贡献。",
  ],
  [
    ".coopRowHazard",
    "本场危险度",
    "危险度反映这一场的难度。结合每一波的潮位、配额和特殊事件回看失败原因。",
  ],
  [
    ".coopCard",
    "打工概况",
    "查看通关、金鲑鱼卵和打工点数。逐波配额与个人表现可以从打工详情核对。",
  ],
  [
    ".coopRowOpen",
    "逐波复盘",
    "打开这一场打工，逐波检查交付量与配额，再核对潮位、特殊事件、队员和配发武器。失败标记里的 W 表示未通过的波次。",
  ],
  [
    ".ia-grid td",
    "交叉比较",
    "行表示地图或模式，列表示规则。点指标查计算口径，点局数查对局列表。",
  ],
];

export const splatoon3HelpRules: HelpRule[] = splatoon3HelpDescriptions.map(
  ([selector, title, body], i) => ({
    id: `splatoon3-help-${i}`,
    scene: "home",
    selector,
    title,
    body,
    order: i,
  }),
);

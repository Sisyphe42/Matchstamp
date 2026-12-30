export type Guide = "app" | "splatoon3" | `plugin:${string}:${string}`;
export type Scene =
  | "home"
  | "games"
  | "profiles"
  | "editor"
  | "search"
  | "media"
  | "bookmark"
  | "highlights"
  | "reel"
  | "notes"
  | "settings"
  | "game-settings"
  | "plugin-settings"
  | `tab:${string}`
  | "preferences"
  | "battle"
  | "player"
  | "analysis"
  | "matrix"
  | "drill"
  | "rotations"
  | "stage-card"
  | "rotations-coop"
  | "battles"
  | "cards"
  | "coop"
  | "failed"
  | "shift"
  | "crew"
  | "import"
  | "review";
export type Lesson = {
  id: string;
  chapter: string;
  scene: Scene;
  target: string;
  title: string;
  text: string;
  action?:
    | "write"
    | "search"
    | "scrub"
    | "read"
    | "help"
    | "period"
    | "select"
    | "loss"
    | "players"
    | "gear"
    | "matrix"
    | "stage"
    | "stage-card"
    | "rotation-mode"
    | "wave"
    | "shift"
    | "finish";
  next?: string;
};

export const titles = { app: "Matchstamp 入门", splatoon3: "斯普拉遁 3 入门" };
const nav = (name: string) => '[data-guide="nav-' + name + '"]';

export const appCourse: Lesson[] = [
  {
    id: "games",
    chapter: "游戏与档案",
    scene: "home",
    target: ".gameButton",
    title: "先打开游戏库",
    text: "点击当前游戏。接下来用临时档案走一遍记录和复盘，退出时会回到你的工作区。",
  },
  {
    id: "choose",
    chapter: "游戏与档案",
    scene: "games",
    target: '.loadGame[aria-pressed="true"]',
    title: "认准当前游戏",
    text: "每张封面对应一款游戏。平时可在旁边添加游戏，现在点选中的封面返回。",
  },
  {
    id: "profiles",
    chapter: "游戏与档案",
    scene: "home",
    target: ".profile, .compactSwitch",
    title: "找到档案开关",
    text: "点这里查看这款游戏的本地档案。多个账号可以分开记录，互不混入统计。",
  },
  {
    id: "profile",
    chapter: "游戏与档案",
    scene: "profiles",
    target: '[data-guide="active-profile"]',
    title: "进入练习档案",
    text: "每个档案单独保存战绩、素材和笔记。点带勾的练习档案继续。",
  },
  {
    id: "page-help",
    chapter: "游戏与档案",
    scene: "home",
    target: ".pageHelpToggle",
    action: "help",
    title: "试试随页讲解",
    text: "点「随页讲解」或按 ? 开启。悬停、按 Tab 或轻触控件查看说明。按 Esc 或点「退出讲解」继续练习。",
  },
  {
    id: "edit",
    chapter: "记录与搜索",
    scene: "home",
    target: '[data-guide="manual"]',
    title: "手记第一局",
    text: "没拿到完整战绩时，也可以先记下印象最深的一局。打开「手记一局」。",
  },
  {
    id: "title",
    chapter: "记录与搜索",
    scene: "editor",
    target: '[data-guide="match-title"]',
    action: "write",
    next: "保存对局",
    title: "给这局起个名字",
    text: "在标题栏写几个字，比如「最后的推进」。只填标题就能保存，缺失的比分可以以后再补。",
  },
  {
    id: "search",
    chapter: "记录与搜索",
    scene: "home",
    target: ".toolbar .search",
    title: "找回刚才的记录",
    text: "点搜索按钮，或用 Ctrl + K 打开搜索。对局、高光、书签和素材都能在这里找。",
  },
  {
    id: "query",
    chapter: "记录与搜索",
    scene: "search",
    target: "[data-search-input]",
    action: "search",
    next: "查看媒体",
    title: "试一次关键词搜索",
    text: "输入刚才标题的一部分，或试试「推进」。看到匹配结果后继续。",
  },
  {
    id: "media",
    chapter: "媒体与书签",
    scene: "home",
    target: nav("media"),
    title: "去媒体库",
    text: "点「媒体」。平时可以打开本地录像、截图或记录回放码。这里已备好练习时间轴。",
  },
  {
    id: "scrub",
    chapter: "媒体与书签",
    scene: "media",
    target: ".guidePlayback",
    action: "scrub",
    title: "拖到想回看的时刻",
    text: "拖动下方进度条，或用左右方向键跳过 5 秒。试着选一个关键时刻。",
  },
  {
    id: "mark",
    chapter: "媒体与书签",
    scene: "media",
    target: '[data-guide="mark"]',
    title: "留下一个书签",
    text: "点击「添加书签」或按 M。播放录像时也可以这样暂停并记录当前时间。",
  },
  {
    id: "mark-title",
    chapter: "媒体与书签",
    scene: "bookmark",
    target: '[data-guide="mark-title"]',
    action: "write",
    next: "保存标记",
    title: "写下下次要看什么",
    text: "给书签写个标题，比如「这里要等队友」。保存后去复盘页找它。",
  },
  {
    id: "notes",
    chapter: "媒体与书签",
    scene: "media",
    target: nav("notes"),
    title: "从复盘页回看",
    text: "点击「复盘」。收藏的对局、写过的笔记和不同素材的书签都在这一页。",
  },
  {
    id: "jump",
    chapter: "媒体与书签",
    scene: "notes",
    target: '[data-guide="bookmark"]',
    title: "点书签，回到对应时间",
    text: "选择高亮的书签。播放器会打开关联素材，跳到标记的时刻。",
  },
  {
    id: "return",
    chapter: "媒体与书签",
    scene: "media",
    target: ".guidePlayback",
    action: "read",
    next: "继续",
    title: "核对跳转时间",
    text: "看看进度条上的位置和时间。以后打开原录像，就能从标记处继续看。",
  },
  {
    id: "highlights",
    chapter: "高光与集锦",
    scene: "media",
    target: '[data-guide="highlights"]',
    title: "打开高光片段",
    text: "点「高光片段」。录像解析线索和刚才的书签会自动汇成待确认推荐。",
  },
  {
    id: "accept-highlight",
    chapter: "高光与集锦",
    scene: "highlights",
    target: '[data-guide="accept-highlight"]',
    title: "确认收录一条高光",
    text: "核对名称和区间，点「确认收录」。收录后可写片段手记、收藏或单独导出。",
  },
  {
    id: "add-reel",
    chapter: "高光与集锦",
    scene: "reel",
    target: '[data-guide="toggle-reel"]',
    title: "把片段加入集锦",
    text: "点「加入集锦」。之后可在「集锦」里调整顺序、连播试听并导出成片。",
  },
  {
    id: "settings",
    chapter: "备份与偏好",
    scene: "media",
    target: nav("settings"),
    title: "保护自己的记录",
    text: "点击「资料与设置」，找到当前档案的备份入口。",
  },
  {
    id: "backup",
    chapter: "备份与偏好",
    scene: "settings",
    target: '[data-guide="backup"]',
    action: "read",
    next: "知道了",
    title: "换设备前先备份",
    text: "这里可以导出当前档案，包含私人笔记、高光和已保存的 AI 建议。原录像要另存，练习时不会下载文件。",
  },
  {
    id: "prefs",
    chapter: "备份与偏好",
    scene: "settings",
    target: '[data-guide="preferences"]',
    title: "打开软件设置",
    text: "点击「软件设置」。这里管理跨游戏外观、侧栏、动效和本机运行选项，也能重看 Matchstamp 入门。",
  },
  {
    id: "app-end",
    chapter: "备份与偏好",
    scene: "preferences",
    target: '[data-guide="courses"]',
    action: "finish",
    title: "开始自己的第一次复盘",
    text: "这里可以重看或续学。退出后练习内容会清空，你原来的档案会保留。",
  },
];

export const gameCourse: Lesson[] = [
  {
    id: "period",
    chapter: "总览与对战",
    scene: "home",
    target: '[data-guide="period"]',
    action: "period",
    title: "把范围改成全部日期",
    text: "用临时档案练习，从总览开始。打开时间范围，选择「全部日期」，看看统计样本怎样变化。",
  },
  {
    id: "loss",
    chapter: "总览与对战",
    scene: "home",
    target: ".hero .timeline",
    action: "loss",
    title: "找出一场败局",
    text: "把光标移到不同格子，观察地图和武器，再点一格「负」。键盘用左右键预览，回车打开。",
  },
  {
    id: "roster",
    chapter: "总览与对战",
    scene: "battle",
    target: ".battleDetailBody .rosterTeamBlock .roster",
    action: "players",
    title: "对照队友的战绩",
    text: "移到一位选手上，对照击倒、助攻与倒下次数。点选手名字或整行打开配装。",
  },
  {
    id: "gear",
    chapter: "总览与对战",
    scene: "player",
    target:
      ".playerCardDialog .pcGearGrid, .playerCardDialog .pcWeaponShowcase",
    action: "gear",
    next: "回到结算",
    title: "看看主、副技能",
    text: "把光标移到装备或技能上。大图标是主技能，小图标是副技能，下方还有词条统计。",
  },
  {
    id: "close-match",
    chapter: "总览与对战",
    scene: "battle",
    target: "dialog.sheet .sheetTitle button",
    title: "回到总览",
    text: "关闭结算。接下来从整段战绩里，找出在哪些地图上需要多练习。",
  },
  {
    id: "analysis",
    chapter: "分析与地图",
    scene: "home",
    target: nav("analysis"),
    title: "从对局走到分析",
    text: "点击「分析」。这里可以按时间、队列、地图和武器比较同一批样本。",
  },
  {
    id: "trend",
    chapter: "分析与地图",
    scene: "analysis",
    target: '[data-guide="daily"]',
    title: "试试按日汇总",
    text: "点「按日」，把逐局曲线改成每天一个点。小样本的起伏更大，记得一起看局数。",
  },
  {
    id: "matrix",
    chapter: "分析与地图",
    scene: "analysis",
    target: '[data-guide="matrix"]',
    title: "切换到地图矩阵",
    text: "点「地图矩阵」。每行是一张地图，每列对应一个规则。",
  },
  {
    id: "bucket",
    chapter: "分析与地图",
    scene: "matrix",
    target: ".ia-grid tbody",
    action: "matrix",
    title: "挑一张地图查原局",
    text: "悬停查看样本量，点地图名或局数。数字下的对局列表可以帮你核实一次异常胜率。",
  },
  {
    id: "back-analysis",
    chapter: "分析与地图",
    scene: "drill",
    target: ".drillBar button",
    title: "带着上下文返回",
    text: "这里只列出刚才选中的对局。点「返回分析」，回到同一个地图矩阵。",
  },
  {
    id: "rotations",
    chapter: "日程与场地",
    scene: "matrix",
    target: nav("rotations"),
    title: "查看比赛和打工日程",
    text: "点击「日程」。这里按本地时间从上到下排列排班，公开日程不会写入个人战绩。",
  },
  {
    id: "rotation-stage",
    chapter: "日程与场地",
    scene: "rotations",
    target:
      '.rotationTimeline > li:first-child .rotationSlot[data-group="bankara_challenge"] .rotationStages',
    action: "stage",
    title: "点场地查各规则胜率",
    text: "移到场地卡片上查看名称，点任意一张地图打开「场地数据」。",
  },
  {
    id: "stage-card",
    chapter: "日程与场地",
    scene: "stage-card",
    target: ".stageCard",
    action: "stage-card",
    next: "回到日程",
    title: "对照各规则胜率与原局",
    text: "移到各规则查看当前档案的胜率，点有记录的行还能展开逐局明细。看完点「回到日程」。",
  },
  {
    id: "rotation-mode",
    chapter: "日程与场地",
    scene: "rotations",
    target: '[data-guide="rotation-mode"]',
    action: "rotation-mode",
    title: "单独查看活动比赛",
    text: "打开模式筛选，选择「活动比赛」。同一活动的多个场次会合在一张时间轴卡片里。",
  },
  {
    id: "rotation-coop",
    chapter: "日程与场地",
    scene: "rotations",
    target: '[data-guide="rotation-coop"]',
    title: "切换查看打工日程",
    text: "点「打工」，查看各班次的场地、配发武器和已公布的头目鲑鱼。",
  },
  {
    id: "battles",
    chapter: "对局与打工",
    scene: "rotations-coop",
    target: nav("battles"),
    title: "切到完整对局库",
    text: "点「对局」。这里可以单独查对战记录，也能切换到打工。",
  },
  {
    id: "cards",
    chapter: "对局与打工",
    scene: "battles",
    target: '[data-guide="cards"]',
    title: "把表格换成卡片",
    text: "点击「卡片」，按场景和武器辨认每一局。做批量选择时也可以切回表格。",
  },
  {
    id: "coop",
    chapter: "对局与打工",
    scene: "cards",
    target: '[data-guide="coop"]',
    title: "打开打工记录",
    text: "点击「打工」。对战和打工使用不同的筛选条件和统计口径。",
  },
  {
    id: "failed",
    chapter: "对局与打工",
    scene: "coop",
    target: '[data-guide="failed"]',
    title: "只看没通关的班次",
    text: "在结果筛选里点击「失败」，留意列表和记录数的变化。",
  },
  {
    id: "shift",
    chapter: "对局与打工",
    scene: "failed",
    target: ".coopList .coopRowOpen",
    action: "shift",
    title: "找出失守的一波",
    text: "打开高亮的失败记录。接下来核对每一波的潮位、交付量与目标配额。",
  },
  {
    id: "wave",
    chapter: "逐波复盘",
    scene: "shift",
    target: ".coopWaveTable tbody",
    action: "wave",
    title: "哪一波没交够金卵？",
    text: "移到每一波上看交付量和配额，选中未达到配额的那一行。",
  },
  {
    id: "crew",
    chapter: "逐波复盘",
    scene: "shift",
    target: ".coopCrewTable",
    action: "players",
    title: "再看成员表现",
    text: "比较交付、救援和被救助次数。点一位队员，看看各波拿到了什么武器。",
  },
  {
    id: "kit",
    chapter: "逐波复盘",
    scene: "crew",
    target: ".playerCardDialog .coopWeapons, .playerCardDialog .coopGear",
    action: "gear",
    next: "回到打工",
    title: "核对每波的武器",
    text: "移动到武器上，按波次核对分工。继续往下看，还能找到特殊武器和个人表现。",
  },
  {
    id: "close-shift",
    chapter: "逐波复盘",
    scene: "shift",
    target: "dialog.sheet .sheetTitle button",
    title: "回到打工列表",
    text: "关闭详情。下一步会用两条示例对战记录练习导入和查重。",
  },
  {
    id: "import",
    chapter: "导入与查重",
    scene: "coop",
    target: '[data-guide="import"]',
    title: "打开战绩导入",
    text: "点工具栏里的「导入」。对战和打工需要分批导入，这次只练习对战。",
  },
  {
    id: "sample",
    chapter: "导入与查重",
    scene: "import",
    target: ".dt-drop",
    title: "预览示例文件",
    text: "点文件区读取两条练习记录。这里不会打开你的文件或连接战绩账号。",
  },
  {
    id: "duplicates",
    chapter: "导入与查重",
    scene: "review",
    target: '[data-guide="repeat"]',
    title: "检查重复记录",
    text: "预检默认显示有变化的记录。点击「重复」，查找已经在档案里的那一局。",
  },
  {
    id: "confirm",
    chapter: "导入与查重",
    scene: "review",
    target: ".dt-save .primary",
    title: "确认只写入一局",
    text: "核对底部的写入条数。重复记录会自动跳过，疑似同局要另外核对。点「确认导入」完成练习。",
  },
  {
    id: "game-end",
    chapter: "导入与查重",
    scene: "home",
    target: '[data-guide="import"]',
    action: "finish",
    title: "接下来，记录自己的对局",
    text: "练习数据会清空。首次导入可核对本人名牌，选择下方入口会先退出练习并切到个人档案。",
  },
];

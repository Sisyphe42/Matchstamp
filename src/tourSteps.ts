export type Guide = "app" | string;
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

export const titles = { app: "Matchstamp 入门" };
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


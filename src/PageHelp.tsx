import { useLayoutEffect, useRef, useState } from "react";
import { CircleHelp, MousePointer2, X } from "lucide-react";
import { workspacePages as pages, type WorkspacePage as Page } from "./pages";
import { battleTopic } from "./battleHelp";
import { placeCoach } from "./tourPosition";
import { targetBox, viewport } from "./tourTargets";
import "./pageHelp.css";

const intro: Record<Page, string> = {
  home: "先选时间和样本范围，再从逐局结果回看当天表现。",
  battles: "这里按局保存记录。打开详情可以看结算、记笔记和关联录像。",
  rotations: "从上到下按本地时间看比赛和打工日程。点场地看统计，再点「去对局」查看该场地的记录。",
  analysis: "先确定样本范围，再按日期、地图或武器比较。点局数可以回看原局。",
  media: "把本机素材和对局放在一起，用时间轴和书签标出关键片段。",
  notes: "集中回看收藏、笔记和书签。点一条记录可以回到对应对局或素材。",
  settings:
    "档案资料管理个人记录，游戏设置只管当前游戏，软件设置在所有游戏中生效。",
};
const descriptions: [string, string, string][] = [
  [
    ".rotationMap",
    "场地数据",
    "查看当前档案在这张地图上各规则的胜率或通关率。展开有记录的规则就能回看原局。",
  ],
  [
    ".stageFoot button",
    "查看同场地记录",
    "进入对局页并选中该场地。对战会显示全部日期的记录，打工会打开对应的公开打工列表。",
  ],
  [
    ".rotationSource",
    "排班更新时间",
    "联网时自动更新排班，缓存一小时。这里显示更新时间和缓存状态，过期内容仅供查阅。",
  ],
  [
    ".rtExpand",
    "设置额外权限",
    "只开放这次复盘需要的内容。要添加新素材，先选择素材目录与关联和允许写入，再单独开启添加新素材。",
  ],
  [
    ".hl-switch,.hl-original",
    "查看高光片段",
    "解析录像或打书签后，逐条核对建议。收录的片段可以写手记、整理成集锦和导出。",
  ],
  [
    ".hl-detail,.hl-index",
    "整理高光",
    "点击时间点可回到原录像。调整范围后先保存，再加入集锦。导出时请核对顺序和原声。",
  ],
  [
    ".rtConnected,.rtBanner",
    "MCP 已开启",
    "只把连接配置交给可信的 MCP 客户端。关闭 MCP 会使令牌失效，已保存的记录仍在当前档案中。",
  ],
  [
    "#runtime-mcp .rtCard",
    "在当前窗口开启 MCP",
    "先选择额外权限，再点「开启 MCP」。将客户端配置复制到外部助手，保持当前页面打开。",
  ],
  [
    "#runtime-mcp",
    import.meta.env.MODE === "web" ? "网页版功能与限制" : "本机版支持 MCP",
    import.meta.env.MODE === "web"
      ? "档案保存在此浏览器。可申请持久存储以降低自动清理风险，请定期备份档案并另存凭证与原片。"
      : "先启动 Matchstamp 本机版，再前往本机版的软件设置。当前页面不会自行启动服务或传出档案。",
  ],
  [
    "#runtime-ai .settingsCard,#runtime-ai",
    "内置 AI",
    "支持 OpenAI、Responses、Anthropic 与本机 Ollama。生成前可核对发送资料，草稿经确认才保存。",
  ],
  [
    ".aiLaunch",
    "AI 复盘",
    "从当前记录或复盘页发起内置 AI 复盘。点击生成前不会发送资料。",
  ],
  [
    ".aiReviews article,.aiReviews",
    "AI 建议",
    "内置 AI 与外部助手的复盘建议都与手写笔记分开保存。点时间跳到录像，移除建议会保留原来的笔记和解析结果。",
  ],
  [
    ".hl-notes",
    "手记引用的高光",
    "这里集中展示被对局手记引用的高光片段，点按可跳到高光页面。",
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
  [
    ".rotationJump",
    "快速跳转时段",
    "直接定位到指定时段或活动卡片。",
  ],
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
    ".pageHelpToggle",
    "随页讲解",
    "按 ? 或点这个按钮开关讲解。悬停、按 Tab 或轻触控件查看说明。按 Esc 退出后即可使用刚才的控件。",
  ],
  [
    ".gameButton",
    "切换游戏",
    "每款游戏独立保存战绩和素材。还可以添加自己的游戏、更换封面和主题。",
  ],
  [
    ".profile,.compactSwitch",
    "切换档案",
    "同一款游戏可以有多份档案。统计、搜索和备份都以当前档案为准。",
  ],
  [
    ".toolbar .demo",
    "退出演示",
    "回到这款游戏的个人档案。演示记录不会混进个人统计。",
  ],
  [
    ".toolbar .search",
    "搜索当前档案",
    "按 Ctrl + K，输入日期、场地或笔记内容，可以直接跳到对应记录。",
  ],
  [
    ".toolbar [data-guide=manual]",
    "手记一局",
    "先写一个标题也能保存。以后再从详情补上时间、比分和笔记。",
  ],
  [
    ".toolbar [data-guide=import]",
    "导入战绩",
    "对战和打工分批导入。先检查预览中的新增、重复与疑似同局，再决定要写入哪些战绩。",
  ],
  [
    ".colorToggle",
    "颜色模式",
    "在明暗两种界面之间切换。要跟随系统，请打开软件设置。",
  ],
  [
    ".railControls",
    "侧栏",
    "可以只保留图标，或取消固定，让侧栏在鼠标移入和键盘聚焦时展开。",
  ],
  [
    ".guideEntry",
    "动手练习",
    "选择一条路线进入临时档案。可以随时暂停，下次接着当前步骤练。",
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
    ".timeline button,.barChart button",
    "逐局预览",
    "从左到右由早到晚。移到格子上看地图与装备，左右键也能逐局查看。",
  ],
  [
    ".hero .sourceBtn",
    "统计口径",
    "查看哪些对局计入胜率，以及哪些因缺少结算或规则特殊而被排除。",
  ],
  [
    ".hero",
    "近期战绩",
    "胜率随当前样本变化。对比两段时间前，先确认模式和规则范围一致。",
  ],
  [
    ".totals button,.ia-val",
    "指标口径",
    "打开数字可以核对计算方法和样本量。标有「/分」的数字已按时长换算。",
  ],
  [
    ".weaponItem,.weaponPanel",
    "武器表现",
    "结合出场局数比较表现。选择武器可检查对应的原始对局。",
  ],
  [
    ".mapGrid button,.stageGallery",
    "对战地图",
    "从场景选一张地图回看对局。这里的规则选择只影响地图区。",
  ],
  [
    ".coopCard",
    "打工概况",
    "查看通关、金鲑鱼卵和打工点数。逐波配额与个人表现可以从打工详情核对。",
  ],
  [
    ".recordTabs",
    "切换分类",
    "在同一页内切换数据类别。讲解期间也可以直接切换。",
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
    ".recent tr,.ga-match",
    "对局详情",
    "打开记录查看结算、写笔记或关联素材。收藏后可以在复盘页找到。",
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
    ".coopRowOpen",
    "逐波复盘",
    "打开这一场打工，逐波检查交付量与配额，再核对潮位、特殊事件、队员和配发武器。失败标记里的 W 表示未通过的波次。",
  ],
  [
    ".ia-sections nav button",
    "分析专题",
    "在趋势、规则、地图、武器、终局和 A/B 对比间切换。当前也能点选专题。",
  ],
  [
    ".ia-grid td",
    "交叉比较",
    "行表示地图或模式，列表示规则。点指标查计算口径，点局数查对局列表。",
  ],
  [
    ".ia-plot button,.ga-days button",
    "表现趋势",
    "每个点或柱对应一天或一局。回看异常区间时，别忘了核对样本量。",
  ],
  [
    ".ia-pair,.ia-origin",
    "A/B 对比",
    "选两组时间范围或条件，锁定相同维度后再看两组的差异。",
  ],
  [
    ".ia-panel,.ga-groups",
    "分组统计",
    "先看每组记录数，再比较结果。进入具体分组可以回查对局。",
  ],
  [
    ".ml-import",
    "添加素材",
    "引用本机录像、截图或回放码。原始文件需要自己保管，换设备后要重新连接。",
  ],
  [
    ".ml-list button,.ml-file",
    "素材列表",
    "打开一项素材查看标记和关联记录。移除素材不会删除原始文件。",
  ],
  [
    ".reel-timeline,.reel-event",
    "录像时间轴",
    "拖动定位，点事件图标跳回对应时刻。播放器聚焦后可用左右键前后跳 5 秒。",
  ],
  [
    ".ml-screen",
    "播放与标记",
    "空格或 K 控制播放，按 M 标记当前时刻，按 F 切换全屏。",
  ],
  [
    ".ml-entry,.ml-work .panel",
    "标记与关联",
    "标记可以记录一个时间点或一段片段，关联对局后还能按局内时间定位。",
  ],
  [
    ".bookmarkItem,.noteList .item",
    "片段书签",
    "从这里打开对应素材并定位到标记的时间。回放码可对照主机里的局内时间。",
  ],
  [
    ".noteItem,.notePaper,.ga-notes",
    "笔记与收藏",
    "把对局设为收藏，或在详情里填写笔记和标签，就能在复盘页集中查看。",
  ],
  [
    "[data-guide=backup]",
    "备份当前档案",
    "档案备份包含私人笔记。录像和截图原件需要另存，恢复时会建立新档案。",
  ],
  [
    "[data-guide=profile-settings],.settingsIdentity",
    "档案资料",
    "管理当前档案的名称、启动页和备份。切换档案后，这些信息会随之更新。",
  ],
  [
    "[data-guide=preferences],.appSettings .settingsHero",
    "软件设置",
    "在这里继续 Matchstamp 入门，或调整所有游戏共用的界面与导航偏好。",
  ],
  [
    ".settingsMetricStrip",
    "本地数据",
    "这里汇总本机所有游戏的档案、记录和素材，包含演示档案。",
  ],
  [
    ".ga-banner",
    "游戏总览",
    "这里汇总当前游戏与档案的记录。进入对局页可以按场地、角色和日期筛选。",
  ],
];
type Topic = { target?: HTMLElement; name: string; detail: string };
type HelpPage = Page | "plugin";
const navigation =
  ".rail nav button,.recordTabs button,.ia-sections nav button,.settingsNav button,.rotationFilters button,.hl-switch button";
const activeControls =
  navigation +
  ",.battleView button,.battleColumns summary,.scopeTools button[aria-expanded]" +
  ",.pageHelpToggle,.pageHelpExit,.guideEntry,.rtBanner button";
function topic(el: Element, page: HelpPage, generic: boolean): Topic {
  const extension = el.closest<HTMLElement>("[data-plugin-help]");
  if (extension)
    return {
      target: extension,
      name: extension.dataset.pluginTitle!,
      detail: extension.dataset.pluginHelp!,
    };
  const plugin = el.closest<HTMLElement>(
    "[data-guide=plugin-settings],.pluginSettings .settingsHero",
  );
  if (plugin && !el.closest(".guideEntry"))
    return {
      target: plugin,
      name: "插件设置",
      detail: "给当前游戏启用插件，管理侧栏页面、个人权限和本游戏共用的选项。",
    };
  const nav = el.closest<HTMLElement>(".rail nav button");
  if (nav) {
    const to = nav.dataset.guide?.slice(4) as Page;
    if (pages[to])
      return {
        target: nav,
        name: pages[to],
        detail:
          generic && to === "analysis"
            ? "查看每天的记录、按场地和角色分组，再点开对应的实战记录。"
            : intro[to],
      };
  }
  const game = el.closest<HTMLElement>(
    "[data-guide=game-settings],.gameSettings .settingsHero",
  );
  if (game && !el.closest(".guideEntry"))
    return {
      target: game,
      name: "游戏设置",
      detail: generic
        ? "切换本游戏的档案，或修改这些档案共用的游戏名称、封面和主题。"
        : import.meta.env.MODE === "web"
          ? "切换本游戏的档案，继续斯普拉遁 3 入门，或查看战绩导入和社区查询方式。"
          : "切换本游戏的档案，继续斯普拉遁 3 入门，或管理 stat.ink 战绩检查。",
    };
  const setting = el.closest<HTMLElement>(".settingRow,.rtOption");
  if (setting && !el.closest("[data-guide=backup],.guideEntry")) {
    const name = setting.querySelector(".settingInfo b")?.textContent;
    const detail = setting.querySelector(".settingInfo small")?.textContent;
    if (name && detail) return { target: setting, name, detail };
  }
  const battle = battleTopic(el);
  if (battle) return battle;
  for (const [selector, name, detail] of descriptions) {
    const target = el.closest<HTMLElement>(selector);
    if (target) {
      const current = target.matches(".timeline button,.barChart button")
        ? target.getAttribute("aria-label")
        : "";
      return { target, name, detail: current || detail };
    }
  }
  if (page === "plugin")
    return {
      name: document.querySelector(".toolbar h1")?.textContent ?? "插件页面",
      detail: "",
    };
  return {
    name: pages[page],
    detail:
      generic && (page === "home" || page === "analysis")
        ? "按日期、场地和角色查看当前游戏的记录。"
        : intro[page],
  };
}

export function PageHelp({
  page,
  generic,
  tabId,
  onPracticeChange,
}: {
  page: HelpPage;
  generic: boolean;
  tabId?: string;
  onPracticeChange?: (open: boolean) => void;
}) {
  const [active, set] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  function start() {
    set(true);
    onPracticeChange?.(true);
  }
  function stop() {
    set(false);
    onPracticeChange?.(false);
    toggle.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (onPracticeChange && !active) return;
      if (e.isComposing || e.repeat || document.querySelector("dialog[open]"))
        return;
      if (active && e.key === "Escape") {
        e.preventDefault();
        stop();
      } else if (
        (e.key === "?" || e.key === "？") &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        (active ||
          !(
            e.target instanceof Element &&
            e.target.closest("input,select,textarea,[contenteditable=true]")
          ))
      ) {
        e.preventDefault();
        if (active) stop();
        else start();
      }
    }
    document.addEventListener("keydown", keyboard, true);
    return () => document.removeEventListener("keydown", keyboard, true);
  }, [active, onPracticeChange]);
  return (
    <>
      <button
        ref={toggle}
        type="button"
        className="pageHelpToggle"
        aria-label="随页讲解"
        aria-pressed={active}
        title={active ? "退出随页讲解 (Esc)" : "随页讲解 (?)"}
        aria-keyshortcuts="?"
        onClick={active ? stop : start}
      >
        <CircleHelp size={17} />
        <span>随页讲解</span>
      </button>
      {active && (
        <Lens
          key={tabId ?? page}
          page={page}
          generic={generic}
          practice={!!onPracticeChange}
          stop={stop}
        />
      )}
    </>
  );
}

function Lens({
  page,
  generic,
  practice,
  stop,
}: {
  page: HelpPage;
  generic: boolean;
  practice: boolean;
  stop: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current!;
    const controls = practice ? ".pageHelpToggle,.pageHelpExit" : activeControls;
    const pluginFrames =
      document.querySelectorAll<HTMLIFrameElement>(".pluginPage iframe");
    pluginFrames.forEach((frame) => (frame.inert = true));
    const tip = root.querySelector<HTMLElement>(".lensTip")!;
    const marker = root.querySelector<HTMLElement>(".lensHighlight")!;
    const heading = tip.querySelector("strong")!;
    const content = tip.querySelector("p")!;
    const close = root.querySelector<HTMLElement>(".pageHelpExit")!;
    let item: Topic | undefined,
      lastElement: Element | undefined,
      mouse: { x: number; y: number } | undefined,
      frame = 0;
    function draw() {
      frame = 0;
      const v = viewport(),
        near = item?.target;
      const box = near?.isConnected ? targetBox(near, v) : undefined;
      marker.hidden = !box?.width || !box.height;
      if (box)
        Object.assign(marker.style, {
          left: box.left - 3 + "px",
          top: box.top - 3 + "px",
          width: box.width + 6 + "px",
          height: box.height + 6 + "px",
        });
      const pos = mouse
        ? { left: mouse.x, top: mouse.y, width: 1, height: 1 }
        : box;
      if (pos && near?.isConnected) {
        const placement = placeCoach(v, pos, tip.offsetWidth, tip.offsetHeight);
        const overlaps =
          placement.top + tip.offsetHeight >=
            close.getBoundingClientRect().top - 6 &&
          placement.left + tip.offsetWidth >=
            close.getBoundingClientRect().left - 6;
        tip.style.left = placement.left + "px";
        tip.style.top =
          (overlaps
            ? Math.max(
                8,
                close.getBoundingClientRect().top - tip.offsetHeight - 10,
              )
            : placement.top) + "px";
      } else {
        tip.style.left = "";
        tip.style.top = "";
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function explain(el: Element, pointer?: PointerEvent) {
      if (root.contains(el)) return;
      mouse =
        pointer?.pointerType === "mouse"
          ? { x: pointer.clientX, y: pointer.clientY }
          : undefined;
      if (el !== lastElement || pointer?.type !== "pointermove") {
        lastElement = el;
        const next = topic(el, page, generic);
        if (item?.target !== next.target || item?.detail !== next.detail) {
          item = next;
          heading.textContent = next.name;
          content.textContent = next.target
            ? next.detail
            : practice
              ? "试试移动光标、按 Tab 或轻触控件。按 Esc 或点「退出讲解」继续入门练习。"
              : "移动光标、按 Tab 或轻触控件查看用途。可切换页面，退出讲解后再操作。";
        }
      }
      schedule();
    }
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    const block = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    function inspect(e: Event) {
      if (!(e.target instanceof Element)) return;
      explain(e.target, e instanceof PointerEvent ? e : undefined);
      if (
        e.type !== "focusin" &&
        e.type !== "pointermove" &&
        !e.target.closest(controls)
      )
        block(e);
    }
    for (const type of [
      "pointermove",
      "pointerdown",
      "mousedown",
      "click",
      "focusin",
    ])
      document.addEventListener(type, inspect, options);
    document.addEventListener(
      "keydown",
      (e) => {
        if (
          !(e.target instanceof Element) ||
          e.key === "Escape" ||
          e.key === "?" ||
          e.key === "？" ||
          e.key === "Tab"
        )
          return;
        if (
          e.target.closest(controls) &&
          (e.key === "Enter" || e.key === " ")
        )
          return;
        if (e.ctrlKey || e.metaKey) {
          if (e.key.toLowerCase() === "k") block(e);
        } else if (
          e.target.closest(
            "input,select,textarea,button,[contenteditable=true]",
          )
        )
          block(e);
      },
      options,
    );
    for (const name of ["drop", "submit", "beforeinput"])
      document.addEventListener(name, block, options);
    window.addEventListener("scroll", schedule, options);
    window.addEventListener("resize", schedule, options);
    explain(document.body);
    return () => {
      controller.abort();
      pluginFrames.forEach((frame) => (frame.inert = false));
      cancelAnimationFrame(frame);
    };
  }, [page, generic, practice]);
  return (
    <div className="pageLens" ref={ref}>
      <span className="lensHighlight" hidden aria-hidden="true" />
      <div className="lensTip" role="status">
        <strong />
        <p />
      </div>
      <button
        className="pageHelpExit"
        type="button"
        onClick={stop}
        aria-label="退出随页讲解"
      >
        <MousePointer2 size={16} />
        退出讲解 <kbd>Esc</kbd>
        <X size={16} />
      </button>
    </div>
  );
}

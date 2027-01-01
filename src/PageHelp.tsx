import { msg, type Message } from "./i18n";
import { useLayoutEffect, useRef, useState } from "react";
import { CircleHelp, MousePointer2, X } from "lucide-react";
import { listActivePlugins, resolveGamePlugin } from "./host/registry/builtins";
import { pageLabel, pages } from "./pages";
import { placeCoach } from "./tourPosition";
import { targetBox, viewport } from "./tourTargets";
import "./pageHelp.css";

const baseIntro: Record<string, Message> = {
  home: "先选时间和样本范围，再从逐局结果回看当天表现。",
  battles: "这里按局保存记录。打开详情可以看结算、记笔记和关联录像。",
  analysis: "先确定样本范围，再按日期、地图或角色比较。点局数可以回看原局。",
  media: "把本机素材和对局放在一起，用时间轴和书签标出关键片段。",
  notes: "集中回看收藏、笔记和书签。点一条记录可以回到对应对局或素材。",
  settings:
    "档案资料管理个人记录，游戏设置只管当前游戏，软件设置在所有游戏中生效。",
};

const baseDescriptions: [string, Message, Message][] = [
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
    "先检查预览中的新增、重复与疑似同局，再决定要写入哪些战绩。",
  ],
  [
    ".colorToggle",
    "颜色模式",
    "在明暗两种界面之间切换。要跟随系统，请打开软件设置。",
  ],
  [
    ".pageHelpToggle",
    "随页讲解",
    "按 ? 或点这个按钮开关讲解。悬停、按 Tab 或轻触控件查看说明。按 Esc 退出后即可使用刚才的控件。",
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
    "标准队列适合日常比较。要找没有计入统计的记录，去「对局」选「全部记录」。",
  ],
  [
    ".scopeTools select[aria-label=我的视图]",
    "我的视图",
    "把常用的筛选条件存成视图，下次选中名称即可恢复。",
  ],
  [
    ".scopeTools,.filters",
    "筛选条件",
    "按规则、配置和场地等维度缩小范围。留意当前局数，重置可以移除筛选。",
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
    "装备表现",
    "结合出场局数比较表现。选择条目可检查对应的原始对局。",
  ],
  [
    ".mapGrid button,.stageGallery",
    "对战地图",
    "从场景选一张地图回看对局。这里的规则选择只影响地图区。",
  ],
  [
    ".recordTabs",
    "切换分类",
    "在同一页内切换数据类别。讲解期间也可以直接切换。",
  ],
  [
    ".battleView",
    "对局视图",
    "表格便于比较数据和批量选择，卡片更容易根据场景、规则与配置找到比赛。",
  ],
  [
    ".recent tr,.ga-match",
    "对局详情",
    "打开一局查看结算和记录，写下观察或关联媒体，收藏后可以在复盘页找到。",
  ],
  [
    ".drillBar",
    "来源与筛选",
    "这里会显示进入对局列表时的来源、当前筛选和剩余局数。返回来源或重置筛选后可查看完整列表。",
  ],
  [
    ".battleTableWrap",
    "对战表格",
    "点击列标题可以排序。勾选多局可以批量收藏、添加标签和划分组别。",
  ],
  [
    ".ia-sections nav button",
    "分析专题",
    "在趋势、规则、地图、武器、终局和 A/B 对比间切换。当前也能点选专题。",
  ],
  [
    ".ia-grid td",
    "交叉比较",
    "行表示地图或队列，列表示规则。点指标查计算口径，点局数查对局列表。",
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
    ".appLanguage",
    "软件语言",
    "在此浏览器中切换所有档案的界面语言。插件可单独设置语言，已保存的内容保持原文。",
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
const navigation =
  ".rail nav button,.recordTabs button,.ia-sections nav button,.settingsNav button,.rotationFilters button,.hl-switch button";
const activeControls =
  navigation + ",.pageHelpToggle,.pageHelpExit,.guideEntry,.rtBanner button";

function topic(el: Element, page: string, activeGameId: string): Topic {
  const activePlugin = resolveGamePlugin(activeGameId);
  const pluginHelp = activePlugin.pageHelp;
  const intro = (id: string) =>
    pluginHelp?.pageIntros?.[id] ??
    (Object.hasOwn(baseIntro, id) ? msg(baseIntro[id]) : "");
  const pluginTabs = listActivePlugins().flatMap((p) => p.manifest.tabs ?? []);
  const isGeneric = activePlugin.manifest.id === "generic";

  const extension = el.closest<HTMLElement>("[data-plugin-help]");
  if (extension) {
    return {
      target: extension,
      name: extension.dataset.pluginTitle!,
      detail: extension.dataset.pluginHelp!,
    };
  }
  const plugin = el.closest<HTMLElement>(
    "[data-guide=plugin-settings],.pluginSettings .settingsHero",
  );
  if (plugin && !el.closest(".guideEntry")) {
    return {
      target: plugin,
      name: msg("插件设置"),
      detail: msg("给当前游戏启用插件，管理侧栏页面、个人权限和本游戏共用的选项。"),
    };
  }
  const nav = el.closest<HTMLElement>(".rail nav button");
  if (nav) {
    const to = nav.dataset.guide?.slice(4);
    if (to && (Object.hasOwn(pages, to) || intro(to))) {
      return {
        target: nav,
        name: pageLabel(to, pluginTabs),
        detail:
          isGeneric && to === "analysis"
            ? msg("查看每天的记录、按场地和角色分组，再点开对应的实战记录。")
            : intro(to),
      };
    }
  }
  const game = el.closest<HTMLElement>(
    "[data-guide=game-settings],.gameSettings .settingsHero",
  );
  if (game && !el.closest(".guideEntry")) {
    return {
      target: game,
      name: msg("游戏设置"),
      detail:
        pluginHelp?.gameSettingsDetail?.(import.meta.env.MODE === "web") ??
        msg("切换本游戏的档案，或修改这些档案共用的游戏名称、封面和主题。"),
    };
  }
  const setting = el.closest<HTMLElement>(".settingRow,.rtOption");
  if (setting && !el.closest("[data-guide=backup],.guideEntry")) {
    const name = setting.querySelector(".settingInfo b")?.textContent;
    const detail = setting.querySelector(".settingInfo small")?.textContent;
    if (name && detail) return { target: setting, name, detail };
  }
  const resolved = pluginHelp?.resolve?.(el, page);
  if (resolved) {
    if ("name" in resolved) {
      return {
        target: resolved.target ?? (el instanceof HTMLElement ? el : undefined),
        name: resolved.name,
        detail: resolved.detail,
      };
    }
    const target = el.closest<HTMLElement>(resolved.selector);
    if (target) return { target, name: resolved.title, detail: resolved.body };
  }
  function describe(target: HTMLElement, name: string, detail: string) {
    const current = target.matches(".timeline button,.barChart button")
      ? target.getAttribute("aria-label")
      : "";
    return { target, name, detail: current || detail };
  }
  for (const [selector, name, detail] of pluginHelp?.descriptions ?? []) {
    const target = el.closest<HTMLElement>(selector);
    if (target) return describe(target, name, detail);
  }
  for (const [selector, name, detail] of baseDescriptions) {
    const target = el.closest<HTMLElement>(selector);
    if (target) return describe(target, msg(name), msg(detail));
  }
  if (page === "plugin") {
    return {
      name: document.querySelector(".toolbar h1")?.textContent ?? msg("插件页面"),
      detail: "",
    };
  }
  return {
    name: pageLabel(page, pluginTabs),
    detail:
      isGeneric && (page === "home" || page === "analysis")
        ? msg("按日期、场地和角色查看当前游戏的记录。")
        : intro(page),
  };
}

export function PageHelp({
  languageRevision,
  page,
  gameId: activeGameId,
  tabId,
  onPracticeChange,
}: {
  page: string;
  gameId: string;
  tabId?: string;
  languageRevision: string;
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
        aria-label={msg("随页讲解")}
        aria-pressed={active}
        title={active ? msg("退出随页讲解 (Esc)") : msg("随页讲解 (?)")}
        aria-keyshortcuts="?"
        onClick={active ? stop : start}
      >
        <CircleHelp size={17} />
        <span>{msg("随页讲解")}</span>
      </button>
      {active && (
        <Lens
          key={tabId ?? page}
          languageRevision={languageRevision}
          page={page}
          gameId={activeGameId}
          practice={!!onPracticeChange}
          stop={stop}
        />
      )}
    </>
  );
}

function Lens({
  languageRevision,
  page,
  gameId: activeGameId,
  practice,
  stop,
}: {
  page: string;
  gameId: string;
  practice: boolean;
  languageRevision: string;
  stop: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current!;
    const pluginControls = resolveGamePlugin(activeGameId).pageHelp?.activeControls;
    const allActiveControls = [activeControls, ...(pluginControls ?? [])].join(",");
    const controls = practice ? ".pageHelpToggle,.pageHelpExit" : allActiveControls;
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
        const next = topic(el, page, activeGameId);
        if (item?.target !== next.target || item?.detail !== next.detail) {
          item = next;
          heading.textContent = next.name;
          content.textContent = next.target
            ? next.detail
            : practice
              ? msg("试试移动光标、按 Tab 或轻触控件。按 Esc 或点「退出讲解」继续入门练习。")
              : msg("移动光标、按 Tab 或轻触控件查看用途。可切换页面，退出讲解后再操作。");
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
  }, [page, activeGameId, practice, languageRevision]);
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
        aria-label={msg("退出随页讲解")}
      >
        <MousePointer2 size={16} />
        {msg("退出讲解")} <kbd>Esc</kbd>
        <X size={16} />
      </button>
    </div>
  );
}

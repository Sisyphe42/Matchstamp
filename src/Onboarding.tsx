import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Play,
  X,
} from "lucide-react";
import { builtin } from "./GamePicker";
import { Poster } from "./Generic";
import { Modal } from "./Home";
import { duration } from "./labels";
import type { Profile } from "./model";

type Lesson = {
  name: string;
  title: string;
  text: string;
  content: ReactNode;
};

type Options = {
  profile: Profile;
  openGames: () => void;
  openProfiles: () => void;
  openBackup: () => void;
};

function Filmstrip() {
  return (
    <div className="guideFilm" aria-hidden="true">
      <div>
        <span data-skin="arcade">
          <Poster style="arcade" />
        </span>
        <span>
          <Play size={28} fill="currentColor" />
        </span>
        <span data-skin="racing">
          <Poster style="racing" />
        </span>
      </div>
    </div>
  );
}

function BookmarkPractice() {
  const [time, seek] = useState(48);
  const [mark, setMark] = useState<number>();
  const seconds = 180;
  return (
    <div
      className="guidePractice"
      role="group"
      aria-label="练习标记录像，不会保存到档案"
      onKeyDown={(e) => {
        if (
          e.key.toLowerCase() === "m" &&
          !e.repeat &&
          !e.nativeEvent.isComposing &&
          !e.altKey &&
          !e.ctrlKey &&
          !e.metaKey
        ) {
          e.preventDefault();
          setMark(time);
        }
      }}
    >
      <div className="guideTrack">
        {mark != null && (
          <Bookmark
            size={18}
            fill="currentColor"
            style={{ left: (mark / seconds) * 100 + "%" }}
            aria-hidden="true"
          />
        )}
        <input
          type="range"
          aria-label="练习录像进度"
          aria-valuetext={duration(time)}
          min={0}
          max={seconds}
          value={time}
          onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        />
      </div>
      <div className="row between wrap">
        <span>
          <b>{duration(time)}</b> / {duration(seconds)}
        </span>
        <button
          className="btn"
          onClick={() => setMark(time)}
          aria-keyshortcuts="M"
        >
          <BookmarkPlus size={16} />
          标记<kbd>M</kbd>
        </button>
      </div>
      <small role="status">
        {mark == null
          ? "拖动进度条，试着标记一个时刻"
          : "已标记 " + duration(mark)}
        {" · 仅供练习"}
      </small>
    </div>
  );
}

function appLessons({
  profile,
  openGames,
  openProfiles,
  openBackup,
}: Options): Lesson[] {
  return [
    {
      name: "游戏与档案",
      title: "先选游戏，再选档案",
      text:
        "在左上角切换或添加游戏。每款游戏都可以建多个档案，分开保存战绩和素材。" +
        (profile.demo
          ? "点「退出演示」就能回到个人档案。"
          : "不同账号可以各建一个档案。"),
      content: (
        <div>
          <div className="guideLibrary">
            <button onClick={openGames} aria-haspopup="dialog">
              <Gamepad2 size={25} />
              <span>
                <small>切换游戏</small>
                <b>{profile.game?.name || builtin}</b>
              </span>
              <ArrowUpRight size={16} />
            </button>
            <button onClick={openProfiles} aria-haspopup="dialog">
              <FolderOpen size={25} />
              <span>
                <small>切换档案</small>
                <b>{profile.name}</b>
              </span>
              <ArrowUpRight size={16} />
            </button>
          </div>
          <small>
            在主界面按 <kbd>Ctrl K</kbd> 搜索当前档案的对局和素材
          </small>
        </div>
      ),
    },
    {
      name: "录像与复盘",
      title: "给关键时刻加个书签",
      text: "用「手记一局」记下赛果，再到「媒体」打开录像并关联对局。聚焦播放器后按 M 标记，之后在「复盘」找回书签、笔记和收藏。",
      content: <BookmarkPractice />,
    },
    {
      name: "本地备份",
      title: "换浏览器前，先备份档案",
      text: "回场把记录保存在当前浏览器。到「资料与设置」备份当前档案，恢复时会新建档案。备份含私人笔记，原始录像要另外保管。",
      content: (
        <div className="guideBackup">
          <HardDrive size={32} />
          <div>
            <b>{profile.name}</b>
            <small>
              {profile.battles.length} 局
              {!!profile.coops?.length &&
                " · " + profile.coops.length + " 班打工"}
              {" · " + profile.media.length + " 项素材"}
            </small>
          </div>
          <button className="btn" onClick={openBackup}>
            查看备份与恢复
            <ArrowUpRight size={16} />
          </button>
        </div>
      ),
    },
  ];
}

type Guide = "app";
const titles = { app: "回场入门" };
type Progress = "done" | "skipped" | number;
const key = (guide: Guide) => "matchreel-onboarding:" + guide;

function readProgress(guide: Guide): Progress {
  try {
    const value = localStorage.getItem(key(guide));
    if (value === "done" || value === "skipped") return value;
    if (value === "1" || value === "2") return Number(value);
  } catch {
    // Preferences can be unavailable even when the vault is readable.
  }
  return 0;
}

function GuideDialog({
  guide,
  lessons,
  step,
  move,
  skip,
  close,
  finish,
}: {
  guide: Guide;
  lessons: Lesson[];
  step: number;
  move: (step: number) => void;
  skip: () => void;
  close: () => void;
  finish: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const lesson = lessons[step];
  const last = step === lessons.length - 1;
  useLayoutEffect(() => {
    const title = heading.current!;
    title.closest("dialog")?.scrollTo(0, 0);
    title.focus({ preventScroll: true });
  }, [step]);
  return (
    <Modal title={titles[guide]} close={close}>
      <div className="guide">
        <div className="guideSteps" role="group" aria-label="引导步骤">
          {lessons.map(({ name }, i) => (
            <button
              key={name}
              aria-current={i === step ? "step" : undefined}
              onClick={() => move(i)}
            >
              <span>{i + 1}</span>
              {name}
            </button>
          ))}
        </div>
        <div className="guideCopy">
          <h3 ref={heading} tabIndex={-1} aria-describedby="guideText">
            <span className="sr-only">
              第 {step + 1} 步，共 {lessons.length} 步。
            </span>
            {lesson.title}
          </h3>
          <p id="guideText">{lesson.text}</p>
        </div>
        <div className="guidePreview" key={lesson.name}>
          {lesson.content}
        </div>
        <div className="guideFooter">
          <button className="guideSkip" onClick={skip}>
            跳过引导
          </button>
          <div className="spacer" />
          {step > 0 && (
            <button onClick={() => move(step - 1)}>
              <ChevronLeft size={16} />
              上一步
            </button>
          )}
          <button
            className="btn primary"
            onClick={last ? finish : () => move(step + 1)}
          >
            {last ? (
              <>
                完成
                <Check size={16} />
              </>
            ) : (
              <>
                下一步
                <ChevronRight size={16} />
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function useOnboarding(options: Options) {
  const [progress, setProgress] = useState(() => ({
    app: readProgress("app"),
  }));
  const [active, setActive] = useState<{ guide: Guide; step: number }>();
  const available: Guide[] = ["app"];
  const pending = available.filter((id) => typeof progress[id] === "number");
  const close = () => setActive(undefined);
  function save(id: Guide, value: Progress) {
    setProgress((prev) => ({ ...prev, [id]: value }));
    if (typeof value !== "number") {
      // Completing a guide can remove the button that opened its dialog.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) {
          const target =
            document.querySelector<HTMLElement>(".guideWelcome .guideEntry") ??
            document.querySelector<HTMLElement>(".toolbar h1");
          target?.focus({ preventScroll: true });
        }
      });
    }
    try {
      localStorage.setItem(key(id), String(value));
    } catch {
      // Keep the user's choice for the rest of this session.
    }
  }
  function begin(guide: Guide) {
    const previous = progress[guide];
    setActive({ guide, step: typeof previous === "number" ? previous : 0 });
  }
  function finish() {
    if (active) save(active.guide, "done");
    close();
  }
  function skip(guide: Guide) {
    if (progress[guide] !== "done") save(guide, "skipped");
    close();
  }
  function entry(id: Guide, primary = false) {
    const value = progress[id];
    const resume = typeof value === "number" && value > 0;
    return (
      <button
        key={id}
        className={"btn guideEntry" + (primary ? " primary" : "")}
        aria-haspopup="dialog"
        onClick={() => begin(id)}
      >
        {value === "done" ? (
          <Check size={16} />
        ) : (
          <Play size={15} fill="currentColor" />
        )}
        {resume && "继续"}
        {titles[id]}
      </button>
    );
  }
  const welcome = pending.length > 0 && (
    <section className="guideWelcome" aria-label="入门指南">
      <Filmstrip />
      <div className="guideGreeting">
        <h2>欢迎使用回场</h2>
        <p>
          {options.profile.demo
            ? "先用演示档案试试复盘，个人记录会分开保存。"
            : "从第一局开始，把战绩和录像放在一起。"}
        </p>
      </div>
      <div className="guideChoices">
        {pending.map((id, i) => entry(id, i === 0))}
      </div>
      <button
        className="guideDismiss"
        aria-label="跳过首页入门指南"
        title="跳过，可在软件设置中重新打开"
        onClick={() => pending.forEach(skip)}
      >
        <X size={17} />
      </button>
    </section>
  );
  const settings = (
    <div className="settingRow">
      <div className="settingInfo">
        <b>入门指南</b>
        <small>继续上次的进度，或重新查看已完成的引导</small>
      </div>
      <div className="settingControl">
        <div className="settingActions">{available.map((id) => entry(id))}</div>
      </div>
    </div>
  );
  function dialog() {
    if (!active) return null;
    const { guide, step } = active;
    const lessons = appLessons({
      ...options,
      openGames: () => {
        close();
        options.openGames();
      },
      openProfiles: () => {
        close();
        options.openProfiles();
      },
      openBackup: () => {
        finish();
        options.openBackup();
      },
    });
    return (
      <GuideDialog
        guide={guide}
        lessons={lessons}
        step={step}
        move={(next) => {
          if (typeof progress[guide] === "number") save(guide, next);
          setActive({ guide, step: next });
        }}
        close={close}
        skip={() => skip(guide)}
        finish={finish}
      />
    );
  }
  return { welcome, settings, dialog: dialog(), close };
}

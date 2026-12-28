import { useState } from "react";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkPlus,
  Check,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Play,
  X,
} from "lucide-react";
import { builtin } from "./GamePicker";
import { Poster } from "./Generic";
import { GuideDialog, type GuideControls, type Lesson } from "./GuideDialog";
import { SplatoonGuide, type SplatoonOptions } from "./SplatoonGuide";
import { gameBadge } from "./Stickers";
import { duration } from "./labels";
import type { Profile } from "./model";

type AppOptions = {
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
        <input
          type="range"
          aria-label="练习录像进度"
          aria-valuetext={duration(time)}
          min={0}
          max={seconds}
          value={time}
          onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        />
        {mark != null && (
          <button
            style={{ left: (mark / seconds) * 100 + "%" }}
            aria-label={"回到书签 " + duration(mark)}
            onClick={() => seek(mark)}
          >
            <Bookmark size={18} fill="currentColor" />
          </button>
        )}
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
          : "已标记 " + duration(mark) + "，点书签跳回"}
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
}: AppOptions): Lesson[] {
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
            在主界面按 <kbd>Ctrl K</kbd> 搜索对局和素材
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

type Guide = "app" | "splatoon3";
const titles = { app: "回场入门", splatoon3: builtin + " 入门" };
type Progress = { status: "pending" | "hidden" | "done"; step: number };
const key = (guide: Guide) => "matchreel-onboarding:" + guide;

function readProgress(guide: Guide): Progress {
  try {
    const value = JSON.parse(localStorage.getItem(key(guide)) ?? "null");
    if (
      ["pending", "hidden", "done"].includes(value?.status) &&
      [0, 1, 2].includes(value.step)
    )
      return value;
  } catch {
    // Preferences can be unavailable even when the vault is readable.
  }
  return { status: "pending", step: 0 };
}

function focusAfterDismissal() {
  // The trigger may be gone after finishing or hiding the welcome panel.
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return;
    const target =
      document.querySelector<HTMLElement>(".guideWelcome .guideEntry") ??
      document.querySelector<HTMLElement>(".toolbar h1");
    target?.focus({ preventScroll: true });
  });
}

export function useOnboarding(options: AppOptions & SplatoonOptions) {
  const [progress, setProgress] = useState(() => ({
    app: readProgress("app"),
    splatoon3: readProgress("splatoon3"),
  }));
  const [active, setActive] = useState<Guide>();
  const available: Guide[] = options.profile.game
    ? ["app"]
    : ["app", "splatoon3"];
  const pending = available.filter((id) => progress[id].status === "pending");
  const close = () => setActive(undefined);
  function save(id: Guide, value: Progress) {
    setProgress((prev) => ({ ...prev, [id]: value }));
    try {
      localStorage.setItem(key(id), JSON.stringify(value));
    } catch {
      // Keep the user's choice for the rest of this session.
    }
  }
  function finish() {
    if (active) save(active, { status: "done", step: 0 });
    close();
    focusAfterDismissal();
  }
  function skip() {
    if (active)
      save(active, {
        status: progress[active].status === "done" ? "done" : "hidden",
        step: 0,
      });
    close();
    focusAfterDismissal();
  }
  function entry(id: Guide, primary = false) {
    const { status, step } = progress[id];
    const done = status === "done" && step === 0;
    return (
      <button
        key={id}
        className={"btn guideEntry" + (primary ? " primary" : "")}
        aria-haspopup="dialog"
        aria-description={done ? "已完成，重新查看" : undefined}
        onClick={() => setActive(id)}
      >
        {done ? (
          <Check size={16} />
        ) : id === "splatoon3" ? (
          <img src={gameBadge} width={22} height={22} alt="" />
        ) : (
          <Play size={15} fill="currentColor" />
        )}
        {step > 0 && "继续"}
        {titles[id]}
      </button>
    );
  }
  const onlyGame = pending.length === 1 && pending[0] === "splatoon3";
  const welcome = pending.length > 0 && (
    <section className="guideWelcome" aria-label="入门指南">
      <Filmstrip />
      <div className="guideGreeting">
        <h2>{onlyGame ? "用示例战绩练习复盘" : "欢迎使用回场"}</h2>
        <p>
          {onlyGame
            ? "查看选手配装，核对打工每波的配额。"
            : options.profile.demo
              ? "先试试复盘，不会改动个人档案。"
              : "把战绩和录像放在一起，随时回看。"}
        </p>
      </div>
      <div className="guideChoices">
        {pending.map((id, i) => entry(id, i === 0))}
      </div>
      <button
        className="guideDismiss"
        aria-label="收起入门指南"
        title="收起后可在软件设置中继续"
        onClick={() => {
          pending.forEach((id) =>
            save(id, { ...progress[id], status: "hidden" }),
          );
          focusAfterDismissal();
        }}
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
    const controls: GuideControls = {
      title: titles[active],
      step: progress[active].step,
      move: (step) => save(active, { ...progress[active], step }),
      close,
      skip,
      finish,
    };
    if (active === "splatoon3") {
      return (
        <SplatoonGuide
          {...controls}
          online={options.online}
          profile={options.profile}
          openImport={options.openImport}
          openEdit={options.openEdit}
        />
      );
    }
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
    return <GuideDialog {...controls} lessons={lessons} />;
  }
  return { welcome, settings, dialog: dialog(), close };
}

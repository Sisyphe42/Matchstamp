import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Clapperboard,
  Gamepad2,
  Play,
  X,
} from "lucide-react";
import { Poster } from "./Generic";
import { GuideCoach } from "./GuideCoach";
import {
  appCourse,
  gameCourse,
  titles,
  type Guide,
  type Lesson,
} from "./tourSteps";
import { gameBadge } from "./Stickers";
import type { ImportSite } from "./DataTools";
import type { Profile } from "./model";
import "./tour.css";

const courses = { app: appCourse, splatoon3: gameCourse };
export type Destination = ImportSite | "manual" | "backup";
type Options = {
  profile: Profile;
  online: boolean;
  enter: (course: Guide, step: Lesson) => void;
  exit: (destination?: Destination) => void;
  closeSearch: () => void;
};
type Progress = { status: "pending" | "hidden" | "done"; step: string };
const key = (id: Guide) => "matchreel-onboarding:" + id;
const start = (id: Guide) => courses[id][0].id;
function read(id: Guide): Progress {
  try {
    const value = JSON.parse(localStorage.getItem(key(id)) ?? "null");
    if (["pending", "hidden", "done"].includes(value?.status)) {
      const legacy =
        id === "app"
          ? ["games", "media", "backup"]
          : ["period", "coop", "import"];
      const step =
        typeof value.step === "number" ? legacy[value.step] : value.step;
      if (courses[id].some((s) => s.id === step))
        return { step, status: value.status };
    }
  } catch {
    // Browser preferences can be unavailable even when the archive is readable.
  }
  return { status: "pending", step: start(id) };
}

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

export function useOnboarding({
  profile,
  online,
  enter,
  exit,
  closeSearch,
}: Options) {
  const [progress, setProgress] = useState(() => ({
    app: read("app"),
    splatoon3: read("splatoon3"),
  }));
  const [active, setActive] = useState<{
    guide: Guide;
    index: number;
    restore: boolean;
    visit: number;
  }>();
  const available: Guide[] = profile.game ? ["app"] : ["app", "splatoon3"];
  const pending = available.filter((id) => progress[id].status === "pending");
  function save(id: Guide, value: Progress) {
    setProgress((old) => ({ ...old, [id]: value }));
    try {
      localStorage.setItem(key(id), JSON.stringify(value));
    } catch {
      // Keep in-memory progress when preference storage is unavailable.
    }
  }
  function launch(guide: Guide, index: number, restore: boolean) {
    const step = courses[guide][index];
    save(guide, { status: progress[guide].status, step: step.id });
    if (restore) enter(guide, step);
    setActive({ guide, index, restore, visit: (active?.visit ?? 0) + 1 });
  }
  function entry(id: Guide) {
    const { status, step } = progress[id];
    const index = courses[id].findIndex((s) => s.id === step);
    const done = status === "done" && !index;
    return (
      <button
        key={id}
        type="button"
        className="guideEntry"
        aria-label={(index ? "继续" : "") + titles[id]}
        data-course={id}
        onClick={() => launch(id, index, true)}
      >
        {done ? (
          <Check size={20} />
        ) : id === "app" ? (
          <Clapperboard size={21} />
        ) : (
          <img src={gameBadge} width={25} height={25} alt="" />
        )}
        <span>
          <b>
            {index > 0 && "继续"}
            {titles[id]}
          </b>
          <small>
            {index
              ? index +
                1 +
                " / " +
                courses[id].length +
                " · " +
                courses[id][index].chapter
              : done
                ? "已完成 · 重新练习"
                : id === "app"
                  ? "档案、手记、媒体与复盘"
                  : "对战、分析、打工与导入"}
          </small>
        </span>
        <ArrowUpRight size={16} />
      </button>
    );
  }
  const welcome = !active && pending.length > 0 && (
    <section className="guideWelcome" aria-label="入门指南">
      <Filmstrip />
      <div className="guideGreeting">
        <h2>
          {pending.some((id) => progress[id].step !== start(id))
            ? "继续上次的练习"
            : "跟着回场走一遍"}
        </h2>
        <p>在临时档案里练习，不影响个人记录。</p>
      </div>
      <div className="guideChoices">{pending.map(entry)}</div>
      <button
        className="guideDismiss"
        type="button"
        aria-label="收起入门指南"
        title="收起后可在软件设置中继续"
        onClick={() => {
          pending.forEach((id) =>
            save(id, { ...progress[id], status: "hidden" }),
          );
          document
            .querySelector<HTMLElement>(".toolbar h1")
            ?.focus({ preventScroll: true });
        }}
      >
        <X size={17} />
      </button>
    </section>
  );
  const settings = (
    <div className="settingRow" data-guide="courses">
      <div className="settingInfo">
        <b>入门指南</b>
        <small>跟随页面提示实操，可随时暂停或重选步骤。</small>
      </div>
      <div className="settingControl">
        <div className="settingActions">{available.map(entry)}</div>
      </div>
    </div>
  );
  function coach() {
    if (!active) return null;
    const { guide, index, restore, visit } = active;
    const steps = courses[guide];
    function leave(status?: "hidden" | "done", destination?: Destination) {
      if (status) save(guide, { status, step: start(guide) });
      setActive(undefined);
      exit(destination);
    }
    const action = (to: Destination, label: string) => (
      <button type="button" onClick={() => leave("done", to)}>
        {label}
        <ArrowUpRight size={13} />
      </button>
    );
    return (
      <GuideCoach
        key={visit}
        guide={guide}
        index={index}
        steps={steps}
        restore={restore}
        next={() => {
          if (steps[index].action === "search") closeSearch();
          if (index < steps.length - 1) launch(guide, index + 1, false);
        }}
        jump={(i) => launch(guide, i, true)}
        pause={() => leave()}
        skip={() => leave("hidden")}
        finish={() => leave("done")}
        actions={
          guide === "app" ? (
            <>
              {action("backup", "查看备份与恢复")}
              {!profile.game && (
                <button
                  type="button"
                  onClick={() => {
                    save("app", { status: "done", step: start("app") });
                    launch(
                      "splatoon3",
                      courses.splatoon3.findIndex(
                        (s) => s.id === progress.splatoon3.step,
                      ),
                      true,
                    );
                  }}
                >
                  <Gamepad2 size={16} />
                  斯普拉遁 3 入门
                </button>
              )}
            </>
          ) : (
            <>
              {action("file", "本地文件")}
              {action("manual", "手记一局")}
              {online && (
                <>
                  {action("stat.ink", "stat.ink 同步")}
                  {action("splashcat.ink", "Splashcat 同步")}
                </>
              )}
            </>
          )
        }
      />
    );
  }
  return {
    welcome,
    settings,
    coach: coach(),
  };
}

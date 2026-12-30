import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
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
import { compileSteps, type GamePlugin } from "./plugins/api";
import "./tour.css";

type Course = { id: Guide; title: string; summary: string; steps: Lesson[] };
const app: Course = {
  id: "app",
  title: titles.app,
  summary: "档案、手记、高光与复盘",
  steps: appCourse,
};
const splatoon: Course = {
  id: "splatoon3",
  title: titles.splatoon3,
  summary: "对战、日程、打工与导入",
  steps: gameCourse,
};
function gameCourseFor(id?: string, plugin?: GamePlugin): Course | undefined {
  if (!id) return splatoon;
  if (!plugin?.guide) return;
  return {
    id: `plugin:${plugin.id}:${id}`,
    title: plugin.guide.title,
    summary: plugin.guide.summary,
    steps: compileSteps(plugin),
  };
}

export type Destination = ImportSite | "manual" | "backup";
type Options = {
  profile: Profile;
  plugin?: GamePlugin;
  online: boolean;
  enter: (course: Guide, step: Lesson, sameCourse: boolean) => void;
  exit: (destination?: Destination) => void;
  closeSearch: () => void;
};
type Progress = { status: "pending" | "hidden" | "done"; step: string };
const key = (id: Guide) => "matchreel-onboarding:" + id;
const start = (course: Course) => course.steps[0].id;
function read(course: Course): Progress {
  const { id, steps } = course;
  try {
    const value = JSON.parse(localStorage.getItem(key(id)) ?? "null");
    if (["pending", "hidden", "done"].includes(value?.status)) {
      const legacy =
        id === "app"
          ? ["games", "media", "backup"]
          : id === "splatoon3"
            ? ["period", "coop", "import"]
            : [];
      const step =
        typeof value.step === "number" ? legacy[value.step] : value.step;
      if (steps.some((s) => s.id === step))
        return { step, status: value.status };
    }
  } catch {
    // Browser preferences can be unavailable even when the archive is readable.
  }
  return { status: "pending", step: start(course) };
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
  plugin,
  online,
  enter,
  exit,
  closeSearch,
}: Options) {
  const game = useMemo(
    () => gameCourseFor(profile.game?.id, plugin),
    [profile.game?.id, plugin],
  );
  const [progress, setProgress] = useState<Partial<Record<Guide, Progress>>>(
    {},
  );
  const initial = useMemo(
    () => new Map((game ? [app, game] : [app]).map((c) => [c.id, read(c)])),
    [game],
  );
  function current(course: Course): Progress {
    return progress[course.id] ?? initial.get(course.id) ?? read(course);
  }
  const [active, setActive] = useState<{
    course: Course;
    index: number;
    restore: boolean;
    visit: number;
  }>();
  const [exploring, setExploring] = useState(false);
  const helpLesson =
    active?.course.steps[active.index].action === "help"
      ? (open: boolean) => {
          setExploring(open);
          if (!open) launch(active.course, active.index + 1, false);
        }
      : undefined;
  const available = game ? [app, game] : [app];
  const pending = available.filter((c) => current(c).status === "pending");
  function save(id: Guide, value: Progress) {
    setProgress((old) => ({ ...old, [id]: value }));
    try {
      localStorage.setItem(key(id), JSON.stringify(value));
    } catch {
      // Keep in-memory progress when preference storage is unavailable.
    }
  }
  function launch(course: Course, index: number, restore: boolean) {
    const step = course.steps[index];
    save(course.id, { status: current(course).status, step: step.id });
    if (restore) enter(course.id, step, active?.course.id === course.id);
    setActive({ course, index, restore, visit: (active?.visit ?? 0) + 1 });
  }
  function entry(course: Course) {
    const { id, steps, title, summary } = course;
    const { status, step } = current(course);
    const index = steps.findIndex((s) => s.id === step);
    const done = status === "done" && !index;
    const resume = id === "app" ? "继续 " : "继续";
    const label = index ? resume + title : title;
    return (
      <button
        key={id}
        type="button"
        className="guideEntry"
        aria-label={label}
        data-course={id}
        onClick={() => launch(course, index, true)}
      >
        {done ? (
          <Check size={20} />
        ) : id === "app" ? (
          <i className="brandMark" aria-hidden="true" />
        ) : id === "splatoon3" ? (
          <img src={gameBadge} width={25} height={25} alt="" />
        ) : (
          <Gamepad2 size={21} />
        )}
        <span>
          <b>{label}</b>
          <small>
            {index
              ? index + 1 + " / " + steps.length + " · " + steps[index].chapter
              : done
                ? "已完成 · 重新练习"
                : summary}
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
          {pending.some((c) => current(c).step !== start(c))
            ? "继续上次的练习"
            : "选择入门练习"}
        </h2>
        <p>在临时档案里练习，不影响个人记录。</p>
      </div>
      <div className="guideChoices">{pending.map(entry)}</div>
      <button
        className="guideDismiss"
        type="button"
        aria-label="收起入门指南"
        title="收起后可在「资料与设置」中继续"
        onClick={() => {
          pending.forEach((c) =>
            save(c.id, { ...current(c), status: "hidden" }),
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
  function coach() {
    if (!active) return null;
    const { course, index, restore, visit } = active;
    const { id: guide, steps } = course;
    function leave(status?: "hidden" | "done", destination?: Destination) {
      if (status) save(guide, { status, step: start(course) });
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
        title={course.title}
        index={index}
        steps={steps}
        restore={restore}
        next={() => {
          if (steps[index].action === "search") closeSearch();
          if (index < steps.length - 1) launch(course, index + 1, false);
        }}
        jump={(i) => launch(course, i, true)}
        pause={() => leave()}
        skip={() => leave("hidden")}
        finish={() => leave("done")}
        actions={
          guide === "app" ? (
            <>
              {action("backup", "查看备份与恢复")}
              {game && (
                <button
                  type="button"
                  onClick={() => {
                    save("app", { status: "done", step: start(app) });
                    launch(
                      game,
                      game.steps.findIndex((s) => s.id === current(game).step),
                      true,
                    );
                  }}
                >
                  <Gamepad2 size={16} />
                  {game.title}
                </button>
              )}
            </>
          ) : guide !== "splatoon3" ? (
            action("manual", "手记一局")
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
    appGuide: entry(app),
    gameGuide: game ? entry(game) : null,
    helpLesson,
    coach: exploring ? null : coach(),
  };
}

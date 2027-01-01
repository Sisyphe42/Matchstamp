import { msg } from "./i18n";
import { LanguageShortcut } from "./i18n/LanguageSelect";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { ArrowUpRight, Check, Gamepad2, Play, X } from "lucide-react";
import type { GamePluginModule, GuideCourse } from "../sdk/v3";
import { Poster } from "./Generic";
import { GuideCoach } from "./GuideCoach";
import { appCourse, titles, type Guide, type Lesson } from "./tourSteps";
import type { Profile } from "./model";
import { compileSteps, type GamePlugin } from "./plugins/api";
import "./tour.css";

type Course = {
  id: Guide;
  title: string;
  summary: string;
  steps: Lesson[];
  legacySteps?: readonly string[];
  icon?: string;
  stepTheme?: (step: Lesson) => string;
  finishActions?: ComponentType<{
    online: boolean;
    exit: (destination?: string) => void;
  }>;
};

const app: Course = {
  id: "app",
  get title() { return titles.app; },
  get summary() { return msg("档案、手记、高光与复盘"); },
  steps: appCourse,
  legacySteps: ["games", "media", "backup"],
};

function gameCourseFor(
  profile: Profile,
  plugin?: GamePlugin,
  moduleCourse?: GuideCourse,
): Course | undefined {
  if (moduleCourse) {
    return {
      id: moduleCourse.id,
      title: moduleCourse.title,
      summary: moduleCourse.summary,
      steps: moduleCourse.lessons,
      legacySteps: moduleCourse.legacySteps,
      icon: moduleCourse.icon,
      stepTheme: moduleCourse.stepTheme,
      finishActions: moduleCourse.finishActions,
    };
  }
  if (!profile.game || !plugin?.guide) return;
  return {
    id: `plugin:${plugin.id}:${profile.game.id}`,
    title: plugin.guide.title,
    summary: plugin.guide.summary,
    steps: compileSteps(plugin),
  };
}

export type Destination = string;
type Options = {
  languageRevision: string;
  profile: Profile;
  plugin?: GamePlugin;
  activePlugin?: GamePluginModule;
  online: boolean;
  enter: (course: Guide, step: Lesson, sameCourse: boolean) => void;
  exit: (destination?: Destination) => void;
  closeSearch: () => void;
  notify: (text: string) => void;
};
type Progress = { status: "pending" | "hidden" | "done"; step: string };
const key = (id: Guide) => "matchreel-onboarding:" + id;
const start = (course: Course) => course.steps[0].id;
function read(course: Course): Progress {
  const { id, steps, legacySteps } = course;
  try {
    const value = JSON.parse(localStorage.getItem(key(id)) ?? "null");
    if (["pending", "hidden", "done"].includes(value?.status)) {
      const step =
        typeof value.step === "number"
          ? legacySteps?.[value.step]
          : value.step;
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
  languageRevision,
  profile,
  plugin,
  activePlugin,
  online,
  enter,
  exit,
  closeSearch,
  notify,
}: Options) {
  const moduleCourse = activePlugin?.onboarding?.courses?.[0];
  const game = useMemo(
    () => gameCourseFor(profile, plugin, moduleCourse),
    [profile, plugin, moduleCourse, languageRevision],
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
  const [started, setActive] = useState<{
    course: Course;
    index: number;
    restore: boolean;
    visit: number;
  }>();
  const active = started && game && game.id === started.course.id &&
    game.steps[started.index]?.id === started.course.steps[started.index].id
    ? { ...started, course: game }
    : started;
  const [exploring, setExploring] = useState(false);
  const helpLesson =
    active?.course.steps[active.index].action === "help"
      ? (open: boolean) => {
          setExploring(open);
          if (!open) launch(active.course, active.index + 1, false);
        }
      : undefined;
  useEffect(() => {
    if (!active || active.course.id === "app") return;
    if (game?.id !== active.course.id) {
      setExploring(false);
      setActive(undefined);
      exit();
    }
  }, [active, game?.id, exit]);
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
    const { id, steps, title, summary, icon } = course;
    const { status, step } = current(course);
    const index = steps.findIndex((s) => s.id === step);
    const done = status === "done" && !index;
    const label = index
      ? msg(id === "app" ? "继续 {0}" : "继续{0}", title)
      : title;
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
        ) : icon ? (
          <img src={icon} width={25} height={25} alt="" />
        ) : (
          <Gamepad2 size={21} />
        )}
        <span>
          <b>{label}</b>
          <small>
            {index
              ? index + 1 + " / " + steps.length + " · " + steps[index].chapter
              : done
                ? msg("已完成 · 重新练习")
                : summary}
          </small>
        </span>
        <ArrowUpRight size={16} />
      </button>
    );
  }
  const welcome = !active && pending.length > 0 && (
    <section className="guideWelcome" aria-label={msg("入门指南")}>
      <Filmstrip />
      <div className="guideGreeting">
        <div className="guideHeading">
          <h2>
            {pending.some((c) => current(c).step !== start(c))
              ? msg("继续上次的练习")
              : msg("选择入门练习")}
          </h2>
          <LanguageShortcut notify={notify} />
        </div>
        <p>{msg("在临时档案里练习，不影响个人记录。")}</p>
      </div>
      <div className="guideChoices">{pending.map(entry)}</div>
      <button
        className="guideDismiss"
        type="button"
        aria-label={msg("收起入门指南")}
        title={msg("收起后可在「资料与设置」中继续")}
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
    const FinishActions = course.finishActions;
    const currentStep = steps[index];
    return (
      <GuideCoach
        key={visit}
        guide={guide}
        theme={course.stepTheme?.(currentStep)}
        title={course.title}
        index={index}
        steps={steps}
        restore={restore}
        next={() => {
          if (currentStep.action === "search") closeSearch();
          if (index < steps.length - 1) launch(course, index + 1, false);
        }}
        jump={(i) => launch(course, i, true)}
        pause={() => leave()}
        skip={() => leave("hidden")}
        finish={() => leave("done")}
        actions={
          guide === "app" ? (
            <>
              {action("backup", msg("查看备份与恢复"))}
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
          ) : FinishActions ? (
            <FinishActions
              online={online}
              exit={(dest) => leave("done", dest)}
            />
          ) : (
            action("manual", msg("手记一局"))
          )
        }
      />
    );
  }
  return {
    welcome,
    appGuide: entry(app),
    gameGuide: game ? entry(game) : null,
    coach: exploring ? null : coach(),
    helpLesson,
    paused:
      !active && available.some((c) => current(c).step !== start(c)),
  };
}

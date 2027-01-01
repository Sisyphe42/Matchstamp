import { msg } from "./i18n";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  List,
  MousePointer2,
  Pause,
  RotateCcw,
  SkipForward,
  X,
  Gamepad2,
} from "lucide-react";
import type { Guide, Lesson } from "./tourSteps";
import { findTarget, reopen, surface, visible } from "./tourTargets";
import { useTourLayout, reveal } from "./tourLayout";
import { useTourInput } from "./useTourInput";

type Props = {
  title: string;
  guide: Guide;
  theme?: string;
  steps: Lesson[];
  index: number;
  restore: boolean;
  jump: (index: number) => void;
  next: () => void;
  pause: () => void;
  skip: () => void;
  finish: () => void;
  actions?: ReactNode;
};
type Location = { host: HTMLElement; anchor?: HTMLElement };

export function GuideCoach(props: Props) {
  const step = props.steps[props.index];
  const [location, setLocation] = useState<Location>();
  useLayoutEffect(() => {
    const actions = props.restore ? [...(reopen[step.scene] ?? [])] : [];
    let frame = 0;
    const start = performance.now();
    const abort = new AbortController();
    const prevent = (e: Event) => {
      if (!e.isTrusted || location) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e instanceof KeyboardEvent && e.key === "Escape") props.pause();
    };
    for (const name of ["click", "keydown", "drop"])
      document.addEventListener(name, prevent, {
        capture: true,
        signal: abort.signal,
      });
    function locate() {
      const host = surface();
      if (!host) return;
      const select = actions[0];
      if (select) {
        const trigger = host.querySelector<HTMLElement>(select);
        if (trigger && visible(trigger)) {
          actions.shift();
          trigger.click();
          frame = requestAnimationFrame(locate);
          return;
        }
      }
      const anchor = actions.length ? undefined : findTarget(host, step);
      if (anchor || performance.now() - start > 1800) {
        abort.abort();
        setLocation({ host, anchor });
        return;
      }
      frame = requestAnimationFrame(locate);
    }
    frame = requestAnimationFrame(locate);
    return () => {
      cancelAnimationFrame(frame);
      abort.abort();
    };
  }, [step, props.restore]);
  useLayoutEffect(() => {
    if (!location) return;
    const check = () => {
      const host = surface();
      if (!host) return;
      const anchor = findTarget(host, step);
      if (anchor !== location.anchor || host !== location.host)
        setLocation({ host, anchor });
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    window.addEventListener("resize", check);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", check);
    };
  }, [location, step]);
  if (!location)
    return <div className="tourLayer" data-pending="" aria-hidden="true" />;
  return createPortal(
    <CoachPanel {...props} anchor={location.anchor} />,
    location.host,
  );
}

function CoachPanel({ anchor, ...props }: Props & { anchor?: HTMLElement }) {
  const { guide, steps, index, jump, next, skip, pause, finish, actions } =
    props;
  const step = steps[index];
  const last = step.action === "finish";
  const [menu, toggle] = useState(false);
  const [small, minimize] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const chapters = [...new Set(steps.map((s) => s.chapter))];
  useTourLayout(root, anchor, menu, small);
  const { tip, warning, canConfirm, confirm } = useTourInput(
    root,
    anchor,
    step,
    menu,
    { next, pause, collapse: () => toggle(false) },
  );
  const title = props.title;
  const label = index + 1 + " / " + steps.length;
  const theme = props.theme ?? (guide === "app" ? "app" : "plugin");
  return (
    <div
      ref={root}
      className="tourLayer"
      popover="manual"
      data-theme={theme}
      data-menu={menu}
      data-mini={small}
      data-step={step.id}
      data-final={last}
    >
      <div className="tourCut" aria-hidden="true" />
      <div className="tourHover" aria-hidden="true" hidden />
      <span className="tourCompass" aria-hidden="true" hidden>
        <ArrowRight size={16} strokeWidth={3} />
      </span>
      <section
        className="tourCoach"
        aria-label={title}
        aria-roledescription={msg("交互引导")}
      >
        <div className="tourSurface">
          <div className="tourHead">
            <button
              type="button"
              className="tourMenu"
              aria-label={menu ? msg("收起步骤") : msg("查看全部步骤")}
              aria-expanded={menu}
              onClick={() => {
                minimize(false);
                toggle(!menu);
              }}
            >
              {menu ? <X size={16} /> : <List size={16} />}
              <span>{title}</span>
              <b>{label}</b>
            </button>
            <div className="spacer" />
            {!menu && (
              <button
                type="button"
                className="tourCompact"
                onClick={() => minimize(!small)}
                aria-label={small ? msg("展开提示") : msg("收起提示")}
                title={small ? msg("展开提示") : msg("收起提示")}
              >
                <ChevronRight size={17} />
              </button>
            )}
            <button
              type="button"
              className="tourPause"
              onClick={pause}
              aria-label={msg("暂停引导")}
              title={msg("暂停并退出，保留进度 (Esc)")}
              aria-keyshortcuts="Escape"
            >
              <Pause size={15} fill="currentColor" />
            </button>
          </div>
          <div className="tourLine" aria-hidden="true">
            {steps.map((s, i) => (
              <i
                key={s.id}
                data-progress={
                  i === index ? "now" : i < index ? "past" : "upcoming"
                }
              />
            ))}
          </div>
          {menu ? (
            <>
              <div className="tourContents">
                {chapters.map((chapter, ci) => (
                  <div key={chapter}>
                    <h3>
                      <span>0{ci + 1}</span>
                      {chapter}
                    </h3>
                    {steps.map((s, i) =>
                      s.chapter === chapter ? (
                        <button
                          type="button"
                          key={s.id}
                          aria-current={i === index ? "step" : undefined}
                          onClick={() => jump(i)}
                        >
                          <b>{String(i + 1).padStart(2, "0")}</b>
                          {s.title}
                          <ChevronRight size={15} />
                        </button>
                      ) : null,
                    )}
                  </div>
                ))}
              </div>
              <div className="tourFoot">
                <button type="button" onClick={skip}>
                  {msg("跳过引导")}
                </button>
                <button
                  type="button"
                  className="tourNext"
                  onClick={() => toggle(false)}
                >
                  {msg("继续练习")}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="tourBody" id="tourPrompt">
                <div className="tourChapter">
                  {guide === "app" ? (
                    <i className="brandMark" aria-hidden="true" />
                  ) : (
                    <Gamepad2 size={15} />
                  )}
                  {step.chapter}
                  <span>{msg("练习档案")}</span>
                </div>
                <h2 className="tourTitle" tabIndex={-1}>
                  {anchor ? step.title : msg("当前控件已切换")}
                </h2>
                <p>
                  {anchor
                    ? step.text
                    : msg("可以重新打开这一步，或从目录切换到其他章节。")}
                </p>
              </div>
              {anchor && !last && (
                <div
                  className="tourFeedback"
                  data-warning={warning}
                  role="status"
                >
                  <MousePointer2 size={15} fill="currentColor" />
                  <span>
                    {tip ||
                      (step.next
                        ? msg("跟着提示操作")
                        : msg("在高亮处操作后自动继续"))}
                  </span>
                </div>
              )}
              {last && anchor && actions && (
                <div className="tourActions">{actions}</div>
              )}
              <div className="tourFoot">
                <button
                  type="button"
                  disabled={!index}
                  onClick={() => jump(index - 1)}
                  aria-label={msg("上一步")}
                  title={msg("上一步")}
                >
                  <ChevronLeft size={16} />
                  {msg("上一步")}
                </button>
                {anchor && !last && (
                  <button
                    type="button"
                    className="tourLocate"
                    title={msg("定位到目标")}
                    aria-label={msg("定位到目标")}
                    onClick={() => reveal(anchor)}
                  >
                    <Crosshair size={16} />
                  </button>
                )}
                <div className="spacer" />
                {!last && (
                  <button
                    type="button"
                    className="tourPass"
                    onClick={() => jump(index + 1)}
                    aria-label={msg("跳过这步")}
                  >
                    {msg("跳过")}
                    <SkipForward size={13} />
                  </button>
                )}
                {!anchor ? (
                  <button
                    type="button"
                    className="tourNext"
                    onClick={() => jump(index)}
                  >
                    <RotateCcw size={14} />
                    {msg("重新定位")}
                  </button>
                ) : last ? (
                  <button type="button" className="tourNext" onClick={finish}>
                    {msg("完成")}
                    <Check size={15} />
                  </button>
                ) : (
                  step.next && (
                    <button
                      type="button"
                      className="tourNext"
                      onClick={confirm}
                      disabled={!canConfirm}
                    >
                      {step.next}
                      <ArrowRight size={14} />
                    </button>
                  )
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

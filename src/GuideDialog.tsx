import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Modal } from "./Home";

export type Lesson = {
  name: string;
  title: string;
  text: string;
  content: ReactNode;
};

export type GuideControls = {
  title: string;
  step: number;
  move: (step: number) => void;
  skip: () => void;
  close: () => void;
  finish: () => void;
};

export function GuideDialog({
  title,
  step,
  move,
  skip,
  close,
  finish,
  lessons,
}: GuideControls & { lessons: Lesson[] }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const lesson = lessons[step];
  const last = step === lessons.length - 1;
  useLayoutEffect(() => {
    const headingElement = heading.current!;
    headingElement.closest("dialog")?.scrollTo(0, 0);
    headingElement.focus({ preventScroll: true });
  }, [step]);
  return (
    <Modal title={title} close={close}>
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

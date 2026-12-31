import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { clock, day, duration } from "../../../src/labels";
import { modeName } from "../model/labels";
import { names, type performanceKeys } from "../model/metrics";
import type { Battle } from "../../../src/model";
import { stageLabel } from "./StageGallery";

type Metric = (typeof performanceKeys)[number];

type SeriesProps = {
  battles: Battle[];
  peek?: Battle;
  hoverMatch: (id?: string) => void;
  focusMatch: (id?: string) => void;
  open: (id: string) => void;
};

function matchLabel(b: Battle) {
  return [
    b.time ? day(b.time) + " " + clock(b.time) : "时间待补",
    modeName(b.mode),
    stageLabel(b),
    b.result === "win" ? "胜" : "负",
    b.weapon || "武器待补",
    duration(b.duration),
  ].join(" · ");
}

// Both representations have the same reading order and one Tab stop each.
export function BattleSeries({
  battles,
  peek,
  hoverMatch,
  focusMatch,
  open,
  plot,
}: SeriesProps & {
  plot?: {
    metric: Metric;
    ceiling: number;
    start: number;
    pin: (id: string) => void;
  };
}) {
  const [cursor, setCursor] = useState<string>();
  const stop = battles.find((b) => b.id === cursor) ?? battles[0];

  function clearPreview() {
    focusMatch();
    hoverMatch();
  }

  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    if (i < 0) return;
    let next;
    switch (e.key) {
      case "ArrowLeft":
        next = i - 1;
        break;
      case "ArrowRight":
        next = i + 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = buttons.length - 1;
        break;
      case "Escape":
        clearPreview();
        return;
      default:
        return;
    }
    e.preventDefault();
    buttons[next]?.focus();
  }

  return (
    <div
      className={plot ? "barChart" : "timeline"}
      role="toolbar"
      aria-label={
        (plot ? "逐局" + names[plot.metric] : "逐局结果") + "，从早到晚"
      }
      aria-description="用左右方向键切换，Home 和 End 跳到首尾，回车查看对局。"
      onKeyDown={navigate}
    >
      {battles.map((b, i) => {
        const result = b.result === "win" ? "胜" : "负";
        const index = (plot?.start ?? 0) + i + 1;
        const value = plot && b[plot.metric];
        const label =
          "第 " +
          index +
          " 局 · " +
          matchLabel(b) +
          (plot ? " · " + names[plot.metric] + " " + (value ?? "无数据") : "");
        return (
          <button
            key={b.id}
            className={
              (plot ? "plotBar" : b.result) + (peek === b ? " isPreview" : "")
            }
            tabIndex={stop === b ? 0 : -1}
            aria-label={label}
            title={label}
            aria-haspopup="dialog"
            onPointerDown={() => plot?.pin(b.id)}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") hoverMatch(b.id);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") hoverMatch();
            }}
            onFocus={(e) => {
              setCursor(b.id);
              plot?.pin(b.id);
              if (e.currentTarget.matches(":focus-visible")) focusMatch(b.id);
            }}
            onBlur={clearPreview}
            onClick={() => open(b.id)}
          >
            {plot ? (
              <>
                <i
                  className={b.result}
                  style={{ height: ((value ?? 0) / plot.ceiling) * 100 + "%" }}
                >
                  <b>{value ?? "—"}</b>
                  <span
                    className="barResult"
                    hidden={(value ?? 0) / plot.ceiling < 0.16}
                  >
                    {result}
                  </span>
                </i>
                <small>{index}</small>
              </>
            ) : (
              result
            )}
          </button>
        );
      })}
    </div>
  );
}

export function PerformancePlot({
  metric,
  battles,
  peek,
  ...actions
}: SeriesProps & { metric: Metric }) {
  const plot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [anchor, pin] = useState<string>();
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(plot.current!);
    return () => observer.disconnect();
  }, []);

  // Keep the scale stable across pages and leave room for four-digit turf points.
  const ceiling =
    2 * Math.ceil(Math.max(4, ...battles.map((b) => b[metric] ?? 0)) / 2);
  const capacity = Math.max(
    1,
    Math.floor(width / (metric === "ink" ? 40 : 30)),
  );
  const count = battles.length;
  const size =
    capacity >= count || capacity < 5 ? capacity : Math.floor(capacity / 5) * 5;
  const pages = Math.ceil(count / size);
  // Retain the chosen match when a resize changes page size or a dialog takes focus.
  const index = battles.findIndex((b) => b.id === (peek?.id ?? anchor));
  const page = index < 0 ? 0 : Math.floor((count - 1 - index) / size);
  const end = count - page * size;
  const start = Math.max(0, end - size);
  const visible = battles.slice(start, end);
  const active = peek && visible.includes(peek) ? peek : undefined;

  return (
    <>
      <div className="between row plotHead">
        <h2 aria-live="polite" aria-atomic="true">
          逐局{names[metric]}
        </h2>
        {pages > 1 ? (
          <div className="plotPages">
            <button
              aria-label="查看较早对局"
              aria-disabled={page === pages - 1}
              onClick={() => {
                if (start > 0) pin(battles[start - 1].id);
              }}
            >
              <ChevronLeft size={18} />
            </button>
            <span aria-live="polite" aria-atomic="true">
              {start + 1}–{end} / {count} 局
            </span>
            <button
              aria-label="查看较新对局"
              aria-disabled={page === 0}
              onClick={() => {
                if (end < count) pin(battles[end].id);
              }}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        ) : (
          <span className="muted">最近 {count} 局 · 原值</span>
        )}
      </div>
      <div className="barArea">
        <div className="yAxis" aria-hidden="true">
          <span>{ceiling}</span>
          <span>{ceiling / 2}</span>
          <span>0</span>
        </div>
        <div className="barPlot" ref={plot}>
          <BattleSeries
            {...actions}
            battles={visible}
            peek={active}
            plot={{ metric, ceiling, start, pin }}
          />
        </div>
      </div>
      <div className="plotKey">
        {(!active || width >= 320) && (
          <div className="legend">
            <i />胜 <i />负
          </div>
        )}
        <span className="plotReadout" aria-hidden="true">
          {active
            ? [
                active.result === "win" ? "胜" : "负",
                clock(active.time),
                modeName(active.mode),
                stageLabel(active),
              ].join(" · ")
            : "从早到晚"}
        </span>
      </div>
    </>
  );
}

import { msg } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { Check, GripVertical } from "lucide-react";
import "./orderOptions.css";

export function ordered<T extends string>(
  items: readonly T[],
  saved: unknown,
): T[] {
  const known = Array.isArray(saved)
    ? saved.filter((key): key is T => items.includes(key))
    : [];
  return [...new Set([...known, ...items])];
}

type Drag = {
  pointer: number;
  item: HTMLButtonElement;
  x: number;
  y: number;
  from: number;
  to: number;
  active: boolean;
  timer: number;
};

export function OrderOptions<T extends string>({
  items,
  label,
  hidden,
  onChange,
}: {
  items: T[];
  label: (key: T) => string;
  hidden: string[];
  onChange: (order: T[], hidden: string[]) => void;
}) {
  const drag = useRef<Drag | null>(null);
  const suppress = useRef(false);
  const [target, setTarget] = useState<number>();
  const enabled = items.filter((key) => !hidden.includes(key));
  function move(from: number, to: number) {
    if (to === from || to < 0 || to >= items.length) return;
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next, hidden);
  }
  function clear() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    window.clearTimeout(d.timer);
    d.item.style.removeProperty("translate");
    d.item.removeAttribute("data-moving");
    setTarget(undefined);
  }
  useEffect(() => clear, []);
  return (
    <div className="orderOptions">
      {items.map((key, index) => {
        const checked = !hidden.includes(key);
        const locked = checked && enabled.length === 1;
        return (
          <button
            type="button"
            key={key}
            aria-pressed={checked}
            aria-label={label(key)}
            aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
            data-target={target === index || undefined}
            title={
              locked
                ? msg("至少保留一项，可长按拖动")
                : msg("单击切换，长按拖动或按 Alt + 左右键排序")
            }
            onKeyDown={(e) => {
              if (e.key === "Escape") clear();
              if (!e.altKey || !["ArrowLeft", "ArrowRight"].includes(e.key))
                return;
              e.preventDefault();
              move(index, index + (e.key === "ArrowLeft" ? -1 : 1));
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary || drag.current) return;
              suppress.current = false;
              const item = e.currentTarget;
              item.setPointerCapture(e.pointerId);
              const d: Drag = {
                item,
                pointer: e.pointerId,
                x: e.clientX,
                y: e.clientY,
                from: index,
                to: index,
                active: false,
                timer: window.setTimeout(() => {
                  d.active = true;
                  suppress.current = true;
                  item.dataset.moving = "true";
                }, 300),
              };
              drag.current = d;
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.pointer !== e.pointerId) return;
              const dx = e.clientX - d.x,
                dy = e.clientY - d.y;
              if (!d.active) {
                if (Math.hypot(dx, dy) > 9) {
                  suppress.current = true;
                  clear();
                }
                return;
              }
              d.item.style.translate = dx + "px " + dy + "px";
              const group = d.item.parentElement!;
              let nearest = Infinity;
              d.to = d.from;
              Array.from(group.children).forEach((el, i) => {
                const r = el.getBoundingClientRect();
                const distance = Math.hypot(
                  e.clientX - r.left - r.width / 2 + (el === d.item ? dx : 0),
                  e.clientY - r.top - r.height / 2 + (el === d.item ? dy : 0),
                );
                if (distance < nearest) {
                  nearest = distance;
                  d.to = i;
                }
              });
              setTarget(d.to);
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              if (!d || d.pointer !== e.pointerId) return;
              clear();
              if (d.active) move(d.from, d.to);
            }}
            onPointerCancel={clear}
            onLostPointerCapture={clear}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => {
              if ((e.detail && suppress.current) || locked) return;
              onChange(
                items,
                checked ? [...hidden, key] : hidden.filter((k) => k !== key),
              );
            }}
          >
            <GripVertical size={14} />
            {label(key)}
            <Check size={14} />
          </button>
        );
      })}
    </div>
  );
}

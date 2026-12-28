import type { RefObject } from "react";
import { useLayoutEffect } from "react";
import { placeCoach, type Box } from "./tourPosition";
import { targetBox, viewport } from "./tourTargets";

function rect(
  element: HTMLElement,
  { left, top, width, height }: Box,
  pad = 0,
) {
  Object.assign(element.style, {
    transform: `translate3d(${left - pad}px, ${top - pad}px, 0)`,
    width: width + pad * 2 + "px",
    height: height + pad * 2 + "px",
  });
}

export function reveal(target: HTMLElement) {
  const { top, left, right, bottom, height } = target.getBoundingClientRect();
  const v = viewport();
  const box = targetBox(target, v);
  const fixed = target.closest(".rail, .sheetTitle, .dt-heading, .dt-save");
  const margin = fixed ? 8 : 84;
  if (
    top < v.top + margin ||
    left < 6 ||
    bottom > v.top + v.height - 22 ||
    right > v.width - 6 ||
    box.height < height - 1 ||
    box.width < Math.min(target.offsetWidth, v.width - 24) - 1
  ) {
    target.scrollIntoView({
      block: fixed ? "nearest" : height > v.height * 0.56 ? "start" : "center",
      inline: "nearest",
      behavior: "instant",
    });
  }
}

export function useTourLayout(
  layer: RefObject<HTMLDivElement | null>,
  anchor: HTMLElement | undefined,
  expanded: boolean,
  collapsed: boolean,
) {
  useLayoutEffect(() => {
    const root = layer.current!;
    // A manual popover keeps the guide above the active native dialog while
    // its controls remain in the dialog's focus tree.
    if (root.showPopover) root.showPopover();
    return () => {
      if (root.hidePopover && root.matches(":popover-open")) root.hidePopover();
    };
  }, [layer]);

  useLayoutEffect(() => {
    const root = layer.current!;
    const card = root.querySelector<HTMLElement>(".tourCoach")!;
    const frame = root.querySelector<HTMLElement>(".tourCut")!;
    const outline = root.querySelector<HTMLElement>(".tourHover")!;
    const arrow = root.querySelector<HTMLElement>(".tourCompass")!;
    let box: Box | undefined;
    let frameId = 0;
    let pointerFrame = 0;
    let until = 0;
    let mouse: { x: number; y: number } | undefined;
    let hover: HTMLElement | undefined;
    function compass() {
      if (!mouse || !box || expanded || collapsed) {
        arrow.hidden = true;
        return;
      }
      const { x, y } = mouse;
      const dx = Math.max(box.left - x, Math.min(0, box.left + box.width - x));
      const dy = Math.max(box.top - y, Math.min(0, box.top + box.height - y));
      const distance = Math.hypot(dx, dy);
      const overCard = card.matches(":hover");
      arrow.hidden = distance < 35 || overCard || !box.width || !box.height;
      root.dataset.near = String(distance < 65 && !overCard);
      if (!arrow.hidden)
        arrow.style.transform = `translate3d(${x - 11}px, ${y - 11}px, 0) rotate(${Math.atan2(dy, dx)}rad) translateX(26px)`;
    }
    function draw() {
      frameId = 0;
      const v = viewport();
      root.style.setProperty("--vh", v.height + "px");
      root.style.setProperty("--vw", v.width + "px");
      root.dataset.layout =
        v.height < 470 && v.width > 510
          ? "landscape"
          : v.height < 655 ||
              (v.height < 820 &&
                ["roster", "bucket", "crew", "wave"].includes(
                  root.dataset.step ?? "",
                ))
            ? "compact"
            : "regular";
      box = anchor && targetBox(anchor, v);
      let focusBox: Box | undefined;
      if (anchor) {
        const focus = anchor.contains(document.activeElement)
          ? document.activeElement
          : anchor.querySelector('[aria-describedby="tourPrompt"]');
        if (focus instanceof HTMLElement) focusBox = targetBox(focus, v);
      }
      const missing = !box || box.height < 1 || box.width < 1;
      root.dataset.lost = String(missing);
      if (box && !missing) rect(frame, box, 5);
      if (hover?.isConnected && hover !== anchor && !expanded) {
        const sub = targetBox(hover, v);
        rect(outline, sub, 1);
        outline.hidden = !sub.width || !sub.height;
      } else outline.hidden = true;
      const w = card.offsetWidth,
        h = card.offsetHeight;
      const placement =
        !box || expanded || missing
          ? {
              side: "dock",
              left: v.left + (v.width - w) / 2,
              top: v.top + (v.height - h) / 2,
              tip: 0,
            }
          : placeCoach(v, box, w, h, focusBox);
      card.style.left = Math.round(placement.left) + "px";
      card.style.top = Math.round(placement.top) + "px";
      card.dataset.side = placement.side;
      card.style.setProperty("--tip", placement.tip + "px");
      compass();
      if (performance.now() < until) schedule();
    }
    function schedule() {
      if (!frameId) frameId = requestAnimationFrame(draw);
    }
    function settling() {
      until = performance.now() + 350;
      schedule();
    }
    function pointer(e: PointerEvent) {
      mouse =
        e.pointerType === "mouse" ? { x: e.clientX, y: e.clientY } : undefined;
      if (!mouse) {
        arrow.hidden = true;
        return;
      }
      if (!pointerFrame)
        pointerFrame = requestAnimationFrame(() => {
          pointerFrame = 0;
          compass();
        });
    }
    function leave() {
      mouse = undefined;
      arrow.hidden = true;
    }
    function selection() {
      hover =
        root.parentElement?.querySelector<HTMLElement>("[data-tour-hover]") ??
        undefined;
      schedule();
    }
    const resize = new ResizeObserver(schedule);
    resize.observe(card);
    if (anchor) {
      resize.observe(anchor);
      if (!expanded) reveal(anchor);
    }
    draw();
    settling();
    const events = new AbortController();
    const opts = { passive: true, capture: true, signal: events.signal };
    window.addEventListener("scroll", schedule, opts);
    window.addEventListener("resize", settling, opts);
    window.visualViewport?.addEventListener("resize", settling, opts);
    window.visualViewport?.addEventListener("scroll", schedule, opts);
    document.addEventListener("pointermove", pointer, opts);
    document.documentElement.addEventListener("pointerleave", leave, opts);
    document.addEventListener("transitionrun", settling, opts);
    document.addEventListener("animationstart", settling, opts);
    document.addEventListener("tourhighlight", selection, opts);
    selection();
    return () => {
      events.abort();
      resize.disconnect();
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(pointerFrame);
    };
  }, [anchor, expanded, collapsed, layer]);
}

import { getLanguage, msg } from "./i18n";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Lesson } from "./tourSteps";
import { describe, hit, keyboardTargets, visible } from "./tourTargets";
import { reveal } from "./tourLayout";

type Events = {
  next: () => void;
  pause: () => void;
  collapse: () => void;
};

export function useTourInput(
  layer: RefObject<HTMLDivElement | null>,
  anchor: HTMLElement | undefined,
  step: Lesson,
  menu: boolean,
  events: Events,
) {
  const language = getLanguage();
  const [tip, setTip] = useState("");
  const [warning, warn] = useState("");
  const [ready, setReady] = useState(false);
  const callbacks = useRef(events);
  useLayoutEffect(() => {
    callbacks.current = events;
  });
  const writing = step.action === "write";
  const search = step.action === "search";
  const text = writing || search;
  const field = anchor instanceof HTMLInputElement ? anchor : undefined;
  function confirm() {
    if (writing) field?.form?.requestSubmit();
    else if (step.action === "gear") {
      anchor
        ?.closest("dialog")
        ?.querySelector<HTMLButtonElement>(".pcCloseBtn")
        ?.click();
    } else if (step.action === "stage-card") {
      anchor
        ?.closest("dialog")
        ?.querySelector<HTMLButtonElement>(".sheetTitle button")
        ?.click();
    } else callbacks.current.next();
  }
  useLayoutEffect(() => {
    const root = layer.current!;
    const abort = new AbortController();
    const opts = { signal: abort.signal, capture: true };
    warn("");
    delete root.dataset.nudge;
    root.dataset.aim = "false";
    let advanced = false;
    let nudgeTimer = 0;
    let focused: HTMLElement | undefined;
    const inCard = (el: Element) => root.contains(el);
    const choices = () =>
      anchor && !menu ? keyboardTargets(step, anchor) : [];
    const buttons = () =>
      [
        ...root.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
      ].filter(visible);
    const options = choices();
    const startTime =
      step.action === "scrub"
        ? (options[0] as HTMLInputElement)?.value
        : undefined;
    const temp = new Map<HTMLElement, string | null>();
    const described = options[0];
    const description = described?.getAttribute("aria-describedby");
    for (const el of options) {
      if (
        el.tabIndex < 0 &&
        (step.action === "wave" || step.action === "gear")
      ) {
        temp.set(el, el.getAttribute("tabindex"));
        el.tabIndex = 0;
      }
    }
    if (described) described.setAttribute("aria-describedby", "tourPrompt");
    function advance() {
      if (advanced) return;
      advanced = true;
      callbacks.current.next();
    }
    function block(e: Event) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    function hint(message: string) {
      clearTimeout(nudgeTimer);
      warn(message);
      root.dataset.nudge = "true";
      nudgeTimer = window.setTimeout(() => {
        delete root.dataset.nudge;
        warn("");
      }, 2400);
    }
    function point(el?: HTMLElement) {
      if (focused !== el) {
        if (el) {
          clearTimeout(nudgeTimer);
          delete root.dataset.nudge;
          warn("");
        }
        focused?.removeAttribute("data-tour-hover");
        focused = el;
        if (el && el !== anchor) el.dataset.tourHover = "";
        root.dataset.aim = String(!!el);
        if (!text) setTip(el ? describe(step, el) : "");
        document.dispatchEvent(new Event("tourhighlight"));
      }
    }
    function highlight(e: Event) {
      if (!(e.target instanceof Element) || menu || !anchor) return;
      point(inCard(e.target) ? undefined : hit(step, anchor, e.target));
    }
    function input() {
      if (!field || !text) return;
      const filled = !!field.value.trim();
      const results = !!document.querySelector(
        ".findHits button:not(:disabled)",
      );
      setReady(filled && (!search || results));
      setTip(
        !filled
          ? msg("在高亮输入框内输入文字")
          : search
            ? results
              ? msg("找到了匹配项，按回车继续")
              : msg("没有匹配项，试试「推进」")
            : msg("按回车，或直接保存到练习档案"),
      );
    }
    function submit(e: Event) {
      if (
        writing &&
        field &&
        e.target === field.form &&
        field.value.trim() &&
        !menu
      ) {
        advance();
        return;
      }
      if (
        !writing &&
        !menu &&
        anchor &&
        e.target instanceof HTMLFormElement &&
        e.target.contains(anchor)
      ) {
        advance();
        return;
      }
      if (!inCard(e.target as Element)) {
        block(e);
        if (writing) hint(msg("先给这条记录写个标题"));
      }
    }
    function guard(e: Event) {
      if (!(e.target instanceof Element) || inCard(e.target)) return;
      const el = e.target;
      const item = anchor && !menu ? hit(step, anchor, el) : undefined;
      const save =
        writing &&
        el.closest("button")?.type === "submit" &&
        el.closest("form") === field?.form;
      const closeKit =
        (step.action === "gear" && el.closest(".pcCloseBtn")) ||
        (step.action === "stage-card" &&
          el.closest("dialog .sheetTitle button"));
      if (!menu && (item || save || closeKit) && step.action !== "finish") {
        if (step.action === "help") return;
        if (step.action === "read") {
          block(e);
          if (e.type === "click") advance();
          return;
        }
        if (step.action === "wave") block(e);
        if (e.type !== "click" || save) return;
        if (closeKit) {
          advance();
          return;
        }
        if (!item) return;
        if (step.action === "loss" && !item.classList.contains("lose")) {
          block(e);
          hint(msg("这是胜局。试试标着「负」的格子。"));
        } else if (
          step.action === "wave" &&
          Number(item.dataset.delivered) >= Number(item.dataset.quota)
        ) {
          hint(msg("这波已经达标了。找交付量低于配额的一行。"));
        } else if (
          !text &&
          ![
            "scrub",
            "gear",
            "period",
            "select",
            "stage-card",
            "rotation-mode",
          ].includes(step.action ?? "")
        ) {
          advance();
        }
        return;
      }
      block(e);
      if (e.type === "click") {
        if (menu) callbacks.current.collapse();
        else if (anchor) {
          reveal(anchor);
          hint(
            step.action === "finish"
              ? msg("选一个入口，或点击完成")
              : msg("跟着箭头，试试高亮的区域"),
          );
        }
      }
    }
    function changed(e: Event) {
      if (
        menu ||
        !anchor ||
        !(e.target instanceof Element) ||
        !anchor.contains(e.target)
      )
        return;
      if (step.action === "period" && e.type === "change") {
        if ((e.target as HTMLSelectElement).value === "all") advance();
        else hint(msg("要比较不同日期，请选「全部日期」"));
      }
      if (step.action === "select" && e.type === "change") {
        if ((e.target as HTMLSelectElement).value) advance();
        else hint(msg("选一个默认值继续练习"));
      }
      if (step.action === "rotation-mode" && e.type === "change") {
        if ((e.target as HTMLSelectElement).value === "event") advance();
        else hint(msg("选择「活动比赛」查看多场次时间轴"));
      }
      if (text && e.type === "input") {
        if (search) setReady(false);
        requestAnimationFrame(() => {
          if (!abort.signal.aborted) input();
        });
      }
      if (step.action === "scrub") {
        if (e.type === "input")
          requestAnimationFrame(() => {
            if (!abort.signal.aborted)
              setTip(describe(step, e.target as HTMLElement));
          });
        if (
          e.type === "change" ||
          (e.type === "keyup" &&
            (e.target as HTMLInputElement).value !== startTime)
        )
          advance();
      }
    }
    function keys(e: KeyboardEvent) {
      if (e.isComposing || !(e.target instanceof Element)) return;
      if (e.key === "Escape") {
        block(e);
        if (menu) callbacks.current.collapse();
        else callbacks.current.pause();
        return;
      }
      if (e.key === "Tab") {
        block(e);
        const list = [...choices(), ...buttons()];
        const i = list.indexOf(document.activeElement as HTMLElement);
        const next =
          list[
            i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + list.length) % list.length
          ];
        next?.focus();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        block(e);
        if (menu) return;
        if (step.id === "search") anchor?.click();
        else hint(msg("到搜索步骤时再试 Ctrl + K"));
        return;
      }
      if (menu || !anchor) return;
      if (
        step.action === "help" &&
        (e.key === "?" || e.key === "？") &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        block(e);
        anchor.click();
        return;
      }
      if (
        step.id === "mark" &&
        e.key.toLowerCase() === "m" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        block(e);
        anchor.click();
        return;
      }
      if (inCard(e.target)) return;
      if (text && e.key === "Enter" && e.target === field) {
        block(e);
        if (
          search &&
          field?.value.trim() &&
          document.querySelector(".findHits button:not(:disabled)")
        )
          advance();
        else if (writing) field?.form?.requestSubmit();
        else hint(msg("试着输入「推进」再继续"));
      }
      if (step.action === "wave" && (e.key === "Enter" || e.key === " ")) {
        block(e);
        hit(step, anchor, e.target)?.click();
      }
      if (
        step.action === "wave" &&
        (e.key === "ArrowDown" || e.key === "ArrowUp")
      ) {
        block(e);
        options[
          options.indexOf(e.target as HTMLElement) +
            (e.key === "ArrowDown" ? 1 : -1)
        ]?.focus();
      }
    }
    // A newly opened card can fire pointerover under a stationary pointer.
    // Keep keyboard feedback until the user actually moves or taps.
    document.addEventListener("pointermove", highlight, opts);
    document.addEventListener("pointerdown", highlight, opts);
    document.addEventListener("focusin", highlight, opts);
    for (const event of [
      "click",
      "dblclick",
      "pointerdown",
      "mousedown",
      "auxclick",
    ])
      document.addEventListener(event, guard, opts);
    document.addEventListener("keydown", keys, opts);
    if (step.action === "scrub")
      document.addEventListener("keyup", changed, opts);
    document.addEventListener("cancel", block, opts);
    document.addEventListener("drop", block, opts);
    document.addEventListener("dragover", block, opts);
    document.addEventListener("input", changed, opts);
    // Let controlled selects commit the user's choice before advancing.
    document.addEventListener("change", changed, { signal: abort.signal });
    document.addEventListener("submit", submit, opts);
    if (text) input();
    const initial =
      (menu
        ? root.querySelector<HTMLElement>('[aria-current="step"]')
        : described) ??
      root.querySelector<HTMLElement>(".tourNext, .tourTitle");
    initial?.focus({ preventScroll: true });
    if (menu) initial?.scrollIntoView({ block: "nearest" });
    return () => {
      abort.abort();
      clearTimeout(nudgeTimer);
      focused?.removeAttribute("data-tour-hover");
      for (const [el, old] of temp) {
        if (old === null) el.removeAttribute("tabindex");
        else el.setAttribute("tabindex", old);
      }
      if (description) described?.setAttribute("aria-describedby", description);
      else described?.removeAttribute("aria-describedby");
    };
  }, [layer, anchor, step, menu, text, field, search, writing, language]);
  return {
    tip: warning || tip,
    warning: !!warning,
    canConfirm: !text || ready,
    confirm,
  };
}

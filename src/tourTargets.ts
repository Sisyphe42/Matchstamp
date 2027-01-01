import { msg } from "./i18n";
import type { Lesson, Scene } from "./tourSteps";
import { visibleBox, type Box } from "./tourPosition";

export function surface(): HTMLElement {
  return (
    document.querySelector<HTMLElement>(
      "dialog[open]:not(:has(dialog[open]))",
    ) ?? document.querySelector<HTMLElement>(".shell")!
  );
}

export function visible(node: HTMLElement) {
  return (
    !!node.getClientRects().length &&
    getComputedStyle(node).visibility !== "hidden"
  );
}

export function findTarget(root: HTMLElement, step: Lesson) {
  const matches = [...root.querySelectorAll<HTMLElement>(step.target)].filter(
    visible,
  );
  if (step.action === "gear") {
    const preferred = step.id === "kit" ? ".coopWeapons" : ".pcGearGrid";
    return matches.find((el) => el.matches(preferred)) ?? matches[0];
  }
  if (step.id === "jump")
    return matches.find((el) => el.dataset.fresh === "true") ?? matches[0];
  return matches[0];
}

// Only re-open views when jumping to a step. Never replay a save or import.
export const reopen: Partial<Record<Scene, string[]>> = {
  player: [".rosterPlayerBtn"],
  crew: [".coopCrewTable .rosterPlayerBtn"],
  bookmark: ['[data-guide="mark"]'],
  cards: ['[data-guide="cards"]'],
  failed: ['[data-guide="failed"]'],
  matrix: ['[data-guide="matrix"]'],
  "stage-card": [
    '.rotationTimeline > li:first-child .rotationSlot[data-group="bankara_challenge"] .rotationMap',
  ],
  "rotations-coop": ['[data-guide="rotation-coop"]'],
  review: [".dt-drop"],
};

export function viewport(): Box {
  const v = window.visualViewport;
  return {
    left: v?.offsetLeft ?? 0,
    top: v?.offsetTop ?? 0,
    width: Math.min(
      document.documentElement.clientWidth,
      v?.width ?? window.innerWidth,
    ),
    height: v?.height ?? window.innerHeight,
  };
}

export function targetBox(anchor: HTMLElement, view: Box) {
  let box = visibleBox(anchor.getBoundingClientRect(), view);
  for (
    let node = anchor.parentElement;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node);
    if (style.overflowX !== "visible" || style.overflowY !== "visible")
      box = visibleBox(box, node.getBoundingClientRect());
    if (node instanceof HTMLDialogElement) break;
  }
  return box;
}

const hitSelectors: Partial<Record<NonNullable<Lesson["action"]>, string>> = {
  wave: "[data-quota]",
  players: ".rosterRowClickable",
  loss: "button",
  scrub: 'input[type="range"]',
  matrix: "button.ia-link",
  stage: ".rotationMap",
  "stage-card": ".stageLine > button",
  gear: ".pcMainOrb, .pcSubOrb, .pcGearCol, .pcGearVisual, .pcWeaponShowcase",
};

export function hit(step: Lesson, anchor: HTMLElement, el: Element) {
  if (!anchor.contains(el)) return;
  const selector = step.action && hitSelectors[step.action];
  const item = selector ? el.closest<HTMLElement>(selector) : anchor;
  if (item && anchor.contains(item)) return item;
}

export function describe(step: Lesson, el: HTMLElement): string {
  const read = (selector: string) =>
    el.querySelector(selector)?.textContent?.trim() ?? "";
  switch (step.action) {
    case "select":
      return (
        el.getAttribute("aria-label") +
        " · " +
        (el as HTMLSelectElement).selectedOptions[0]?.textContent
      );
    case "wave": {
      const diff = Number(el.dataset.delivered) - Number(el.dataset.quota);
      return (
        "WAVE " +
        el.dataset.wave +
        "　" +
        el.dataset.delivered +
        " / " +
        el.dataset.quota +
        (diff < 0
          ? msg("　还差 {0} 枚", -diff)
          : diff
            ? msg("　超出 {0} 枚", diff)
            : msg("　刚好达标"))
      );
    }
    case "players":
      return [read(".rosterPlayerName"), el.dataset.summary]
        .filter(Boolean)
        .join("　");
    case "loss":
      return (
        el.getAttribute("aria-label")?.split(" · ").slice(2, 6).join(" · ") ??
        ""
      );
    case "matrix":
      return el.title;
    case "stage":
      return el.getAttribute("aria-label") ?? "";
    case "stage-card":
      return [...el.querySelectorAll("span, strong")]
        .map((n) => n.textContent?.trim())
        .filter(Boolean)
        .join("　");
    case "rotation-mode":
      return (
        (el.getAttribute("aria-label") ?? "") +
        " · " +
        ((el as HTMLSelectElement).selectedOptions[0]?.textContent ?? "")
      );
    case "gear": {
      const piece = read(".pcGearPieceName");
      if (piece)
        return [read(".pcGearSlotTag"), piece].filter(Boolean).join("　");
      return el.title || read(".pcWeaponName");
    }
    case "shift":
      return read(".coopStageName") + " · " + read(".coopOutcomeText");
    case "scrub":
      return el.getAttribute("aria-valuetext") ?? "";
    default:
      return "";
  }
}

export function keyboardTargets(step: Lesson, anchor: HTMLElement) {
  const items: HTMLElement[] =
    step.action === "wave"
      ? [...anchor.querySelectorAll<HTMLElement>("[data-quota]")]
      : step.action === "gear"
        ? [
            ...anchor.querySelectorAll<HTMLElement>(
              ".pcMainOrb,.pcSubOrb,.pcGearVisual",
            ),
          ]
        : step.action === "matrix"
          ? [
              ...anchor.querySelectorAll<HTMLElement>(
                "button.ia-link:not(:disabled)",
              ),
            ]
          : step.action === "stage"
            ? [...anchor.querySelectorAll<HTMLElement>(".rotationMap")]
            : step.action === "stage-card"
              ? [
                  ...anchor.querySelectorAll<HTMLElement>(
                    ".stageLine > button:not(:disabled)",
                  ),
                ]
              : anchor.matches("input,button,select")
            ? [anchor]
            : [
                ...anchor.querySelectorAll<HTMLElement>(
                  'button:not([disabled],[tabindex="-1"]),input,select',
                ),
              ];
  if (step.action === "scrub")
    return items.filter((i) => i.tagName === "INPUT");
  if (step.action === "read" || step.action === "finish") return [];
  return items.filter(visible);
}

export type Box = { left: number; top: number; width: number; height: number };

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(n, max));
}

export function visibleBox(target: Box, viewport: Box): Box {
  const left = clamp(
    target.left,
    viewport.left,
    viewport.left + viewport.width,
  );
  const top = clamp(target.top, viewport.top, viewport.top + viewport.height);
  return {
    left,
    top,
    width: Math.max(
      0,
      Math.min(target.left + target.width, viewport.left + viewport.width) -
        left,
    ),
    height: Math.max(
      0,
      Math.min(target.top + target.height, viewport.top + viewport.height) -
        top,
    ),
  };
}

// Prefer a side with enough room for the entire coach. On short screens
// keep the accessible part of the target as large as possible.
export function placeCoach(
  view: Box,
  target: Box,
  width: number,
  height: number,
  priority?: Box,
) {
  const pad = 10,
    gap = 19;
  const x = target.left + target.width / 2,
    y = target.top + target.height / 2;
  const left = view.left + pad,
    top = view.top + pad;
  const right = view.left + view.width - pad - width;
  const bottom = view.top + view.height - pad - height;
  const cx = clamp(x - width / 2, left, right),
    cy = clamp(y - height / 2, top, bottom);
  const horizontal = [
    { side: "right", left: target.left + target.width + gap, top: cy },
    { side: "left", left: target.left - gap - width, top: cy },
  ];
  const vertical = [
    { side: "bottom", left: cx, top: target.top + target.height + gap },
    { side: "top", left: cx, top: target.top - gap - height },
  ];
  const choices =
    view.width >= 840 || view.height < 460
      ? [...horizontal, ...vertical]
      : [...vertical, ...horizontal];
  const choice = choices.find(
    (a) => a.left >= left && a.left <= right && a.top >= top && a.top <= bottom,
  );
  if (!choice) {
    const active = priority?.height ? priority : target;
    const above = active.top + active.height / 2 > view.top + view.height / 2;
    return {
      side: "dock",
      left: cx,
      top: above ? top : Math.max(top, bottom),
      tip: 0,
    };
  }
  const sideways = choice.side === "right" || choice.side === "left";
  return {
    ...choice,
    tip: sideways
      ? clamp(y - choice.top, 24, height - 24)
      : clamp(x - choice.left, 24, width - 24),
  };
}

import {
  Bookmark,
  ChartSpline,
  Flag,
  Link2,
  Sparkles,
  Scissors,
} from "lucide-react";
import { resolveGamePlugin } from "./host/registry/builtins";
import type { Cue } from "./reelTimeline";

const glyph: Record<string, typeof Flag> = {
  review: Sparkles,
  cut: Scissors,
  mark: Bookmark,
  graph: ChartSpline,
  link: Link2,
  finish: Flag,
};

export function CueIcon({ cue, gameId }: { cue: Cue; gameId?: string }) {
  const { kind, title } = cue;
  if (Object.hasOwn(glyph, kind)) {
    const Icon = glyph[kind];
    return (
      <Icon
        aria-hidden
        size={17}
        strokeWidth={3}
        fill={kind === "mark" || kind === "finish" ? "currentColor" : "none"}
      />
    );
  }
  const customMap = gameId
    ? resolveGamePlugin(gameId).media?.cueIcons
    : undefined;
  const Custom =
    customMap && Object.hasOwn(customMap, kind) ? customMap[kind] : undefined;
  if (Custom) return <Custom kind={kind} title={title} size={17} />;
  return <Flag aria-hidden size={17} strokeWidth={3} />;
}

import splats from "@hacceuee/s3-pixel-icons/UI Icons/Splats.png";
import splatted from "@hacceuee/s3-pixel-icons/UI Icons/Splatted.png";
import squid from "@hacceuee/s3-pixel-icons/UI Icons/Inkling.png";
import octo from "@hacceuee/s3-pixel-icons/UI Icons/Octoling.png";
import medal from "@hacceuee/s3-pixel-icons/UI Icons/Gold Medal.png";
import turf from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Turf War.png";
import {
  Bookmark,
  ChartSpline,
  Flag,
  Link2,
  Sparkles,
  Scissors,
} from "lucide-react";
import type { Cue } from "./reelTimeline";

const art = { kill: splats, death: splatted, start: turf, result: medal };
const glyph = {
  review: Sparkles,
  cut: Scissors,
  mark: Bookmark,
  graph: ChartSpline,
  link: Link2,
  finish: Flag,
};

export function CueIcon({ cue }: { cue: Cue }) {
  const { kind, title } = cue;
  const count =
    kind === "kill" ? ["", "", "双杀", "三杀", "四杀"].indexOf(title) : -1;
  if (kind === "switch")
    return (
      <span aria-hidden className="cue-swap">
        <img src={squid} alt="" />
        <img src={octo} alt="" />
      </span>
    );
  if (
    kind === "review" ||
    kind === "cut" ||
    kind === "mark" ||
    kind === "link" ||
    kind === "graph" ||
    kind === "finish"
  ) {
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
  return (
    <span
      aria-hidden
      className="cue-art"
      data-streak={count > 1 ? count : undefined}
    >
      <img src={art[kind]} alt="" />
    </span>
  );
}

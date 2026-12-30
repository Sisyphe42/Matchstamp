import splats from "./splatAssets/battleUI/splats.png";
import splatted from "./splatAssets/battleUI/splatted.png";
import squid from "./splatAssets/battleUI/squid.png";
import octo from "./splatAssets/battleUI/octo.png";
import medal from "./splatAssets/medal/IconMedal_00.png";
import turf from "./splatAssets/battleUI/regular.png";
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

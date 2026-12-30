import { modeName } from "./labels";
import zones from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Splat Zones.png";
import tower from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Tower Control.png";
import rainmaker from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Rainmaker.png";
import clams from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Clam Blitz.png";
import turf from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Turf War.png";
import tricolor from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Tricolor Turf War.png";

const badges = new Map([
  ["真格区域", zones],
  ["真格塔楼", tower],
  ["真格鱼虎", rainmaker],
  ["真格蛤蜊", clams],
  ["涂地对战", turf],
  ["三色夺宝", tricolor],
]);
export function RuleIcon({
  mode,
  decorative,
}: {
  mode: string;
  decorative?: boolean;
}) {
  const name = modeName(mode);
  const src = badges.get(name);
  return src ? (
    <img
      className="ruleIcon"
      src={src}
      alt=""
      title={decorative ? undefined : name}
    />
  ) : null;
}

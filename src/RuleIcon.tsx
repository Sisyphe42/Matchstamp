import { modeName } from "./labels";
import zones from "./splatAssets/battleUI/area.png";
import tower from "./splatAssets/battleUI/yagura.png";
import rainmaker from "./splatAssets/battleUI/hoko.png";
import clams from "./splatAssets/battleUI/asari.png";
import turf from "./splatAssets/battleUI/regular.png";
import tricolor from "./splatAssets/battleUI/tricolor.png";
import event from "./splatAssets/battleUI/event.png";

const badges = new Map([
  ["真格区域", zones],
  ["真格塔楼", tower],
  ["真格鱼虎", rainmaker],
  ["真格蛤蜊", clams],
  ["涂地对战", turf],
  ["三色夺宝", tricolor],
  ["活动比赛", event],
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

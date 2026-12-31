import { msg } from "../i18n";
import splats from "../assets/splatAssets/battleUI/splats.png";
import splatted from "../assets/splatAssets/battleUI/splatted.png";
import squid from "../assets/splatAssets/battleUI/squid.png";
import octo from "../assets/splatAssets/battleUI/octo.png";
import medal from "../assets/splatAssets/medal/IconMedal_00.png";
import turf from "../assets/splatAssets/battleUI/regular.png";

const art: Record<string, string> = {
  kill: splats,
  death: splatted,
  start: turf,
  result: medal,
};

export function SplatoonCueIcon({
  kind,
  title,
}: {
  kind: string;
  title: string;
  size?: number;
}) {
  if (kind === "switch")
    return (
      <span aria-hidden className="cue-swap">
        <img src={squid} alt="" />
        <img src={octo} alt="" />
      </span>
    );
  const src = Object.hasOwn(art, kind) ? art[kind] : undefined;
  if (!src) return null;
  const count =
    kind === "kill"
      ? ["", "", msg("双杀"), msg("三杀"), msg("四杀")].indexOf(title)
      : -1;
  return (
    <span
      aria-hidden
      className="cue-art"
      data-streak={count > 1 ? count : undefined}
    >
      <img src={src} alt="" />
    </span>
  );
}

export const splatoonCueIcons = {
  kill: SplatoonCueIcon,
  death: SplatoonCueIcon,
  switch: SplatoonCueIcon,
  start: SplatoonCueIcon,
  result: SplatoonCueIcon,
};

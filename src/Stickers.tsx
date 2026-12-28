import names from "./weaponNames.json";
import { resolveOfficialWeaponImage } from "./splatAssets";
import splats from "@hacceuee/s3-pixel-icons/UI Icons/Splats.png";
import splatted from "@hacceuee/s3-pixel-icons/UI Icons/Splatted.png";
import squid from "@hacceuee/s3-pixel-icons/UI Icons/Inkling.png";
import charge from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Special Charge Up.png";
import ink from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Turf War.png";
export { default as gameBadge } from "@hacceuee/s3-pixel-icons/Game Selection Icons/Splatoon 3.png";

// Use full names only. Never substitute another weapon in the same class.
const paths = import.meta.glob<string>(
  [
    "../node_modules/@hacceuee/s3-pixel-icons/Weapons/*/*.png",
    "!../node_modules/@hacceuee/s3-pixel-icons/Weapons/Grizzco/*.png",
  ],
  { eager: true, import: "default", query: "?url" },
);
const grizzcoPaths = import.meta.glob<string>(
  "../node_modules/@hacceuee/s3-pixel-icons/Weapons/Grizzco/*.png",
  { eager: true, import: "default", query: "?url" },
);
const GRIZZCO_ALIASES: Record<string, string[]> = {
  "Grizzco Blaster": ["熊先生印章爆破枪", "熊泡", "grizzcoblaster", "kuma_blaster"],
  "Grizzco Brella": ["熊先生印章防空伞", "熊伞", "grizzcobrella", "kuma_shelter"],
  "Grizzco Charger": ["熊先生印章狙击枪", "熊狙", "grizzcocharger", "kuma_charger"],
  "Grizzco Dualies": ["熊先生印章机动枪", "熊双", "grizzcodualies", "kuma_maneuver"],
  "Grizzco Roller": ["熊先生印章滚筒", "熊滚", "grizzcoroller", "kuma_roller"],
  "Grizzco Slosher": ["熊先生印章泼桶", "熊桶", "grizzcoslosher", "kuma_slosher"],
  "Grizzco Splatana": ["熊先生印章刮水刀", "熊刀", "grizzcosplatana", "kuma_wiper"],
  "Grizzco Stringer": ["熊先生印章猎鱼弓", "熊弓", "grizzcostringer", "kuma_stringer"],
  "Random Rotation": ["随机武器", "随机", "?", "random", "randomrotation"],
  "Golden Rotation": ["黄金随机", "金随机", "??", "goldenrandom", "goldenrotation"],
};
const normalize = (s: string) =>
  s.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
const weapons = new Map<string, string>();
for (const [path, src] of Object.entries(paths)) {
  const stem = path.split("/").pop()!.slice(0, -4);
  if (!Object.hasOwn(names, stem)) continue;
  for (const alias of [stem, ...names[stem as keyof typeof names]])
    weapons.set(normalize(alias), src);
}
for (const [path, src] of Object.entries(grizzcoPaths)) {
  const stem = path.split("/").pop()!.slice(0, -4);
  const aliases = GRIZZCO_ALIASES[stem];
  if (!aliases) continue;
  for (const alias of [stem, ...aliases])
    weapons.set(normalize(alias), src);
}
const metrics = [splats, squid, splatted, charge, ink];
export function StatSticker({ index }: { index: number }) {
  return <img className="statSticker" src={metrics[index]} alt="" />;
}
export function RandomWeaponMark({
  gold = false,
  size = 20,
}: {
  gold?: boolean;
  size?: number;
}) {
  return (
    <svg
      className={"hiWeapon randomWeaponMark" + (gold ? " gold" : "")}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ width: size, height: size }}
    >
      <text
        x="12"
        y="18.5"
        textAnchor="middle"
        fill={gold ? "#ffd026" : "#2af250"}
        fontFamily="Archivo Black, sans-serif"
        fontSize={gold ? "15" : "20"}
        fontWeight="900"
      >
        {gold ? "??" : "?"}
      </text>
    </svg>
  );
}

export function WeaponSticker({
  name,
  inline = false,
}: {
  name: string;
  inline?: boolean;
}) {
  const key = normalize(name);
  if (
    key === "?" ||
    key === "random" ||
    key === "randomrotation" ||
    key === "随机武器" ||
    key === "随机"
  ) {
    return <RandomWeaponMark />;
  }
  if (
    key === "??" ||
    key === "goldenrandom" ||
    key === "goldenrotation" ||
    key === "黄金随机" ||
    key === "金随机"
  ) {
    return <RandomWeaponMark gold />;
  }
  const official = resolveOfficialWeaponImage(name);
  if (official) {
    return (
      <img
        className={(inline ? "inlineWeapon" : "weaponSticker") + " hiWeapon"}
        alt=""
        src={official}
      />
    );
  }
  const src = weapons.get(key);
  return src ? (
    <img
      className={inline ? "inlineWeapon" : "weaponSticker"}
      alt=""
      src={src}
    />
  ) : null;
}

import names from "./weaponNames.json";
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
const normalize = (s: string) =>
  s.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
const weapons = new Map<string, string>();
for (const [path, src] of Object.entries(paths)) {
  const stem = path.split("/").pop()!.slice(0, -4);
  if (!Object.hasOwn(names, stem)) continue;
  for (const alias of [stem, ...names[stem as keyof typeof names]])
    weapons.set(normalize(alias), src);
}
const metrics = [splats, squid, splatted, charge, ink];
export function StatSticker({ index }: { index: number }) {
  return <img className="statSticker" src={metrics[index]} alt="" />;
}
export function WeaponSticker({
  name,
  inline = false,
}: {
  name: string;
  inline?: boolean;
}) {
  const src = weapons.get(normalize(name));
  return src ? (
    <img
      className={inline ? "inlineWeapon" : "weaponSticker"}
      alt=""
      src={src}
    />
  ) : null;
}

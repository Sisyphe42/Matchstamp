import { randomSlot } from "./coopRotation";
import { randomWeapon, rareRandomWeapon } from "./previewImages";
import { resolveOfficialWeaponImage } from "./splatAssets";
import splats from "./splatAssets/battleUI/splats.png";
import splatted from "./splatAssets/battleUI/splatted.png";
import squid from "./splatAssets/battleUI/squid.png";
import charge from "./splatAssets/skill/SpecialIncrease_Up.png";
import ink from "./splatAssets/battleUI/regular.png";
export { default as gameBadge } from "./splatAssets/battleUI/game.png";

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
    <img
      className={"hiWeapon randomWeaponMark" + (gold ? " gold" : "")}
      src={gold ? rareRandomWeapon : randomWeapon}
      width={size}
      height={size}
      alt=""
    />
  );
}

export function WeaponSticker({
  name,
  inline = false,
}: {
  name: string;
  inline?: boolean;
}) {
  const slot = randomSlot(name);
  if (slot) return <RandomWeaponMark gold={slot === "rare"} />;
  const official = resolveOfficialWeaponImage(name);
  return official ? (
    <img
      className={(inline ? "inlineWeapon" : "weaponSticker") + " hiWeapon"}
      alt=""
      src={official}
    />
  ) : null;
}

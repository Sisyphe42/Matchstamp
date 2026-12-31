import { randomSlot } from "../model/coopRotation";
import { randomWeapon, rareRandomWeapon } from "../assets/previewImages";
import { resolveOfficialWeaponImage } from "../assets/splatAssets";
import splats from "../assets/splatAssets/battleUI/splats.png";
import splatted from "../assets/splatAssets/battleUI/splatted.png";
import squid from "../assets/splatAssets/battleUI/squid.png";
import charge from "../assets/splatAssets/skill/SpecialIncrease_Up.png";
import ink from "../assets/splatAssets/battleUI/regular.png";
export { default as gameBadge } from "../assets/splatAssets/battleUI/game.png";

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

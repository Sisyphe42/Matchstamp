import { randomWeapon, rareRandomWeapon } from "./previewImages";
import { resolveOfficialWeaponImage } from "./splatAssets";
import splats from "@hacceuee/s3-pixel-icons/UI Icons/Splats.png";
import splatted from "@hacceuee/s3-pixel-icons/UI Icons/Splatted.png";
import squid from "@hacceuee/s3-pixel-icons/UI Icons/Inkling.png";
import charge from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Special Charge Up.png";
import ink from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Turf War.png";
export { default as gameBadge } from "@hacceuee/s3-pixel-icons/Game Selection Icons/Splatoon 3.png";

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
  const key = name.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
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
    key === "random(rare)" ||
    key === "随机武器(稀有)" ||
    key === "goldenrandom" ||
    key === "goldenrotation" ||
    key === "黄金随机" ||
    key === "金随机"
  ) {
    return <RandomWeaponMark gold />;
  }
  const official = resolveOfficialWeaponImage(name);
  return official ? (
    <img
      className={(inline ? "inlineWeapon" : "weaponSticker") + " hiWeapon"}
      alt=""
      src={official}
    />
  ) : null;
}

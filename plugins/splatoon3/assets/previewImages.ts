import cast from "./art/fes-pc-hero-main.png";
import city from "./art/world-pc-description_img.png";
import splash from "./art/index-pc-battle-ink-7.png";

export { default as srGoldenEgg } from "./splatAssets/coopUI/gold-ikura.png";
export { default as srPowerEgg } from "./splatAssets/coopUI/ikura.png";
export { default as srRescue } from "./splatAssets/coopUI/rescue-squid.png";
export { default as srRescued } from "./splatAssets/coopUI/rescued-squid.png";
export { default as srRescueOcto } from "./splatAssets/coopUI/rescue-octo.png";
export { default as srRescuedOcto } from "./splatAssets/coopUI/rescued-octo.png";
export { default as srRegular } from "./splatAssets/coopUI/coop.png";
export { default as srBigRun } from "./splatAssets/coopUI/big-run.png";
export { default as srEggstra } from "./splatAssets/coopUI/team-contest.png";
export { default as srTide } from "./splatAssets/coopUI/wave-bg.png";
export { default as srMeterCoho } from "./splatAssets/coopUI/cohozuna.png";
export { default as srMeterHoro } from "./splatAssets/coopUI/horrorboros.png";
export { default as srMeterMegalo } from "./splatAssets/coopUI/megalodontia.png";
export { default as srMeterTrium } from "./splatAssets/coopUI/triumvirate.png";
export { default as srHazardMax } from "./splatAssets/badge/Badge_CoopClearDangerRateMax.png";
export { default as randomWeapon } from "./splatAssets/coopUI/random.png";
export { default as rareRandomWeapon } from "./splatAssets/coopUI/random-rare.png";
export { default as leap } from "./art/index-pc-battle-img_2.png";
export { default as salmonLogo } from "./splatAssets/coopUI/salmon-run.png";

export const poster = { cast, city, splash };
export const pictures = import.meta.glob<string>(
  [
    "./splatAssets/{gear,npl,badge,medal,brand,skill,subspe,weapon,coop,coopEnemy,coopSkin}/*.png",
    "./splatAssets/coopUI/Wsp_*.png",
    "./stages/{Vss,Cop}_*.webp",
    "./art/index-pc-battle-ink-*.png",
  ],
  { eager: true, import: "default", query: "?url" },
);

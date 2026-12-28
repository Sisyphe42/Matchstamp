import type { CSSProperties } from "react";
import { kingNames } from "./coopRecording";
import { lobbyName } from "./labels";
import {
  resolveCoopEnemyImage,
  resolveCoopScaleImage,
  resolveCrownImage,
  resolveMedalImage,
  resolveOfficialSpecialImage,
  resolveOfficialSubImage,
} from "./splatAssets";

// Ability chunk icons (no frames)
import ability2x from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - 2x Ability.png";
import abilityBombResist from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Bomb Resist.png";
import abilityComeback from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Comeback.png";
import abilityDropRoller from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Drop Roller.png";
import abilityHaunt from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Haunt.png";
import abilityInkRecovery from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Ink Recovery.png";
import abilityInkResist from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Ink Resist.png";
import abilityIntensify from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Intensify Action.png";
import abilityLde from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Last Ditch Effort.png";
import abilityMainSaver from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Main Saver.png";
import abilityNinjaSquid from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Ninja Squid.png";
import abilityObjectShredder from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Object Shredder.png";
import abilityOpeningGambit from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Opening Gambit.png";
import abilityQuickRespawn from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Quick Respawn.png";
import abilityQuickJump from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Quick Super Jump.png";
import abilityRespawnPunisher from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Respawn Punisher.png";
import abilityRunSpeed from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Run Speed Up.png";
import abilitySpecialCharge from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Special Charge Up.png";
import abilitySpecialPower from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Special Power Up.png";
import abilitySpecialSaver from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Special Saver.png";
import abilityStealthJump from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Stealth Jump.png";
import abilitySubPower from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Sub Power Up.png";
import abilitySubSaver from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Sub Saver.png";
import abilitySwimSpeed from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Swim Speed Up.png";
import abilityTenacity from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Tenacity.png";
import abilityThermalInk from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Thermal Ink.png";
import abilityUnassigned from "@hacceuee/s3-pixel-icons/Chunks Icons/No Frames/Chunk - Unassigned.png";

// Lobby & role icons
import lobbyAnarchy from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Anarchy.png";
import lobbyChallenge from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Challenge.png";
import lobbyPrivate from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Private Battle.png";
import lobbySplatfest from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Splatfest.png";
import lobbyTurf from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Turf War.png";
import lobbyX from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/X Battles.png";
import roleAttacker from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Tricolor Attacker.png";
import roleDefender from "@hacceuee/s3-pixel-icons/Game Modes & Lobby Icons/Tricolor Defender.png";

// UI icons (medals, crowns)
import uiGoldMedal from "@hacceuee/s3-pixel-icons/UI Icons/Gold Medal.png";
import uiSilverMedal from "@hacceuee/s3-pixel-icons/UI Icons/Silver Medal.png";
import uiXCrown from "@hacceuee/s3-pixel-icons/UI Icons/Top 500 X-Battle (Embellished).png";
import uiFestCrown from "@hacceuee/s3-pixel-icons/UI Icons/100x Win (Embellished).png";

// Salmon Run mode, scales, tides, stages
import srRegular from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Salmon Run Menu.png";
import srBigRun from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Big Run.png";
import srEggstra from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Eggstra Work Icon.png";
import srGoldScale from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Gold Scale.png";
import srSilverScale from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Silver Scale.png";
import srBronzeScale from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Bronze Scale.png";
import srTideHigh from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Tide - High.png";
import srTideMid from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Tide - Mid.png";
import srTideLow from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Tide - Low.png";
import srTideNightHigh from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Tide - Night High.png";
import srTideNightMid from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Tide - Night Mid.png";
import srTideNightLow from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Tide - Night Low.png";
import srMeterCoho from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Coho Meter 5.png";
import srMeterHoro from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Horo Meter 5.png";
import srMeterMegalo from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Megalo Meter 5.png";
import srMeterTrium from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Triumvirate 5.png";
import srHazardMax from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Hazard MAX.png";

import stageHydroplant from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Gone Fission Hydroplant.png";
import stageSockeye from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Sockeye Station.png";
import stageSpawning from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Spawning Grounds.png";
import stageMarooners from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Marooner's Bay.png";
import stageJammin from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Jammin' Salmon Junction.png";
import stageSmokeyard from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Salmonid Smokeyard.png";
import stageBonerattle from "@hacceuee/s3-pixel-icons/Salmon Run Icons/Bonerattle Arena.png";

// Salmon Run bosses & kings
import bossBigShot from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Big Shot.png";
import bossCohozuna from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Cohozuna.png";
import bossDrizzler from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Drizzler.png";
import bossFishStick from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Fish Stick.png";
import bossFlipper from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Flipper Flopper.png";
import bossFlyfish from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Flyfish.png";
import bossGoldie from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Goldie.png";
import bossGriller from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Griller.png";
import bossHorrorboros from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Horrorboros.png";
import bossMaws from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Maws.png";
import bossMegalodontia from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Megalodontia.png";
import bossScrapper from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Scrapper.png";
import bossSlamminLid from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Slammin' Lid.png";
import bossSteelEel from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Steel Eel.png";
import bossSteelhead from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Steelhead.png";
import bossStinger from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Stinger.png";
import bossTriumvirate from "@hacceuee/s3-pixel-icons/Salmon Run Bosses/Triumvirate.png";

// Sub weapons
import subAutobomb from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Autobomb.png";
import subBeakon from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Beakon.png";
import subBurstBomb from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Burst Bomb.png";
import subCurlingBomb from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Curling Bomb.png";
import subFizzyBomb from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Fizzy Bomb.png";
import subInkMine from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Ink Mine.png";
import subLineMarker from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Line Marker.png";
import subPointSensor from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Point Sensor.png";
import subSplashWall from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Splash Wall.png";
import subSplatBomb from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Splat Bomb.png";
import subSprinkler from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Sprinkler.png";
import subSuctionBomb from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Suction Bomb.png";
import subTorpedo from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Torpedo.png";
import subToxicMist from "@hacceuee/s3-pixel-icons/Subs & Specials/Sub - Toxic Mist.png";

// Special weapons
import spBigBubbler from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Big Bubbler.png";
import spBooyahBomb from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Booyah Bomb.png";
import spCrabTank from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Crab Tank.png";
import spInkStorm from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Ink Storm.png";
import spInkVac from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Ink Vac.png";
import spInkjet from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Inkjet.png";
import spKillerWail from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Killer Way 5-0.png";
import spKraken from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Kraken.png";
import spReefslider from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Reefslider.png";
import spScreen from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Splattercolor Screen.png";
import spSuperChump from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Super Chump.png";
import spTacticooler from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Tacticooler.png";
import spTentaMissiles from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Tenta Missles.png";
import spTripleInkstrike from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Triple Inkstrike.png";
import spTripleSplashdown from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Triple Splashdown.png";
import spTrizooka from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Trizooka.png";
import spUltraStamp from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Ultra Stamp.png";
import spWaveBreaker from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Wave Breaker.png";
import spZipcaster from "@hacceuee/s3-pixel-icons/Subs & Specials/Special - Zipcaster.png";

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_'"’·\-()（）]/gu, "");

const ABILITY_ENTRIES: [string[], string][] = [
  [["回归", "反扑", "comeback"], abilityComeback],
  [["忍者鱿鱼", "鱿鱼忍者", "ninjasquid"], abilityNinjaSquid],
  [["隐身跳跃", "stealthjump"], abilityStealthJump],
  [["游泳速度提升", "游速", "swimspeedup"], abilitySwimSpeed],
  [["人类移动速度提升", "走速", "runspeedup"], abilityRunSpeed],
  [["超级跳跃时间缩短", "快跳", "quicksuperjump"], abilityQuickJump],
  [
    ["副武器影响减轻", "防爆", "subresistanceup", "bombdefenseup", "bombresist"],
    abilityBombResist,
  ],
  [
    ["对手墨汁影响减轻", "安全鞋", "inkresistanceup", "inkresist"],
    abilityInkResist,
  ],
  [["主武器效率提升", "主省", "inksavermain", "mainsaver"], abilityMainSaver],
  [["副武器效率提升", "副省", "inksaversub", "subsaver"], abilitySubSaver],
  [["墨汁回复力提升", "墨回", "inkrecoveryup", "inkrecovery"], abilityInkRecovery],
  [
    ["特殊武器增加量提升", "大招增加", "specialchargeup"],
    abilitySpecialCharge,
  ],
  [["特殊武器减少量降低", "大招减少", "specialsaver"], abilitySpecialSaver],
  [["特殊武器性能提升", "大招性能", "specialpowerup"], abilitySpecialPower],
  [["副武器性能提升", "副性能", "subpowerup"], abilitySubPower],
  [["复活时间缩短", "复短", "quickrespawn"], abilityQuickRespawn],
  [["行动强化", "intensifyaction"], abilityIntensify],
  [["对物体攻击力提升", "对物", "objectshredder"], abilityObjectShredder],
  [["最后冲刺", "lastditcheffort"], abilityLde],
  [["开局冲刺", "openinggambit"], abilityOpeningGambit],
  [["逆境强化", "tenacity"], abilityTenacity],
  [["热力墨汁", "热感墨汁", "thermalink"], abilityThermalInk],
  [["复仇", "haunt"], abilityHaunt],
  [["复活惩罚", "复生惩罚", "respawnpunisher"], abilityRespawnPunisher],
  [["受身术", "droproller"], abilityDropRoller],
  [["追加装备能力倍增", "abilitydoubler", "2xability"], ability2x],
];

const ABILITY_MAP = new Map<string, string>();
for (const [aliases, src] of ABILITY_ENTRIES) {
  for (const a of aliases) ABILITY_MAP.set(norm(a), src);
}

export function abilityIconUrl(name?: string): string | undefined {
  if (!name) return undefined;
  return ABILITY_MAP.get(norm(name));
}

export function AbilityIcon({
  name,
  size = 18,
  className = "",
}: {
  name?: string;
  size?: number;
  className?: string;
}) {
  const src = abilityIconUrl(name) || abilityUnassigned;
  return (
    <img
      className={"pxIcon abilityPxIcon " + className}
      src={src}
      alt=""
      title={name || "空槽"}
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

const LOBBY_MAP: Record<string, string> = {
  bankara_open: lobbyAnarchy,
  bankara_challenge: lobbyAnarchy,
  xmatch: lobbyX,
  regular: lobbyTurf,
  splatfest_open: lobbySplatfest,
  splatfest_pro: lobbySplatfest,
  splatfest_challenge: lobbySplatfest,
  event: lobbyChallenge,
  private: lobbyPrivate,
};

export function LobbyIcon({
  lobby,
  size = 16,
}: {
  lobby: string;
  size?: number;
}) {
  const src = LOBBY_MAP[lobby];
  if (!src) return null;
  return (
    <img
      className="pxIcon lobbyPxIcon"
      src={src}
      alt=""
      title={lobbyName(lobby)}
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function MedalIcon({
  tier,
  size = 16,
}: {
  tier: "gold" | "silver";
  size?: number;
}) {
  const official = resolveMedalImage(tier);
  return (
    <img
      className={
        (official ? "hiIcon medalPxIcon " : "pxIcon medalPxIcon ") + tier
      }
      src={official || (tier === "gold" ? uiGoldMedal : uiSilverMedal)}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function CrownIcon({
  crown,
  size = 18,
}: {
  crown?: string;
  size?: number;
}) {
  if (!crown) return null;
  const isFest = /fest|100|333/i.test(crown);
  const official = resolveCrownImage(crown);
  return (
    <img
      className={official ? "hiIcon crownPxIcon" : "pxIcon crownPxIcon"}
      src={official || (isFest ? uiFestCrown : uiXCrown)}
      alt="皇冠"
      title={isFest ? "祭典皇冠" : "X 皇冠"}
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function RoleIcon({
  role,
  size = 15,
}: {
  role: string;
  size?: number;
}) {
  const lower = role.toLowerCase();
  const src =
    lower === "attacker" || lower.includes("进攻")
      ? roleAttacker
      : lower === "defender" || lower.includes("防守")
        ? roleDefender
        : undefined;
  if (!src) return null;
  return (
    <img
      className="pxIcon rolePxIcon"
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function RankTierIcon({
  kind,
  size = 18,
}: {
  kind: "anarchy" | "x" | "fest" | "event";
  size?: number;
}) {
  const src =
    kind === "x"
      ? lobbyX
      : kind === "fest"
        ? lobbySplatfest
        : kind === "event"
          ? lobbyChallenge
          : lobbyAnarchy;
  return (
    <img
      className="pxIcon rankPxIcon"
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function CoopRuleIcon({
  rule,
  size = 16,
}: {
  rule: "regular" | "big_run" | "eggstra_work";
  size?: number;
}) {
  const src =
    rule === "big_run"
      ? srBigRun
      : rule === "eggstra_work"
        ? srEggstra
        : srRegular;
  return (
    <img
      className="pxIcon coopRulePxIcon"
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function EggIcon({
  kind,
  size = 16,
}: {
  kind: "golden" | "power";
  size?: number;
}) {
  if (kind === "golden") {
    return (
      <svg
        className="eggSvgIcon golden"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        aria-hidden="true"
        style={{ width: size, height: size, flexShrink: 0 }}
      >
        <circle cx="12" cy="12" r="10.5" fill="#f7e300" stroke="#181512" strokeWidth="1.5" />
        <path
          d="M7.4 13.8c1-2.5 3.3-4.6 5.9-5.1 2.2-.4 3.5.7 3.7 2.2.2 1.8-1.1 3.7-2.7 4.7-1.2.7-2.1 1-1.9 1.6.1.4 1 .5 1.9.3-1 .9-2.8 1.2-4 .4-1.4-.9-1.5-2.6-.5-4.1"
          fill="none"
          stroke="#181512"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="13.8" cy="11.2" r="1.35" fill="#181512" />
      </svg>
    );
  }
  return (
    <svg
      className="eggSvgIcon power"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ width: size, height: size, flexShrink: 0 }}
    >
      <path
        d="M2.5 14.5c2.2 4 6.2 6.2 10.6 5.6 4.7-.6 8.3-4.2 8.4-8.8.1-4-2.8-7.4-6.9-7.4-4 0-7.2 3.1-7.4 7.1-.1 1.6-1.8 3.2-4.7 3.5Z"
        fill="#242322"
      />
      <circle cx="14.2" cy="11.2" r="6.3" fill="#ff5a14" />
      <circle cx="15.8" cy="9.4" r="2.2" fill="#ffc43b" />
    </svg>
  );
}

export function ScaleIcon({
  kind,
  size = 16,
}: {
  kind: "gold" | "silver" | "bronze";
  size?: number;
}) {
  const official = resolveCoopScaleImage(kind);
  const src =
    official ||
    (kind === "gold"
      ? srGoldScale
      : kind === "silver"
        ? srSilverScale
        : srBronzeScale);
  return (
    <img
      className={(official ? "hiIcon scaleHiIcon " : "pxIcon scalePxIcon ") + kind}
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function GradeDeltaArrow({
  delta,
  size = 15,
}: {
  delta?: number;
  size?: number;
}) {
  const dir = delta == null || delta === 0 ? "flat" : delta > 0 ? "up" : "down";
  const color = dir === "up" ? "#e9f22b" : "#9c9a92";
  const rot = dir === "down" ? 180 : dir === "flat" ? 90 : 0;
  return (
    <svg
      className={"gradeDeltaArrow " + dir}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ width: size, height: size, transform: `rotate(${rot}deg)`, flexShrink: 0 }}
    >
      <path d="M12 2 21 11.5h-4.5V21H14v-3.5h-4V21H7.5v-9.5H3L12 2Z" fill={color} />
    </svg>
  );
}

export function TideIcon({
  tide,
  night = false,
  size = 16,
}: {
  tide?: string;
  night?: boolean;
  size?: number;
}) {
  if (!tide) return null;
  const src =
    tide === "high"
      ? night
        ? srTideNightHigh
        : srTideHigh
      : tide === "low"
        ? night
          ? srTideNightLow
          : srTideLow
        : tide === "normal"
          ? night
            ? srTideNightMid
            : srTideMid
          : undefined;
  if (!src) return null;
  return (
    <img
      className={"pxIcon tidePxIcon" + (night ? " night" : "")}
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function SalmometerIcon({
  king,
  size = 18,
}: {
  king?: string;
  size?: number;
}) {
  const k = king ? norm(king) : "";
  const src =
    k.includes("辰龙") || k.includes("horrorboros") || k.includes("tatsu")
      ? srMeterHoro
      : k.includes("巨颚") || k.includes("megalodontia") || k.includes("joe")
        ? srMeterMegalo
        : k.includes("头目联合") || k.includes("triumvirate")
          ? srMeterTrium
          : srMeterCoho;
  return (
    <img
      className="pxIcon salmometerPxIcon"
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function HazardMaxIcon({ size = 16 }: { size?: number }) {
  return (
    <img
      className="pxIcon hazardPxIcon"
      src={srHazardMax}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function RescueIcon({
  kind,
  size = 16,
}: {
  kind: "rescue" | "rescued";
  size?: number;
}) {
  if (kind === "rescue") {
    return (
      <svg
        className="rescueSvgIcon rescue"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        aria-hidden="true"
        style={{ width: size, height: size, flexShrink: 0 }}
      >
        <path
          d="M9.5 4.2c-2.6 0-4.7 2-4.7 4.7 0 1.4.4 2.8 1.2 4.1L4 17.5l3.2-1.1 1.4 2.1 1.7-2.2 1.8 1.5.5-2.6c1.1-1.3 1.6-3.1 1.6-4.7 0-3.5-2.1-6.3-4.7-6.3Z"
          fill="#f4f3ee"
        />
        <circle cx="8.1" cy="9.6" r="1.15" fill="#181512" />
        <circle cx="11.3" cy="9.6" r="1.15" fill="#181512" />
        <circle cx="17.8" cy="15.2" r="4.1" fill="#ff5a14" />
        <circle cx="17.8" cy="15.2" r="1.8" fill="#181512" />
      </svg>
    );
  }
  return (
    <svg
      className="rescueSvgIcon rescued"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ width: size, height: size, flexShrink: 0 }}
    >
      <circle cx="10.2" cy="12" r="7.2" fill="none" stroke="#f4f3ee" strokeWidth="3.6" />
      <path d="M5.5 7.2 14.9 16.8M14.9 7.2 5.5 16.8" stroke="#ff5a14" strokeWidth="2" />
      <path d="M18.2 7.5 22 12l-3.8 4.5" fill="none" stroke="#f4f3ee" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const COOP_STAGE_ENTRIES: [string[], string][] = [
  [["麦年海洋发电所", "gonefissionhydroplant", "shakeup"], stageHydroplant],
  [["新卷堡", "sockeyestation", "aramaki"], stageSockeye],
  [["鲑坝", "spawninggrounds", "dam"], stageSpawning],
  [["生筋子系统交流道遗址", "生筋子学院", "jamminsalmonjunction", "sujiko"], stageJammin],
  [["漂浮落难船", "漂浮巨轮", "maroonersbay", "donburako"], stageMarooners],
  [["时不知鲑烟熏工房", "salmonidsmokeyard", "tokishirazu"], stageSmokeyard],
  [["鲑鱼心脏斗技场", "bonerattlearena", "donpiko"], stageBonerattle],
];
const COOP_STAGE_MAP = new Map<string, string>();
for (const [aliases, src] of COOP_STAGE_ENTRIES) {
  for (const a of aliases) COOP_STAGE_MAP.set(norm(a), src);
}

export function CoopStageIcon({
  stage,
  size = 18,
}: {
  stage?: string;
  size?: number;
}) {
  if (!stage) return null;
  const src = COOP_STAGE_MAP.get(norm(stage));
  if (!src) return null;
  return (
    <img
      className="pxIcon coopStagePxIcon"
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

const COOP_BOSS_ENTRIES: [string[], string][] = [
  [["横纲", "cohozuna", "yokozuna"], bossCohozuna],
  [["辰龙", "horrorboros", "tatsu"], bossHorrorboros],
  [["巨颚", "megalodontia", "joe"], bossMegalodontia],
  [["头目联合", "triumvirate"], bossTriumvirate],
  [["炸弹鱼", "爆弹", "steelhead", "bakudan"], bossSteelhead],
  [["垫肩飞鱼", "flyfish", "katapad"], bossFlyfish],
  [["铁板鱼", "scrapper", "teppan"], bossScrapper],
  [["蛇鱼", "steeleel", "hebi"], bossSteelEel],
  [["高塔鱼", "高塔", "stinger", "tower"], bossStinger],
  [["鼹鼠鱼", "maws", "mogura"], bossMaws],
  [["蝙蝠鱼", "drizzler", "koumori"], bossDrizzler],
  [["柱鱼", "fishstick", "hashira"], bossFishStick],
  [["潜水鱼", "潜鱼", "flipperflopper", "diver"], bossFlipper],
  [["铁球鱼", "bigshot", "tekkyu"], bossBigShot],
  [["锅盖鱼", "slamminlid", "nabebuyta", "nabebuta"], bossSlamminLid],
  [["烤架鱼", "griller"], bossGriller],
  [["金鲑鱼", "goldie"], bossGoldie],
  [["泥鲑鱼", "泥鲑鱼喷发", "mudmouth"], bossGoldie],
  [["走私鱼", "走私鱼来袭", "直升机鲑鱼", "chinook"], bossFlyfish],
];
const COOP_BOSS_MAP = new Map<string, string>();
for (const [aliases, src] of COOP_BOSS_ENTRIES) {
  for (const a of aliases) COOP_BOSS_MAP.set(norm(a), src);
}

export function CoopBossIcon({
  name,
  size = 20,
}: {
  name?: string;
  size?: number;
}) {
  if (!name) return null;
  const kings = kingNames(name);
  if (kings.length > 1) {
    return (
      <span
        className="coopTrioIcons"
        title={name}
        role="img"
        aria-label={name}
        style={{ display: "inline-flex", alignItems: "center", gap: 2, flexShrink: 0 }}
      >
        {kings.map((k) => {
          const url = resolveCoopEnemyImage(k);
          return url ? (
            <img
              key={k}
              className="hiIcon coopBossHiIcon"
              src={url}
              alt=""
              width={size}
              height={size}
              style={{ width: size, height: size } as CSSProperties}
            />
          ) : null;
        })}
      </span>
    );
  }
  const official = resolveCoopEnemyImage(name);
  if (official) {
    return (
      <img
        className="hiIcon coopBossHiIcon"
        src={official}
        alt=""
        title={name}
        width={size}
        height={size}
        style={{ width: size, height: size } as CSSProperties}
      />
    );
  }
  const src = COOP_BOSS_MAP.get(norm(name));
  if (!src) return null;
  return (
    <img
      className="pxIcon coopBossPxIcon"
      src={src}
      alt=""
      title={name}
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

const SUB_ENTRIES: [string[], string][] = [
  [["斯普拉炸弹", "三角雷", "splatbomb", "splashbomb"], subSplatBomb],
  [["吸盘炸弹", "吸盘雷", "suctionbomb", "kyubanbomb"], subSuctionBomb],
  [["快速炸弹", "水球", "burstbomb", "quickbomb"], subBurstBomb],
  [["冰壶炸弹", "冰壶", "curlingbomb"], subCurlingBomb],
  [["机器人炸弹", "小鸡雷", "autobomb", "robotbomb"], subAutobomb],
  [["碳酸炸弹", "碳酸雷", "fizzybomb", "tansanbomb"], subFizzyBomb],
  [["鱼雷", "torpedo"], subTorpedo],
  [["跳跃信标", "信标", "squidbeakon", "beakon", "jumpbeacon"], subBeakon],
  [["定点侦测器", "标点", "pointsensor"], subPointSensor],
  [["墨汁陷阱", "地雷", "陷阱", "inkmine", "trap"], subInkMine],
  [["剧毒雾", "毒雾", "toxicmist", "poisonmist"], subToxicMist],
  [["标线器", "飞镖", "anglemarker", "angleshooter", "linemarker"], subLineMarker],
  [["斯普拉防护墙", "雨帘", "水帘", "splashwall", "splashshield"], subSplashWall],
  [["洒水器", "花洒", "sprinkler"], subSprinkler],
];
const SUB_MAP = new Map<string, string>();
for (const [aliases, src] of SUB_ENTRIES) {
  for (const a of aliases) SUB_MAP.set(norm(a), src);
}

export function subIconUrl(name?: string): string | undefined {
  if (!name) return undefined;
  return SUB_MAP.get(norm(name));
}

export function SubIcon({
  name,
  size = 22,
  className = "",
}: {
  name?: string;
  size?: number;
  className?: string;
}) {
  const official = resolveOfficialSubImage(name);
  const src = official || subIconUrl(name);
  if (!src) return null;
  return (
    <img
      className={(official ? "hiIcon subHiIcon " : "pxIcon subPxIcon ") + className}
      src={src}
      alt=""
      title={name}
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

const SPECIAL_ENTRIES: [string[], string][] = [
  [["终极发射", "大炮", "trizooka", "ultrashot"], spTrizooka],
  [["巨大防护罩", "防护罩", "大盾", "bigbubbler", "greatbarrier"], spBigBubbler],
  [["触手喷射", "触手", "zipcaster", "shokuwander"], spZipcaster],
  [["多重导弹", "导弹", "tentamissiles", "tentamissles", "missile"], spTentaMissiles],
  [["墨雨云", "下雨", "inkstorm", "amefurashi"], spInkStorm],
  [["赞气弹", "元气弹", "booyahbomb", "nicedama"], spBooyahBomb],
  [["弹跳声呐", "声呐", "wavebreaker", "hopsonar"], spWaveBreaker],
  [["吸墨机", "吸尘器", "inkvac", "kyuinki"], spInkVac],
  [["扩音器镭射5.1ch", "扩音器镭射51ch", "扩音器", "killerwail51", "killerway50", "megaphone51"], spKillerWail],
  [["喷射背包", "背包", "inkjet", "jetpack"], spInkjet],
  [["终极印章", "锤子", "印章", "ultrastamp", "ultra_hanko", "ultrahanko"], spUltraStamp],
  [["螃蟹坦克", "螃蟹", "crabtank", "kanitank"], spCrabTank],
  [["鲨鱼坐骑", "鲨鱼", "reefslider", "sameride"], spReefslider],
  [["三重龙卷风", "龙卷风", "tripleinkstrike", "tripletornado"], spTripleInkstrike],
  [["能量站", "饮料机", "tacticooler", "energystand"], spTacticooler],
  [["诱饵烟花", "烟花", "superchump", "decoy"], spSuperChump],
  [["帝王鱿鱼", "大王乌贼", "krakenroyale", "kraken", "teioika"], spKraken],
  [["终极着陆", "三拳", "triplesplashdown", "ultrachakuchi"], spTripleSplashdown],
  [["浮墨幕墙", "墨幕", "墨墙", "splattercolorscreen", "suminagasheet"], spScreen],
];
const SPECIAL_MAP = new Map<string, string>();
for (const [aliases, src] of SPECIAL_ENTRIES) {
  for (const a of aliases) SPECIAL_MAP.set(norm(a), src);
}

export function specialIconUrl(name?: string): string | undefined {
  if (!name) return undefined;
  return SPECIAL_MAP.get(norm(name));
}

export function SpecialIcon({
  name,
  size = 20,
  className = "",
}: {
  name?: string;
  size?: number;
  className?: string;
}) {
  const official = resolveOfficialSpecialImage(name);
  const src = official || specialIconUrl(name);
  if (!src) return null;
  return (
    <img
      className={(official ? "hiIcon specialHiIcon " : "pxIcon specialPxIcon ") + className}
      src={src}
      alt=""
      title={name}
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

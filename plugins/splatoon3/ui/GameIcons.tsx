import { term } from "../i18n/game";
import { msg } from "../i18n";
import { Shield, Swords } from "lucide-react";
import type { CSSProperties } from "react";
import { coopStageBadge } from "./stageArt";
import type { CoopPlayer } from "../../../sdk/compat";
import { lobbyName } from "../model/labels";
import {
  resolveCoopEnemyImage,
  resolveCoopScaleImage,
  resolveCrownImage,
  resolveMedalImage,
  resolveOfficialSpecialImage,
} from "./splatAssets";

import lobbyAnarchy from "../assets/splatAssets/battleUI/bankara.png";
import lobbyChallenge from "../assets/splatAssets/battleUI/event.png";
import lobbyPrivate from "../assets/splatAssets/battleUI/private.png";
import lobbySplatfest from "../assets/splatAssets/battleUI/festival.png";
import lobbyTurf from "../assets/splatAssets/battleUI/regular.png";
import lobbyX from "../assets/splatAssets/battleUI/xmatch.png";
import {
  srGoldenEgg,
  srPowerEgg,
  srRescue,
  srRescued,
  srRescueOcto,
  srRescuedOcto,
  srRegular,
  srBigRun,
  srEggstra,
  srTide,
  srMeterCoho,
  srMeterHoro,
  srMeterMegalo,
  srMeterTrium,
  srHazardMax,
} from "../assets/previewImages";

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_'"’·\-()（）]/gu, "");

const LOBBY_MAP = new Map([
  ["bankara", lobbyAnarchy],
  ["bankara_open", lobbyAnarchy],
  ["bankara_challenge", lobbyAnarchy],
  ["xmatch", lobbyX],
  ["regular", lobbyTurf],
  ["splatfest", lobbySplatfest],
  ["splatfest_open", lobbySplatfest],
  ["splatfest_pro", lobbySplatfest],
  ["splatfest_challenge", lobbySplatfest],
  ["event", lobbyChallenge],
  ["private", lobbyPrivate],
]);

export function LobbyIcon({
  lobby,
  size = 16,
}: {
  lobby: string;
  size?: number;
}) {
  const src = LOBBY_MAP.get(lobby);
  if (!src) return null;
  return (
    <img
      className="hiIcon lobbyIcon"
      src={src}
      alt=""
      title={term(lobbyName(lobby))}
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
  return (
    <img
      className={"hiIcon medalIcon " + tier}
      src={resolveMedalImage(tier)}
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
  return (
    <img
      className="hiIcon crownIcon"
      src={resolveCrownImage(crown)}
      alt={msg("皇冠")}
      title={isFest ? msg("祭典皇冠") : msg("X 皇冠")}
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function RoleIcon({ role, size = 15 }: { role: string; size?: number }) {
  const Icon = /^(attacker|attack[12]?)$|进攻/i.test(role)
    ? Swords
    : /^(defender|defense)$|防守/i.test(role)
      ? Shield
      : undefined;
  return Icon ? <Icon size={size} strokeWidth={2.6} aria-hidden /> : null;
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
      className="hiIcon rankIcon"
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
      className="hiIcon coopRuleIcon"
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
  return (
    <img
      className={`hiIcon eggIcon ${kind}`}
      src={kind === "golden" ? srGoldenEgg : srPowerEgg}
      alt=""
      width={kind === "golden" ? size : Math.round((size * 22) / 16)}
      height={size}
    />
  );
}

export function ScaleIcon({
  kind,
  size = 16,
}: {
  kind: "gold" | "silver" | "bronze";
  size?: number;
}) {
  return (
    <img
      className={"hiIcon scaleHiIcon " + kind}
      src={resolveCoopScaleImage(kind)}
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
  const rot = dir === "down" ? 180 : dir === "flat" ? 90 : 0;
  return (
    <svg
      className={"gradeDeltaArrow " + dir}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        transform: `rotate(${rot}deg)`,
        flexShrink: 0,
      }}
    >
      <path
        d="M12 2 21 11.5h-4.5V21H14v-3.5h-4V21H7.5v-9.5H3L12 2Z"
        fill="currentColor"
      />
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
  if (!tide || !["high", "normal", "low"].includes(tide)) return null;
  return (
    <span
      className={`coopWater ${tide}${night ? " night" : ""}`}
      aria-hidden="true"
      style={{ width: size, height: Math.round(size * 0.86) }}
    >
      <img src={srTide} alt="" />
    </span>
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
      className="hiIcon salmometerIcon"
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
      className="hiIcon hazardMaxIcon"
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
  species,
  size = 16,
}: {
  kind: "rescue" | "rescued";
  species?: CoopPlayer["species"];
  size?: number;
}) {
  const octo = species === "OCTOLING";
  const src =
    kind === "rescue"
      ? octo
        ? srRescueOcto
        : srRescue
      : octo
        ? srRescuedOcto
        : srRescued;
  return (
    <img
      className="hiIcon rescueIcon"
      src={src}
      alt=""
      width={Math.round((size * 8) / 3)}
      height={size}
    />
  );
}

export function CoopStageIcon({
  stage,
  size = 18,
}: {
  stage?: string;
  size?: number;
}) {
  if (!stage) return null;
  const src = coopStageBadge(stage);
  if (!src) return null;
  return (
    <img
      className="hiIcon coopStageBadge"
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function CoopBossIcon({
  name,
  size = 20,
}: {
  name?: string;
  size?: number;
}) {
  if (!name) return null;
  const src = /头目联合|triumvirate/i.test(name)
    ? srMeterTrium
    : resolveCoopEnemyImage(name);
  if (!src) return null;
  return (
    <img
      className="hiIcon coopBossHiIcon"
      src={src}
      alt=""
      title={term(name)}
      width={size}
      height={size}
      style={{ width: size, height: size } as CSSProperties}
    />
  );
}

export function SpecialIcon({
  name,
  mode,
  size = 20,
  className = "",
}: {
  name?: string;
  size?: number;
  className?: string;
  mode?: "battle" | "coop";
}) {
  const src = resolveOfficialSpecialImage(name, mode);
  if (!src) return null;
  return (
    <img
      className={"hiIcon specialHiIcon " + className}
      src={src}
      alt=""
      title={term(name)}
      width={size}
      height={size}
      style={mode === "coop" ? undefined : { width: size, height: size }}
    />
  );
}

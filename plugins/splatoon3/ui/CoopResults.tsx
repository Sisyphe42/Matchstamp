import { term } from "../i18n/game";
import { msg } from "../i18n";
import { useState } from "react";
import type {
  CoopBossStat,
  CoopPlayer,
  CoopShift,
  CoopWave,
} from "../../../sdk/compat";
import {
  coopBossCanonicalName,
  coopEventCanonicalName,
  coopTideName,
} from "../import/coopImport";
import { recordedHealth } from "../model/coopRecording";
import { hasScales, ScalesInline } from "./CoopRewards";
import { RosterPlayerCell, RosterTeam } from "./DetailParts";
import { PlayerCardModal } from "./PlayerCardModal";
import {
  CoopBossIcon,
  CoopRuleIcon,
  EggIcon,
  RescueIcon,
  SpecialIcon,
  TideIcon,
} from "./GameIcons";
import { WeaponSticker } from "./Stickers";
import {
  resolveCoopSkinImage,
  resolveOfficialWeaponImage,
  useSplatAssetsReady,
} from "./splatAssets";

function tideClass(tide?: string): "high" | "low" | "normal" {
  const t = tide?.trim().toLowerCase();
  if (t === "high" || t === "满潮") return "high";
  if (t === "low" || t === "干潮") return "low";
  return "normal";
}

function SmallLabel({ children }: { children: string }) {
  return (
    <span className="coopSmallLabel" aria-hidden="true">
      {children}
    </span>
  );
}

function Tide({ wave }: { wave: CoopWave }) {
  if (!wave.tide) return null;
  return (
    <span className="coopTide" title={term(coopTideName(wave.tide))}>
      <TideIcon
        tide={tideClass(wave.tide)}
        night={Boolean(wave.event)}
        size={22}
      />
      {term(coopTideName(wave.tide))}
    </span>
  );
}

function Specials({ names }: { names?: string[] }) {
  if (!names?.length) return null;
  return (
    <span className="coopSpecials">
      {names.map((name, i) => (
        <span key={i} title={term(name)}>
          <SpecialIcon mode="coop" name={name} size={21} />
          <span className="sr-only">{term(name)}</span>
        </span>
      ))}
    </span>
  );
}

function WaveRow({
  wave: w,
  maxEggs,
  showSpecials,
}: {
  wave: CoopWave;
  maxEggs: number;
  showSpecials: boolean;
}) {
  const { quota, delivered } = w;
  const pct =
    quota != null && quota > 0 && delivered != null
      ? Math.round((delivered / quota) * 100)
      : undefined;
  return (
    <tr
      className="coopWaveRow"
      data-wave={w.num}
      data-quota={quota}
      data-delivered={delivered}
    >
      <th scope="row" className="coopWaveNum">
        WAVE {w.num}
        {w.hazardLevel != null && (
          <small style={{ display: "block" }}>{w.hazardLevel}%</small>
        )}
      </th>
      <td className="coopTideCell">
        <Tide wave={w} />
      </td>
      <td className="coopWaveEvent">
        {w.event && term(coopEventCanonicalName(w.event))}
      </td>
      <td className="coopDelivery">
        <SmallLabel>{msg("交付 / 目标")}</SmallLabel>
        <div className="coopWaveQuota">
          {pct != null && quota != null && delivered != null && (
            <span
              className="coopWaveBar"
              role="progressbar"
              aria-label={msg("WAVE {0} 金鲑鱼卵交付数量", w.num)}
              aria-valuenow={delivered}
              aria-valuemin={0}
              aria-valuemax={maxEggs}
              aria-valuetext={msg("交付 {0}，目标配额 {1}", delivered, quota)}
              title={`${pct}%`}
            >
              <i
                className={delivered >= quota ? "met" : "miss"}
                style={{ width: `${(delivered / maxEggs) * 100}%` }}
              />
              <span
                className="coopQuotaMark"
                style={{ left: `${(quota / maxEggs) * 100}%` }}
              />
            </span>
          )}
          <span>
            <b>{delivered ?? "—"}</b>
            {quota != null && ` / ${quota}`}
          </span>
        </div>
      </td>
      <td className="coopPop">
        <SmallLabel>{msg("出现数量")}</SmallLabel>
        {w.appearances ?? "—"}
      </td>
      {showSpecials && (
        <td className="coopSpecialCell">
          <Specials names={w.specialUses} />
        </td>
      )}
      <td className="coopWaveResult">
        {w.cleared != null && (
          <span className={"coopStatus " + (w.cleared ? "clear" : "fail")}>
            <span className="coopOutcomeArt" aria-hidden="true">
              {w.cleared ? "GJ!" : "NG"}
            </span>
            <span className="coopOutcomeText">
              {w.cleared ? msg("通关") : msg("失败")}
            </span>
          </span>
        )}
      </td>
    </tr>
  );
}

function extraWave(shift: CoopShift) {
  const targetWaves = shift.rule === "eggstra_work" ? 5 : 3;
  return shift.waves?.find(
    (w, index) =>
      w.num > targetWaves ||
      (index >= targetWaves && w.quota == null && shift.king),
  );
}

export function WaveResults({ shift }: { shift: CoopShift }) {
  const rewards = hasScales(shift.scales);
  const health = recordedHealth(shift);
  const waves = shift.waves ?? [];
  const extra = extraWave(shift);
  const regular = waves.filter((w) => w !== extra);
  const maxEggs = regular.reduce(
    (max, w) => Math.max(max, w.quota ?? 0, w.delivered ?? 0),
    1,
  );
  const showSpecials = waves.some((w) => w.specialUses?.length);
  const defeated = shift.kingDefeated ?? extra?.cleared;
  const finale = (
    <div className="coopFinale">
      {shift.king && (
        <span className="coopKingName">
          <CoopBossIcon name={shift.king} size={28} />
          <span className="sr-only">{msg("头目鲑鱼")} </span>
          <b>{term(shift.king)}</b>
        </span>
      )}
      {extra?.event && extra.event !== shift.king && (
        <span>{term(coopEventCanonicalName(extra.event))}</span>
      )}
      <ScalesInline scales={shift.scales} />
      {health.length > 0 && (
        <div className="coopKingHealth">
          {health.map(({ name, percent }) => (
            <span key={name}>
              {name !== shift.king && term(name) + " "}
              {msg("剩余血量")}
              <meter
                min={0}
                max={100}
                value={percent}
                aria-label={msg("{0}剩余血量", term(name))}
              />
              <b>{percent}%</b>
            </span>
          ))}
        </div>
      )}
    </div>
  );
  const result = defeated != null && (
    <span className={"coopStatus " + (defeated ? "clear" : "fail")}>
      {defeated ? msg("已击倒") : msg("未击倒")}
    </span>
  );
  if (!waves.length && !shift.king && !rewards && defeated == null) return null;
  return (
    <section className="coopSection">
      <h3 className="detailHeading">
        {waves.length
          ? msg("WAVE 明细")
          : shift.king || defeated != null
            ? msg("头目鲑鱼")
            : msg("鳞片")}
      </h3>
      <div className="coopLedger">
        {regular.length > 0 && (
          <table className="coopWaveTable" aria-label={msg("WAVE 明细")}>
            <thead>
              <tr>
                <th scope="col">WAVE</th>
                <th scope="col">{msg("潮位")}</th>
                <th scope="col">{msg("特殊状况")}</th>
                <th scope="col" className="coopDelivery">
                  <EggIcon kind="golden" size={16} /> {msg("交付 / 目标配额")}
                </th>
                <th scope="col" className="coopPop">
                  {msg("出现数量")}
                </th>
                {showSpecials && (
                  <th scope="col" className="coopSpecialCell">
                    {msg("特殊武器")}
                  </th>
                )}
                <th scope="col" className="coopWaveResult">
                  {msg("结果")}
                </th>
              </tr>
            </thead>
            <tbody>
              {regular.map((wave, i) => (
                <WaveRow
                  key={i}
                  wave={wave}
                  maxEggs={maxEggs}
                  showSpecials={showSpecials}
                />
              ))}
              {extra && (
                <tr className="coopWaveRow coopExtra">
                  <th scope="row" className="coopWaveNum">
                    EX-WAVE
                  </th>
                  <td className="coopTideCell">
                    <Tide wave={extra} />
                  </td>
                  <td className="coopFinaleCell" colSpan={3}>
                    {finale}
                  </td>
                  {showSpecials && (
                    <td className="coopSpecialCell">
                      <Specials names={extra.specialUses} />
                    </td>
                  )}
                  <td className="coopWaveResult">{result}</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
        {(!extra || !regular.length) &&
          (shift.king || rewards || result || extra) && (
            <div className="coopExtra coopStandalone">
              {extra && <Tide wave={extra} />}
              {finale}
              <Specials names={extra?.specialUses} />
              {result}
            </div>
          )}
      </div>
    </section>
  );
}

function crewStatsFor(species?: CoopPlayer["species"]) {
  return [
    {
      key: "golden",
      label: msg("金鲑鱼卵"),
      icon: <EggIcon kind="golden" size={18} />,
    },
    {
      key: "power",
      label: msg("鲑鱼卵"),
      icon: <EggIcon kind="power" size={18} />,
    },
    {
      key: "rescues",
      label: msg("救援"),
      icon: <RescueIcon kind="rescue" species={species} size={19} />,
    },
    {
      key: "rescued",
      label: msg("被救助"),
      icon: <RescueIcon kind="rescued" species={species} size={19} />,
    },
    {
      key: "bosses",
      label: msg("巨大鲑鱼"),
      icon: <CoopRuleIcon rule="regular" size={19} />,
    },
  ] as const;
}

type CrewStat = ReturnType<typeof crewStatsFor>[number];

function CrewValue({ player, stat }: { player: CoopPlayer; stat: CrewStat }) {
  const assists = stat.key === "golden" ? player.assist : undefined;
  return (
    <span className="coopValue">
      {player[stat.key] ?? "—"}
      {assists != null && assists > 0 && (
        <span className="coopAssists" title={msg("助攻 {0}", assists)}>
          <span className="sr-only">{msg("助攻")} </span>+{assists}
        </span>
      )}
    </span>
  );
}

function CoopPlayerKit({
  player,
  shift,
}: {
  player: CoopPlayer;
  shift: CoopShift;
}) {
  const extra = extraWave(shift);
  const waves = shift.waves ?? [];
  const waveLabels =
    player.weapons?.length === waves.length ||
    (extra && player.weapons?.length === waves.length - 1);
  useSplatAssetsReady();
  const suit = player.uniform && resolveCoopSkinImage(player.uniform);
  const recorded = crewStatsFor(player.species).filter(
    (stat) =>
      player[stat.key] != null || (stat.key === "golden" && player.assist),
  );
  return (
    <>
      {player.weapons?.some(Boolean) && (
        <section className="pcSection">
          <h3 className="pcSectionTitle">{msg("使用的武器")}</h3>
          <div className="pcWeaponShowcase coopWeapons">
            {player.weapons.map((name, i) => {
              if (!name) return null;
              const src = resolveOfficialWeaponImage(name);
              return (
                <div className="pcGearVisual" key={i}>
                  {waveLabels && waves[i] && (
                    <span className="pcGearSlotTag">
                      {waves[i] === extra ? "EX-WAVE" : `WAVE ${waves[i].num}`}
                    </span>
                  )}
                  {src ? (
                    <img
                      className="pcHiIcon"
                      src={src}
                      alt=""
                      width={62}
                      height={62}
                    />
                  ) : (
                    <WeaponSticker name={name} inline />
                  )}
                  <b className="pcGearPieceName">{term(name)}</b>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {(player.special || player.uniform) && (
        <section className="pcSection">
          <h3 className="pcSectionTitle">{msg("使用的装备")}</h3>
          <div className="pcGearGrid coopGear">
            {player.special && (
              <div className="pcGearCol">
                <span className="pcGearSlotTag">{msg("特殊武器")}</span>
                <SpecialIcon mode="coop" name={player.special} size={54} />
                <b className="pcGearPieceName">{term(player.special)}</b>
              </div>
            )}
            {player.uniform && (
              <div className="pcGearCol">
                <span className="pcGearSlotTag">{msg("工作服")}</span>
                {suit && (
                  <img
                    className="pcHiIcon"
                    src={suit}
                    alt=""
                    width={64}
                    height={64}
                  />
                )}
                <b className="pcGearPieceName">{term(player.uniform)}</b>
              </div>
            )}
          </div>
        </section>
      )}
      {recorded.length > 0 && (
        <section className="pcSection">
          <h3 className="pcSectionTitle">{msg("个人表现")}</h3>
          <dl className="coopPlayerStats">
            {recorded.map((stat) => (
              <div key={stat.key}>
                <dt>
                  {stat.icon}
                  {stat.label}
                </dt>
                <dd>
                  <CrewValue player={player} stat={stat} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  );
}

const teamInk = "#f36b23";

export function CoopCrew({ shift }: { shift: CoopShift }) {
  const players = shift.players ?? [];
  const [active, setActive] = useState<CoopPlayer | null>(null);
  return (
    <div className="rosterTeams">
      <RosterTeam
        index={0}
        teamInk={teamInk}
        title={
          <>
            <CoopRuleIcon rule={shift.rule} size={24} />
            <b className="rosterTeamName">{msg("成员表现")}</b>
          </>
        }
      >
        <table className="roster coopCrewTable" aria-label={msg("成员表现")}>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">{msg("玩家")}</span>
              </th>
              <th scope="col">{msg("武器")}</th>
              {crewStatsFor().map(({ key, label, icon }) => (
                <th key={key} scope="col" className="rosterNumTh">
                  <span className="coopStatHead" title={label}>
                    {icon}
                    {label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {players.map((player, i) => {
              const openCard = () => setActive(player);
              return (
                <tr
                  key={i}
                  className={
                    "rosterRowClickable" +
                    (player.me ? " mine" : "") +
                    (player.disconnected ? " disconnected" : "")
                  }
                  data-summary={msg(
                    "交付 {0} · 救援 {1} · 被救助 {2}",
                    player.golden ?? "—",
                    player.rescues ?? "—",
                    player.rescued ?? "—",
                  )}
                  onClick={openCard}
                >
                  <RosterPlayerCell player={player} openCard={openCard} />
                  <td className="rosterWeaponCell">
                    <span className="coopCrewKit">
                      {player.weapons?.map((name, j) =>
                        !name ? null : (
                          <span key={j} title={term(name)}>
                            <WeaponSticker name={name} inline />
                            <span className="sr-only">{term(name)}</span>
                          </span>
                        ),
                      )}
                      {player.special && (
                        <span className="coopSpecial" title={player.special}>
                          <SpecialIcon
                            mode="coop"
                            name={player.special}
                            size={23}
                          />
                          <span className="sr-only">
                            {term(player.special)}
                          </span>
                        </span>
                      )}
                    </span>
                  </td>
                  {crewStatsFor().map((stat, k) => (
                    <td key={stat.key} className={"rosterNum rosterNum-" + k}>
                      <span className="rosterSmallLabel" aria-hidden="true">
                        {stat.label}
                      </span>
                      <CrewValue player={player} stat={stat} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </RosterTeam>
      {active && (
        <PlayerCardModal
          variant="coop"
          player={active}
          teamInk={teamInk}
          teamLabel={msg("熊先生商会")}
          close={() => setActive(null)}
        >
          <CoopPlayerKit player={active} shift={shift} />
        </PlayerCardModal>
      )}
    </div>
  );
}

export function BossCard({ boss }: { boss: CoopBossStat }) {
  const name = coopBossCanonicalName(boss.name);
  const { appearances, teamDefeated, defeated } = boss;
  const width = (n?: number) =>
    appearances && n != null
      ? `${Math.min(100, (n / appearances) * 100)}%`
      : "0%";
  return (
    <div className="coopBossCard">
      <CoopBossIcon name={name} size={36} />
      <b>{term(name)}</b>
      <span className="coopBossBar" aria-hidden="true">
        <i className="teamFill" style={{ width: width(teamDefeated) }} />
        <i className="meFill" style={{ width: width(defeated) }} />
      </span>
      <span className="coopBossCount">
        <span className="sr-only">{msg("全队击倒")} </span>
        <b>{teamDefeated ?? "—"}</b>
        {defeated != null && (
          <span className="coopPersonal">
            (<span className="sr-only">{msg("我击倒")} </span>
            <b>{defeated}</b>)
          </span>
        )}
        /<span className="sr-only">{msg("出现")} </span>
        {appearances ?? "—"}
      </span>
    </div>
  );
}

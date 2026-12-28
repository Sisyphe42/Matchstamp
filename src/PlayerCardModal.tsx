import { useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import type { GearPiece, Player } from "./model";
import { WeaponSticker } from "./Stickers";
import { AbilityIcon, CrownIcon, SpecialIcon, SubIcon } from "./GameIcons";
import {
  resolveBadgeImage,
  resolveBrandImage,
  resolveCoopSkinImage,
  resolveGearImage,
  resolveNameplateBackground,
  resolveOfficialSkillImage,
  resolveOfficialSpecialImage,
  resolveOfficialSubImage,
  resolveOfficialWeaponImage,
  useSplatAssetsReady,
} from "./splatAssets";
import { tallyAbilities, weaponKit } from "./weaponKits";
import { pickRandomInks } from "./inkPool";

const SLOT_ORDER: Record<GearPiece["slot"], number> = {
  head: 0,
  clothing: 1,
  shoes: 2,
};

function slotLabel(slot: GearPiece["slot"]): string {
  return slot === "head" ? "头部" : slot === "clothing" ? "服装" : "鞋子";
}

function crownLabel(crown: string): string {
  const low = crown.trim().toLowerCase();
  if (low === "crown" || low === "true") return "皇冠";
  if (low === "x" || low === "x_rank") return "X 皇冠";
  return crown;
}

function OfficialSkillOrb({
  name,
  size,
}: {
  name?: string;
  size: number;
}) {
  const official = resolveOfficialSkillImage(name);
  if (official) {
    return (
      <img
        className="pcHiIcon pcSkillImg"
        src={official}
        alt=""
        title={name || "空槽"}
        width={size}
        height={size}
        style={{ width: size, height: size } as CSSProperties}
      />
    );
  }
  return <AbilityIcon name={name} size={size} />;
}

export function PlayerCardModal({
  player,
  teamInk,
  teamLabel,
  coopSuit,
  close,
}: {
  player: Player;
  teamInk: string;
  teamLabel: string;
  coopSuit?: { name: string; weapons?: string[]; special?: string };
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal();
    return () => {
      if (d.open) d.close();
    };
  }, []);

  useSplatAssetsReady();
  const displayName = player.me ? player.name || "我" : player.name || "匿名";
  const kit = useMemo(
    () => weaponKit(player.weapon, player.sub, player.special),
    [player.weapon, player.sub, player.special],
  );
  const weaponImg = resolveOfficialWeaponImage(player.weapon);
  const subImg = resolveOfficialSubImage(kit?.sub);
  const specialImg = resolveOfficialSpecialImage(kit?.special);
  const cardInk = useMemo(() => pickRandomInks(1)[0], [player]);
  const nplBg = resolveNameplateBackground(player.nameplate?.background);
  const nplTextColor = player.nameplate?.textColor || nplBg?.textColor;
  const nplBadges = (player.nameplate?.badges || [])
    .slice(0, 3)
    .map((id) => ({ id, src: resolveBadgeImage(id) }))
    .filter((b): b is { id: string; src: string } => Boolean(b.id && b.src));
  const sortedGear = useMemo(() => {
    if (!player.gear?.length) return [];
    return [...player.gear].sort(
      (a, b) => SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot],
    );
  }, [player.gear]);
  const suitImg = coopSuit ? resolveCoopSkinImage(coopSuit.name) : undefined;
  const coopSpecialImg = coopSuit?.special
    ? resolveOfficialSpecialImage(coopSuit.special)
    : undefined;
  const tally = useMemo(() => tallyAbilities(sortedGear), [sortedGear]);
  const totalAp = useMemo(
    () => tally.reduce((sum, item) => sum + item.ap, 0),
    [tally],
  );

  return (
    <dialog
      ref={ref}
      className="playerCardDialog"
      aria-label={`${displayName} 的名牌与配装`}
      style={
        {
          "--team-ink": teamInk,
          ...(cardInk
            ? {
                "--ink-weapon": cardInk.cssUrl,
                "--ink-weapon-rot": cardInk.rot,
              }
            : {}),
        } as CSSProperties
      }
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="playerCardModal">
        <div className="pcBannerWrap">
          <div
            className={"pcBanner" + (nplBg ? " hasArt" : "")}
            style={
              nplBg
                ? ({
                    "--npl-text": nplTextColor || "#ffffff",
                  } as CSSProperties)
                : undefined
            }
          >
            {nplBg && (
              <img
                className="pcBannerImg"
                src={nplBg.url}
                alt=""
                aria-hidden="true"
              />
            )}
            {player.title && (
              <span className="pcBannerTitle">{player.title}</span>
            )}
            <strong className="pcBannerName">{displayName}</strong>
            {(player.tag || player.crown || nplBadges.length > 0) && (
              <div className="pcBannerFoot">
                <span className="pcBannerTag">
                  {player.tag ? `#${player.tag}` : teamLabel}
                </span>
                <span className="pcBannerBadges">
                  {nplBadges.map((b, bi) => (
                    <img
                      key={b.id + "-" + bi}
                      className="pcNplBadge"
                      src={b.src}
                      alt=""
                      width={28}
                      height={28}
                    />
                  ))}
                  {player.crown && (
                    <span
                      className="pcCrownBadge"
                      title={crownLabel(player.crown)}
                      aria-label={crownLabel(player.crown)}
                    >
                      <CrownIcon crown={player.crown} size={28} />
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="pcBody">
          {coopSuit ? (
            <section className="pcSection pcCoopSuitSection">
              <div className="pcCoopSuitStage">
                {suitImg && (
                  <img
                    className="pcHiIcon pcCoopSuitImg"
                    src={suitImg}
                    alt={coopSuit.name}
                    width={176}
                    height={176}
                  />
                )}
                <b className="pcCoopSuitName">{coopSuit.name}</b>
              </div>
              {(coopSuit.weapons?.length || coopSuit.special) && (
                <div className="pcCoopLoadout" aria-label="使用武器与特殊武器">
                  {(coopSuit.weapons || []).map((w, wi) => {
                    const img = resolveOfficialWeaponImage(w);
                    return (
                      <span key={wi} className="pcCoopOrb" title={w}>
                        {img ? (
                          <img
                            className="pcHiIcon"
                            src={img}
                            alt={w}
                            width={30}
                            height={30}
                          />
                        ) : (
                          <WeaponSticker name={w} inline />
                        )}
                      </span>
                    );
                  })}
                  {coopSuit.special && (
                    <span
                      className="pcCoopOrb special"
                      title={`特殊武器 · ${coopSuit.special}`}
                    >
                      {coopSpecialImg ? (
                        <img
                          className="pcHiIcon"
                          src={coopSpecialImg}
                          alt={coopSuit.special}
                          width={30}
                          height={30}
                        />
                      ) : (
                        <SpecialIcon name={coopSuit.special} size={28} />
                      )}
                    </span>
                  )}
                </div>
              )}
            </section>
          ) : (
          <section className="pcSection">
            <h3 className="pcSectionTitle">使用的武器</h3>
            <div className="pcWeaponShowcase">
              <div className="pcWeaponArt">
                {weaponImg ? (
                  <img
                    className="pcHiIcon pcWeaponFlatImg"
                    src={weaponImg}
                    alt={player.weapon || "武器"}
                    width={84}
                    height={84}
                  />
                ) : (
                  <WeaponSticker name={player.weapon} inline />
                )}
              </div>
              {kit && (kit.sub || kit.special) && (
                <div className="pcKitStack">
                  {kit.sub && (
                    <span className="pcKitSlot" title={`副武器 · ${kit.sub}`}>
                      {subImg ? (
                        <img
                          className="pcHiIcon pcKitImg"
                          src={subImg}
                          alt={kit.sub}
                          width={32}
                          height={32}
                        />
                      ) : (
                        <SubIcon name={kit.sub} size={28} />
                      )}
                    </span>
                  )}
                  {kit.special && (
                    <span
                      className="pcKitSlot"
                      title={`特殊武器 · ${kit.special}`}
                    >
                      {specialImg ? (
                        <img
                          className="pcHiIcon pcKitImg"
                          src={specialImg}
                          alt={kit.special}
                          width={32}
                          height={32}
                        />
                      ) : (
                        <SpecialIcon name={kit.special} size={28} />
                      )}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="pcWeaponMeta">
              <b className="pcWeaponName">{player.weapon || "未知武器"}</b>
              {kit && (kit.sub || kit.special) && (
                <span className="pcWeaponKitText">
                  {kit.sub && <span>副：{kit.sub}</span>}
                  {kit.special && <span>特：{kit.special}</span>}
                </span>
              )}
            </div>
          </section>
          )}

          {!coopSuit && sortedGear.length > 0 && (
            <section className="pcSection">
              <h3 className="pcSectionTitle">使用的装备</h3>
              <div className="pcGearGrid">
                {sortedGear.map((g, gi) => {
                  const gearImg = resolveGearImage(g.name);
                  const brandImg = resolveBrandImage(g.brand);
                  return (
                    <div key={g.slot + "-" + gi} className="pcGearCol">
                      <div className="pcGearVisual">
                        <div className="pcGearTopRow">
                          <span className="pcGearSlotTag">
                            {slotLabel(g.slot)}
                          </span>
                          {brandImg && (
                            <img
                              className="pcHiIcon pcBrandImg"
                              src={brandImg}
                              alt={g.brand || ""}
                              title={g.brand}
                              width={18}
                              height={18}
                            />
                          )}
                        </div>
                        {gearImg && (
                          <img
                            className="pcGearImg"
                            src={gearImg}
                            alt={g.name || slotLabel(g.slot)}
                            width={68}
                            height={68}
                            loading="lazy"
                          />
                        )}
                        {g.name && (
                          <span className="pcGearPieceName" title={g.name}>
                            {g.name}
                          </span>
                        )}
                      </div>
                      <div className="pcGearOrbs">
                        <span
                          className="pcMainOrb"
                          title={`主技能 · ${g.main}`}
                        >
                          <OfficialSkillOrb name={g.main} size={26} />
                        </span>
                        <span className="pcSubOrbs">
                          {(g.subs || []).slice(0, 3).map((sub, si) => (
                            <span
                              key={si}
                              className="pcSubOrb"
                              title={`副技能 · ${sub}`}
                            >
                              <OfficialSkillOrb name={sub} size={17} />
                            </span>
                          ))}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {tally.length > 0 && (
            <section className="pcSection pcTallySection">
              <div className="pcTallyHead">
                <h3 className="pcSectionTitle">词条统计</h3>
                <span className="pcTallyTotal">{totalAp} AP</span>
              </div>
              <div className="pcTallyGrid">
                {tally.map((item) => (
                  <div
                    key={item.name}
                    className={
                      "pcTallyItem" + (item.mainOnly ? " isMainOnly" : "")
                    }
                    title={`${item.name} · 主 ${item.mains} 副 ${item.subs} (${item.ap} AP)`}
                  >
                    <span className="pcTallyIcon">
                      <OfficialSkillOrb name={item.name} size={22} />
                    </span>
                    <span className="pcTallyInfo">
                      <span className="pcTallyName">{item.name}</span>
                      <span className="pcTallyVal">
                        {item.mainOnly ? "主技能" : item.notation}
                        <small>{item.ap} AP</small>
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <button type="button" className="pcCloseBtn" onClick={close}>
          关闭
        </button>
      </div>
    </dialog>
  );
}

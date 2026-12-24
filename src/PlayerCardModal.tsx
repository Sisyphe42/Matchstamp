import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import type { GearPiece, Player } from "./model";
import { WeaponSticker } from "./Stickers";
import { AbilityIcon, CrownIcon, SpecialIcon, SubIcon } from "./GameIcons";
import {
  resolveBadgeImage,
  resolveGearImage,
  resolveNameplateBackground,
  useSplatAssetsReady,
} from "./splatAssets";
import { tallyAbilities, weaponKit } from "./weaponKits";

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

export function PlayerCardModal({
  player,
  teamInk,
  teamLabel,
  close,
}: {
  player: Player;
  teamInk: string;
  teamLabel: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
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
      style={{ "--team-ink": teamInk } as CSSProperties}
      onCancel={(e) => {
        e.preventDefault();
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
            {(player.tag ||
              player.me ||
              player.crown ||
              nplBadges.length > 0) && (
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
                      width={26}
                      height={26}
                    />
                  ))}
                  {player.me && <span className="pcMePill">ME</span>}
                  {player.crown && (
                    <span
                      className="pcCrownBadge"
                      title={crownLabel(player.crown)}
                      aria-label={crownLabel(player.crown)}
                    >
                      <CrownIcon crown={player.crown} size={20} />
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="pcBody">
          <section className="pcSection">
            <h3 className="pcSectionTitle">使用的武器</h3>
            <div className="pcWeaponShowcase">
              <div className="pcWeaponArt">
                <WeaponSticker name={player.weapon} inline />
              </div>
              {kit && (kit.sub || kit.special) && (
                <div className="pcKitStack">
                  {kit.sub && (
                    <span className="pcKitSlot" title={`副武器 · ${kit.sub}`}>
                      <SubIcon name={kit.sub} size={28} />
                    </span>
                  )}
                  {kit.special && (
                    <span
                      className="pcKitSlot"
                      title={`特殊武器 · ${kit.special}`}
                    >
                      <SpecialIcon name={kit.special} size={28} />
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

          {sortedGear.length > 0 && (
            <section className="pcSection">
              <h3 className="pcSectionTitle">使用的装备</h3>
              <div className="pcGearGrid">
                {sortedGear.map((g, gi) => {
                  const gearImg = resolveGearImage(g.name);
                  return (
                    <div key={g.slot + "-" + gi} className="pcGearCol">
                      <div className="pcGearVisual">
                        <span className="pcGearSlotTag">
                          {slotLabel(g.slot)}
                        </span>
                        {gearImg && (
                          <img
                            className="pcGearImg"
                            src={gearImg}
                            alt={g.name || slotLabel(g.slot)}
                            width={62}
                            height={62}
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
                          <AbilityIcon name={g.main} size={24} />
                        </span>
                        <span className="pcSubOrbs">
                          {(g.subs || []).slice(0, 3).map((sub, si) => (
                            <span
                              key={si}
                              className="pcSubOrb"
                              title={`副技能 · ${sub}`}
                            >
                              <AbilityIcon name={sub} size={15} />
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
                      <AbilityIcon name={item.name} size={20} />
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

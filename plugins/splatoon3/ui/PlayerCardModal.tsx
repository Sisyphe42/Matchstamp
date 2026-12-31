import { term } from "../i18n/game";
import { msg } from "../i18n";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { GearPiece, Player } from "../../../sdk/compat";
import { playerDisplayName, type PlayerIdentity } from "./DetailParts";
import { WeaponSticker } from "./Stickers";
import { CrownIcon } from "./GameIcons";
import {
  resolveBadgeImage,
  resolveBrandImage,
  resolveGearImage,
  resolveNameplateBackground,
  resolveOfficialSkillImage,
  resolveOfficialSpecialImage,
  resolveOfficialSubImage,
  resolveOfficialWeaponImage,
  useSplatAssetsReady,
} from "./splatAssets";
import { tallyAbilities, weaponKit } from "../model/weaponKits";
import { pickRandomInks } from "../assets/inkPool";

const SLOT_ORDER: Record<GearPiece["slot"], number> = {
  head: 0,
  clothing: 1,
  shoes: 2,
};

function slotLabel(slot: GearPiece["slot"]): string {
  return slot === "head"
    ? msg("头部")
    : slot === "clothing"
      ? msg("服装")
      : msg("鞋子");
}

function crownLabel(crown: string): string {
  const low = crown.trim().toLowerCase();
  if (low === "crown" || low === "true") return msg("皇冠");
  if (low === "x" || low === "x_rank") return msg("X 皇冠");
  return crown;
}

function OfficialSkillOrb({ name, size }: { name?: string; size: number }) {
  return (
    <img
      className="pcHiIcon pcSkillImg"
      src={resolveOfficialSkillImage(name)}
      alt=""
      title={term(name) || msg("空槽")}
      width={size}
      height={size}
      style={{ width: size, height: size }}
    />
  );
}

export function PlayerCardModal({
  player,
  teamInk,
  teamLabel,
  variant = "battle",
  children,
  close,
}: {
  player: PlayerIdentity;
  children: ReactNode;
  teamInk: string;
  teamLabel: string;
  variant?: "battle" | "coop";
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
  const displayName = playerDisplayName(player);
  const cardInk = useMemo(
    () => (variant === "battle" ? pickRandomInks(1)[0] : undefined),
    [player, variant],
  );
  const nplBg = resolveNameplateBackground(player.nameplate?.background);
  const nplTextColor = player.nameplate?.textColor || nplBg?.textColor;
  const nplBadges = (player.nameplate?.badges || [])
    .slice(0, 3)
    .map((id) => ({ id, src: resolveBadgeImage(id) }))
    .filter((b): b is { id: string; src: string } => Boolean(b.id && b.src));

  return (
    <dialog
      ref={ref}
      className="playerCardDialog"
      aria-label={msg("{0} 的名牌与配装", displayName)}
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

        <div className="pcBody">{children}</div>

        <button type="button" className="pcCloseBtn" onClick={close}>
          {msg("关闭")}
        </button>
      </div>
    </dialog>
  );
}

export function BattlePlayerKit({ player }: { player: Player }) {
  useSplatAssetsReady();
  const kit = useMemo(
    () => weaponKit(player.weapon, player.sub, player.special),
    [player.weapon, player.sub, player.special],
  );
  const weaponImg = resolveOfficialWeaponImage(player.weapon);
  const subImg = resolveOfficialSubImage(kit?.sub);
  const specialImg = resolveOfficialSpecialImage(kit?.special);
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
    <>
      <section className="pcSection">
        <h3 className="pcSectionTitle">{msg("使用的武器")}</h3>
        <div className="pcWeaponShowcase">
          <div className="pcWeaponArt">
            {weaponImg ? (
              <img
                className="pcHiIcon pcWeaponFlatImg"
                src={weaponImg}
                alt={term(player.weapon) || msg("武器")}
                width={84}
                height={84}
              />
            ) : (
              <WeaponSticker name={player.weapon} inline />
            )}
          </div>
          {kit && (subImg || specialImg) && (
            <div className="pcKitStack">
              {subImg && (
                <span
                  className="pcKitSlot"
                  title={msg("副武器 · {0}", term(kit.sub))}
                >
                  <img
                    className="pcHiIcon pcKitImg"
                    src={subImg}
                    alt={term(kit.sub)}
                    width={32}
                    height={32}
                  />
                </span>
              )}
              {specialImg && (
                <span
                  className="pcKitSlot"
                  title={msg("特殊武器 · {0}", term(kit.special))}
                >
                  <img
                    className="pcHiIcon pcKitImg"
                    src={specialImg}
                    alt={term(kit.special)}
                    width={32}
                    height={32}
                  />
                </span>
              )}
            </div>
          )}
        </div>
        <div className="pcWeaponMeta">
          <b className="pcWeaponName">
            {term(player.weapon) || msg("未知武器")}
          </b>
          {kit && (kit.sub || kit.special) && (
            <span className="pcWeaponKitText">
              {kit.sub && <span>{msg("副：{0}", term(kit.sub))}</span>}
              {kit.special && <span>{msg("特：{0}", term(kit.special))}</span>}
            </span>
          )}
        </div>
      </section>

      {sortedGear.length > 0 && (
        <section className="pcSection">
          <h3 className="pcSectionTitle">{msg("使用的装备")}</h3>
          <div className="pcGearGrid">
            {sortedGear.map((g, gi) => {
              const gearImg = resolveGearImage(g.name);
              const brandImg = resolveBrandImage(g.brand);
              return (
                <div key={g.slot + "-" + gi} className="pcGearCol">
                  <div className="pcGearVisual">
                    <div className="pcGearTopRow">
                      <span className="pcGearSlotTag">{slotLabel(g.slot)}</span>
                      {brandImg && (
                        <img
                          className="pcHiIcon pcBrandImg"
                          src={brandImg}
                          alt={g.brand || ""}
                          title={term(g.brand)}
                          width={18}
                          height={18}
                        />
                      )}
                    </div>
                    {gearImg && (
                      <img
                        className="pcGearImg"
                        src={gearImg}
                        alt={term(g.name) || slotLabel(g.slot)}
                        width={68}
                        height={68}
                        loading="lazy"
                      />
                    )}
                    {g.name && (
                      <span className="pcGearPieceName" title={term(g.name)}>
                        {term(g.name)}
                      </span>
                    )}
                  </div>
                  <div className="pcGearOrbs">
                    <span
                      className="pcMainOrb"
                      title={msg("主技能 · {0}", term(g.main))}
                    >
                      <OfficialSkillOrb name={g.main} size={26} />
                    </span>
                    <span className="pcSubOrbs">
                      {(g.subs || []).slice(0, 3).map((sub, si) => (
                        <span
                          key={si}
                          className="pcSubOrb"
                          title={msg("副技能 · {0}", term(sub))}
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
            <h3 className="pcSectionTitle">{msg("词条统计")}</h3>
            <span className="pcTallyTotal">{totalAp} AP</span>
          </div>
          <div className="pcTallyGrid">
            {tally.map((item) => (
              <div
                key={item.name}
                className={"pcTallyItem" + (item.mainOnly ? " isMainOnly" : "")}
                title={msg(
                  "{0} · 主 {1} 副 {2} ({3} AP)",
                  term(item.name),
                  item.mains,
                  item.subs,
                  item.ap,
                )}
              >
                <span className="pcTallyIcon">
                  <OfficialSkillOrb name={item.name} size={22} />
                </span>
                <span className="pcTallyInfo">
                  <span className="pcTallyName">{term(item.name)}</span>
                  <span className="pcTallyVal">
                    {item.mainOnly ? msg("主技能") : item.notation}
                    <small>{item.ap} AP</small>
                  </span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

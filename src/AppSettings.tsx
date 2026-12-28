import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Database,
  Info,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { Battle, Player, Profile } from "./model";
import type { Vault } from "./storage";
import { example } from "./core";
import { demoCoops, demoViews } from "./demoData";
import {
  coopBossCanonicalName,
  coopEventCanonicalName,
  coopFailReasonName,
  coopStageCanonicalName,
} from "./coopImport";
import { statConfig } from "./communitySync";
import { day, clock } from "./labels";
import type {
  AutoSyncInterval,
  AutoSyncPrefs,
  UseAutoSyncReturn,
} from "./autoSync";
import { prefersReducedMotion, type MotionPref } from "./motion";
import type { ColorMode } from "./colorMode";

if (typeof document !== "undefined") {
  void import("./settings.css");
}

export type RailMode = "pinned" | "compact" | "floating";

const BACKFILL_KEY_PREFIX = "matchreel-backfill:";
const APP_VERSION = "0.5.0";

function isSampleBattleId(id: string): boolean {
  const m = /^sample-(\d+)$/.exec(id);
  if (!m) return false;
  const idx = Number(m[1]);
  return Number.isInteger(idx) && idx >= 0 && idx <= 59;
}

const LEGACY_DEMO_GEAR_NAMES = new Set([
  "工作帽",
  "复刻夹克",
  "高帮球鞋",
  "战术护目镜",
  "暗影连帽衫",
  "厚底短靴",
  "复古头盔",
  "工装马甲",
  "重型工装靴",
  "渔夫帽",
  "学院风卫衣",
  "轻便跑鞋",
  "棒球反戴帽",
  "机能冲锋衣",
  "竞速钉鞋",
  "经典贝雷帽",
  "条纹针织衫",
  "帆布板鞋",
]);

const LEGACY_DEMO_PLAYER_NAMES = new Set([
  "我",
  "小墨",
  "浪花",
  "阿鲑",
  "海盐",
  "潮汐",
  "浮标",
  "Sora",
  "Kaito99",
  "しお",
  "Mochi",
  "はるき",
  "Yuzu_07",
  "おかか",
  "NekoWave",
  "いえもん",
  "Riku3",
  "まぐろ",
  "TacoInk",
  "すだち",
  "Luna.x",
  "こはく",
  "Kira24",
  "たこやき",
  "Vex88",
  "あおい",
  "Peko",
  "わかば",
  "Zeph",
  "みかん",
  "Nori_5",
  "くるみ",
]);

function isLegacyDemoPlayerName(name?: string): boolean {
  if (!name) return false;
  return LEGACY_DEMO_PLAYER_NAMES.has(name) || /^选手\s*\d+$/.test(name);
}

function needsBattleEnrichment(b: Battle): boolean {
  if (!isSampleBattleId(b.id)) return false;
  if (!b.rankAfter && !b.medals?.length) return true;
  if (
    b.players?.some((team) =>
      team.some((p) => !p.nameplate || isLegacyDemoPlayerName(p.name)),
    )
  )
    return true;
  if (
    b.players?.some((team) =>
      team.some((p) =>
        p.gear?.some(
          (g) => (g.name && LEGACY_DEMO_GEAR_NAMES.has(g.name)) || !g.brand,
        ),
      ),
    )
  )
    return true;
  return false;
}

function cloneGear(gear: Player["gear"]): Player["gear"] {
  return gear?.map((piece) => ({
    ...piece,
    ...(piece.subs ? { subs: [...piece.subs] } : {}),
  }));
}

function cloneNameplate(np: Player["nameplate"]): Player["nameplate"] {
  if (!np) return undefined;
  return {
    ...np,
    ...(np.badges ? { badges: [...np.badges] } : {}),
  };
}

function mergeSampleGear(
  current: Player["gear"],
  ref: Player["gear"],
): Player["gear"] {
  if (!ref) return current;
  if (!current) return cloneGear(ref);
  return current.map((piece, idx) => {
    const refPiece = ref.find((r) => r.slot === piece.slot) || ref[idx];
    if (!refPiece) return piece;
    const nextName =
      refPiece.name && (!piece.name || LEGACY_DEMO_GEAR_NAMES.has(piece.name))
        ? refPiece.name
        : piece.name;
    const nextBrand = !piece.brand && refPiece.brand ? refPiece.brand : piece.brand;
    if (nextName !== piece.name || nextBrand !== piece.brand) {
      return {
        ...piece,
        ...(nextName ? { name: nextName } : {}),
        ...(nextBrand ? { brand: nextBrand } : {}),
      };
    }
    return piece;
  });
}

function mergeSamplePlayers(
  current: Player[][] | undefined,
  sample: Player[][] | undefined,
): Player[][] | undefined {
  if (!sample) return current;
  if (!current) {
    return sample.map((team) =>
      team.map((player) => ({
        ...player,
        ...(player.nameplate
          ? { nameplate: cloneNameplate(player.nameplate) }
          : {}),
        ...(player.gear ? { gear: cloneGear(player.gear) } : {}),
      })),
    );
  }
  return current.map((team, ti) =>
    team.map((player, si) => {
      const ref = sample[ti]?.[si];
      if (!ref) return player;
      const gear = mergeSampleGear(player.gear, ref.gear);
      return {
        ...player,
        ...(isLegacyDemoPlayerName(player.name) ? { name: ref.name } : {}),
        ...(player.tag === undefined && ref.tag !== undefined
          ? { tag: ref.tag }
          : {}),
        ...(player.title === undefined && ref.title !== undefined
          ? { title: ref.title }
          : {}),
        ...(player.crown === undefined && ref.crown !== undefined
          ? { crown: ref.crown }
          : {}),
        ...(player.nameplate === undefined && ref.nameplate !== undefined
          ? { nameplate: cloneNameplate(ref.nameplate) }
          : {}),
        ...(gear ? { gear } : {}),
      };
    }),
  );
}

function mergeSampleBattle(b: Battle, ref: Battle): Battle {
  return {
    ...b,
    rankBefore: b.rankBefore ?? ref.rankBefore,
    rankAfter: ref.rankAfter,
    rankExpChange: b.rankExpChange ?? ref.rankExpChange,
    ...(b.rankUp === undefined && ref.rankUp ? { rankUp: ref.rankUp } : {}),
    powerKind: b.powerKind ?? ref.powerKind,
    powerBefore: b.powerBefore ?? ref.powerBefore,
    powerAfter: b.powerAfter ?? ref.powerAfter,
    ...(ref.medals?.length ? { medals: [...ref.medals] } : {}),
    ...(b.replayCode === undefined && ref.replayCode
      ? { replayCode: ref.replayCode }
      : {}),
    teams: b.teams ?? ref.teams?.map((t) => ({ ...t })),
    players: mergeSamplePlayers(b.players, ref.players),
  };
}

const LEGACY_COOP_WEAPONS = new Map([
  ["洗洁精", "回旋泼桶"],
  ["九六加仑", ".96加仑"],
  ["斯普拉泼桶", "飞溅泼桶"],
  ["长热泡枪", "远距爆破枪"],
  ["重桶旋转枪", "桶装旋转枪"],
  ["双枪杜宾", "双重清洁枪"],
]);

/**
 * Losslessly upgrades legacy `demo-splatoon3` profiles:
 * - Backfills 12 Salmon Run shifts when `coops === undefined` (respects empty `[]`).
 * - Enriches `sample-0..59` battles missing `rankAfter` and `medals`, preserving all
 *   user edits (`notes`, `tags`, `favorite`, `title`, `session`, `extra`).
 * - Backfills preset views only when `prefs.views === undefined`.
 * - Preserves `media`, `history`, `batches`, `name`, and all existing `prefs`.
 */
export function upgradeDemoProfile(p: Profile): Profile {
  if (p.id !== "demo-splatoon3" || !p.demo || p.game) return p;

  const needsCoops = p.coops === undefined;
  const needsCoopNames = Boolean(
    p.coops?.some(
      (c) =>
        c.id.startsWith("demo-coop-") &&
        (c.stage === "漂浮巨轮" ||
          c.stage === "生筋子学院" ||
          c.suppliedWeapons === undefined ||
          c.jobPoint === undefined ||
          c.bosses?.some((b) => b.name === "爆弹" || b.name === "高塔") ||
          c.waves?.some(
            (w) =>
              w.event === "搬运车" ||
              w.event === "巨大龙卷风" ||
              w.event === "烤架鱼",
          ) ||
          c.extra?.["失败原因"] === "全员阵亡" ||
          c.extra?.["失败原因"] === "金蛋不足" ||
          c.players?.some(
            (pl) =>
              isLegacyDemoPlayerName(pl.name) ||
              pl.uniform === undefined ||
              pl.special === undefined ||
              pl.weapons?.some((w) => LEGACY_COOP_WEAPONS.has(w)),
          )),
    ),
  );
  const needsViews = p.prefs.views === undefined;
  const needsBattles = p.battles.some(needsBattleEnrichment);

  let battles = p.battles;
  if (needsBattles) {
    const refById = new Map(example().battles.map((b) => [b.id, b]));
    battles = p.battles.map((b) => {
      if (!needsBattleEnrichment(b)) return b;
      const ref = refById.get(b.id);
      return ref ? mergeSampleBattle(b, ref) : b;
    });
  }

  let coops = p.coops;
  if (needsCoops) {
    coops = demoCoops();
  } else if (needsCoopNames && p.coops) {
    const refCoopById = new Map(demoCoops().map((c) => [c.id, c]));
    const next = p.coops.map((c) => {
      if (!c.id.startsWith("demo-coop-")) return c;
      const ref = refCoopById.get(c.id);
      if (!ref) return c;
      const stage = coopStageCanonicalName(c.stage);
      const bosses = c.bosses?.map((b) => {
        const name = coopBossCanonicalName(b.name);
        return name === b.name ? b : { ...b, name };
      });
      const waves = c.waves?.map((w, wi) => {
        const event = w.event ? coopEventCanonicalName(w.event) : w.event;
        const specialUses = w.specialUses ?? ref.waves?.[wi]?.specialUses;
        if (event === w.event && specialUses === w.specialUses) return w;
        return {
          ...w,
          ...(event !== undefined ? { event } : {}),
          ...(specialUses !== undefined ? { specialUses } : {}),
        };
      });
      const oldFail = c.extra?.["失败原因"];
      const nextFail = oldFail ? coopFailReasonName(oldFail) : undefined;
      const extra =
        oldFail && nextFail !== oldFail
          ? { ...c.extra, 失败原因: nextFail! }
          : c.extra;
      const players = c.players?.map((pl, idx) => {
        const refPl = ref.players?.[idx];
        const name = isLegacyDemoPlayerName(pl.name) && refPl?.name;
        const weapons = pl.weapons?.some((w) => LEGACY_COOP_WEAPONS.has(w))
          ? pl.weapons.map((w) => LEGACY_COOP_WEAPONS.get(w) ?? w)
          : undefined;
        const special = pl.special === undefined ? refPl?.special : undefined;
        const uniform = pl.uniform === undefined ? refPl?.uniform : undefined;
        const tag = pl.tag === undefined ? refPl?.tag : undefined;
        const title = pl.title === undefined ? refPl?.title : undefined;
        const nameplate =
          pl.nameplate === undefined && refPl?.nameplate
            ? cloneNameplate(refPl.nameplate)
            : undefined;
        if (
          !name &&
          !weapons &&
          !special &&
          !uniform &&
          !tag &&
          !title &&
          !nameplate
        )
          return pl;
        return {
          ...pl,
          ...(name ? { name } : {}),
          ...(weapons ? { weapons } : {}),
          ...(special ? { special } : {}),
          ...(uniform ? { uniform } : {}),
          ...(tag ? { tag } : {}),
          ...(title ? { title } : {}),
          ...(nameplate ? { nameplate } : {}),
        };
      });
      const changed =
        stage !== c.stage ||
        extra !== c.extra ||
        (c.suppliedWeapons === undefined && ref.suppliedWeapons !== undefined) ||
        (c.jobPoint === undefined && ref.jobPoint !== undefined) ||
        Boolean(bosses?.some((b, i) => b !== c.bosses?.[i])) ||
        Boolean(waves?.some((w, i) => w !== c.waves?.[i])) ||
        Boolean(players?.some((pl, i) => pl !== c.players?.[i]));
      if (!changed) return c;
      return {
        ...c,
        stage,
        ...(extra ? { extra } : {}),
        ...(bosses ? { bosses } : {}),
        ...(waves ? { waves } : {}),
        ...(players ? { players } : {}),
        ...(c.suppliedWeapons === undefined && ref.suppliedWeapons
          ? { suppliedWeapons: [...ref.suppliedWeapons] }
          : {}),
        ...(c.jobPoint === undefined && ref.jobPoint !== undefined
          ? {
              jobPoint: ref.jobPoint,
              jobScore: ref.jobScore,
              jobRate: ref.jobRate,
              jobBonus: ref.jobBonus,
            }
          : {}),
      };
    });
    if (next.some((c, i) => c !== p.coops?.[i])) coops = next;
  }

  if (coops === p.coops && !needsViews && !needsBattles) return p;

  return {
    ...p,
    battles,
    ...(coops !== p.coops ? { coops } : {}),
    ...(needsViews ? { prefs: { ...p.prefs, views: demoViews() } } : {}),
  };
}

export function upgradeVault(v: Vault): Vault {
  let changed = false;
  const profiles = v.profiles.map((p) => {
    const next = upgradeDemoProfile(p);
    if (next !== p) changed = true;
    return next;
  });
  return changed ? { ...v, profiles } : v;
}

function clearAllBackfillCursors(): number {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return 0;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(BACKFILL_KEY_PREFIX)) keys.push(k);
    }
    for (const k of keys) storage.removeItem(k);
    return keys.length;
  } catch {
    return 0;
  }
}

function readThirdPartyLicenses(): string {
  if (typeof document === "undefined") return "";
  const el = document.getElementById("third-party-licenses");
  if (!el) return "";
  if (
    typeof HTMLTemplateElement !== "undefined" &&
    el instanceof HTMLTemplateElement
  ) {
    return el.content.textContent?.trim() ?? "";
  }
  return el.textContent?.trim() ?? "";
}

export type AppSettingsProps = {
  db: Vault;
  guides: ReactNode;
  colorMode: ColorMode;
  onChangeColorMode: (mode: ColorMode) => void;
  rail: RailMode;
  onChangeRail: (mode: RailMode) => void;
  motion: MotionPref;
  onChangeMotion: (next: MotionPref) => void;
  onResetUiPrefs: () => void;
  online: boolean;
  autoSyncActive: boolean;
  autoSyncPrefs: AutoSyncPrefs;
  onAutoSyncPrefsChange: (next: AutoSyncPrefs) => void;
  autoSync: UseAutoSyncReturn;
  onCheckAutoSync: () => void;
  notify: (msg: string) => void;
  themeSwitch: ReactNode;
  artCredits: ReactNode;
};

const COLOR_OPTIONS = [
  { mode: "dark", label: "深色", icon: Moon },
  { mode: "light", label: "浅色", icon: Sun },
  { mode: "system", label: "跟随系统", icon: Monitor },
] as const;

const RAIL_OPTIONS: readonly { mode: RailMode; label: string }[] = [
  { mode: "pinned", label: "固定展开" },
  { mode: "compact", label: "固定收起" },
  { mode: "floating", label: "悬浮展开" },
];

const MOTION_OPTIONS: readonly { pref: MotionPref; label: string }[] = [
  { pref: "on", label: "开启" },
  { pref: "off", label: "关闭" },
  { pref: "auto", label: "跟随设备" },
];

export function AppSettings({
  db,
  guides,
  colorMode,
  onChangeColorMode,
  rail,
  onChangeRail,
  motion,
  onChangeMotion,
  onResetUiPrefs,
  online,
  autoSyncActive,
  autoSyncPrefs,
  onAutoSyncPrefsChange,
  autoSync,
  onCheckAutoSync,
  notify,
  themeSwitch,
  artCredits,
}: AppSettingsProps) {
  const [probed, setProbed] = useState<{
    done: boolean;
    configured: boolean;
    username: string;
  }>({ done: false, configured: false, username: "" });

  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    prefersReducedMotion(),
  );

  useEffect(() => {
    const mq = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    if (!online || autoSyncActive) return;
    const controller = new AbortController();
    statConfig(AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]))
      .then((res) => {
        if (!controller.signal.aborted) {
          setProbed({
            done: true,
            configured: res.configured,
            username: res.username,
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setProbed({ done: true, configured: false, username: "" });
        }
      });
    return () => controller.abort();
  }, [online, autoSyncActive]);

  const stats = useMemo(() => {
    const games = new Set(
      db.profiles.map((x) => x.game?.id ?? "splatoon3"),
    ).size;
    let battles = 0;
    let coops = 0;
    let media = 0;
    for (const profile of db.profiles) {
      battles += profile.battles.length;
      coops += profile.coops?.length ?? 0;
      media += profile.media.length;
    }
    return {
      games,
      profiles: db.profiles.length,
      battles,
      coops,
      media,
    };
  }, [db.profiles]);

  const licenses = useMemo(() => readThirdPartyLicenses(), []);

  const configured = autoSyncActive ? autoSync.configured : probed.configured;
  const username = autoSyncActive ? autoSync.username : probed.username;
  const keyReady = autoSyncActive
    ? autoSync.checkedAt !== null || !autoSync.checking
    : probed.done;

  const keyLabel = !online
    ? "离线不可用"
    : !keyReady
      ? "检查 .env 密钥中…"
      : configured
        ? username
          ? `已配置 .env 密钥 · @${username}`
          : "已配置 .env 密钥"
        : "未配置 .env 密钥";

  const checkedText = autoSync.checkedAt
    ? `${day(autoSync.checkedAt)} ${clock(autoSync.checkedAt)}`
    : "尚未检查";

  const motionHint =
    motion === "on"
      ? "强制启用过渡与侧栏动画"
      : motion === "off"
        ? "关闭界面过渡与侧栏展开动画"
        : reducedMotion
          ? "当前设备已开启减弱动态效果"
          : "跟随系统减弱动态效果偏好";

  return (
    <div className="settingsShell appSettings">
      <div className="settingsHero">
        <div className="settingsHeroMain">
          <span className="settingsHeroTitle">软件设置</span>
          <span className="settingsVersionBadge">v{APP_VERSION}</span>
        </div>
        <span className={"statusPill " + (online ? "ok" : "off")}>
          <i className="statusDot" aria-hidden="true" />
          {online ? "本机服务模式" : "离线单文件模式"}
        </span>
      </div>

      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Palette size={15} aria-hidden="true" />
          外观与导航
        </h2>
        <div className="settingsCard">
          {guides}
          <div className="settingRow">
            <div className="settingInfo">
              <b>颜色模式</b>
              <small>适用于本机所有游戏和档案</small>
            </div>
            <div className="settingControl">
              <div className="segControl colorModes" role="group" aria-label="颜色模式">
                {COLOR_OPTIONS.map(({ mode, label, icon: Icon }) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={colorMode === mode}
                    onClick={() => onChangeColorMode(mode)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="settingRow">
            <div className="settingInfo">
              <b>游戏主题</b>
              <small>在专属插画配色与简洁界面间切换</small>
            </div>
            <div className="settingControl">
              <div className="settingThemeSlot">{themeSwitch}</div>
            </div>
          </div>

          <div className="settingRow">
            <div className="settingInfo">
              <b>侧栏布局</b>
              <small>控制宽屏下左侧导航栏的停靠方式</small>
            </div>
            <div className="settingControl">
              <div className="segControl" role="group" aria-label="侧栏布局">
                {RAIL_OPTIONS.map((opt) => (
                  <button
                    key={opt.mode}
                    type="button"
                    aria-pressed={rail === opt.mode}
                    onClick={() => onChangeRail(opt.mode)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="settingRow">
            <div className="settingInfo">
              <b>动态效果</b>
              <small>{motionHint}</small>
            </div>
            <div className="settingControl">
              <div className="segControl" role="group" aria-label="动态效果">
                {MOTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.pref}
                    type="button"
                    aria-pressed={motion === opt.pref}
                    onClick={() => onChangeMotion(opt.pref)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          {online ? (
            <Wifi size={15} aria-hidden="true" />
          ) : (
            <WifiOff size={15} aria-hidden="true" />
          )}
          自动同步与本机服务
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>连接与凭据</b>
              <small>
                {online
                  ? "由本机代理读取 .env 凭据，密钥不进入浏览器存储"
                  : "单文件离线运行，自动检查仅在本机服务模式下可用"}
              </small>
            </div>
            <div className="settingControl">
              <div className="settingBadges">
                <span className={"statusPill " + (online ? "ok" : "off")}>
                  <i className="statusDot" aria-hidden="true" />
                  {online ? "本机服务模式" : "离线单文件模式"}
                </span>
                <span
                  className={
                    "statusPill " +
                    (!online ? "off" : configured ? "ok" : "warn")
                  }
                >
                  <i className="statusDot" aria-hidden="true" />
                  {keyLabel}
                </span>
              </div>
            </div>
          </div>

          {online && (
            <>
              <div className="settingRow">
                <div className="settingInfo">
                  <b>自动检查新局</b>
                  <small>定期比对 stat.ink 列表并在发现新上传时提醒</small>
                </div>
                <div className="settingControl">
                  <div className="settingInlineControls">
                    <label className="settingToggleLabel">
                      <input
                        type="checkbox"
                        className="settingToggleInput"
                        aria-label="自动检查新局"
                        checked={autoSyncPrefs.enabled}
                        onChange={(e) =>
                          onAutoSyncPrefsChange({
                            ...autoSyncPrefs,
                            enabled: e.target.checked,
                          })
                        }
                      />
                      <span>{autoSyncPrefs.enabled ? "已开启" : "已关闭"}</span>
                    </label>
                    <label className="settingSelectLabel">
                      <span>检查间隔</span>
                      <select
                        value={autoSyncPrefs.intervalMin}
                        disabled={!autoSyncPrefs.enabled}
                        onChange={(e) =>
                          onAutoSyncPrefsChange({
                            ...autoSyncPrefs,
                            intervalMin: Number(
                              e.target.value,
                            ) as AutoSyncInterval,
                          })
                        }
                      >
                        <option value={5}>5 分钟</option>
                        <option value={10}>10 分钟</option>
                        <option value={30}>30 分钟</option>
                      </select>
                    </label>
                  </div>
                </div>
              </div>

              <div className="settingRow">
                <div className="settingInfo">
                  <b>检查状态</b>
                  <small>
                    上次检查：{checkedText}
                    {autoSync.unmatched > 0
                      ? ` · 发现 ${autoSync.unmatched} 局新上传`
                      : ""}
                  </small>
                  {autoSync.error && (
                    <small className="settingError">{autoSync.error}</small>
                  )}
                </div>
                <div className="settingControl">
                  <button
                    type="button"
                    className="btn settingBtn"
                    disabled={autoSync.checking || !autoSyncActive}
                    title={
                      autoSyncActive
                        ? "立即检查 stat.ink 新上传的对局"
                        : "切至斯普拉遁 3 个人档案后可立即检查"
                    }
                    onClick={onCheckAutoSync}
                  >
                    <RefreshCw
                      size={14}
                      className={autoSync.checking ? "spinIcon" : undefined}
                    />
                    {autoSync.checking ? "检查中…" : "立即检查"}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Database size={15} aria-hidden="true" />
          全局存储与维护
        </h2>
        <div className="settingsCard">
          <div className="settingsMetricStrip" aria-label="本地数据统计">
            <div className="settingsMetricCell">
              <span>游戏数</span>
              <strong>{stats.games}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>档案数</span>
              <strong>{stats.profiles}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>对战总局数</span>
              <strong>{stats.battles}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>打工次数</span>
              <strong>{stats.coops}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>媒体素材数</span>
              <strong>{stats.media}</strong>
            </div>
          </div>

          <div className="settingRow">
            <div className="settingInfo">
              <b>历史补录断点</b>
              <small>清除历史导入游标，下次同步时重新扫描最新记录</small>
            </div>
            <div className="settingControl">
              <button
                type="button"
                className="btn settingBtn"
                onClick={() => {
                  const removed = clearAllBackfillCursors();
                  notify(
                    removed > 0
                      ? `已清空 ${removed} 个补录断点`
                      : "当前没有补录断点",
                  );
                }}
              >
                <Trash2 size={14} />
                清空补录断点
              </button>
            </div>
          </div>

          <div className="settingRow">
            <div className="settingInfo">
              <b>界面偏好</b>
              <small>恢复默认颜色模式、游戏主题、侧栏布局与动态效果</small>
            </div>
            <div className="settingControl">
              <button
                type="button"
                className="btn settingBtn"
                onClick={onResetUiPrefs}
              >
                <RotateCcw size={14} />
                恢复默认界面设置
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Info size={15} aria-hidden="true" />
          关于回场 · MatchReel
        </h2>
        <div className="settingsCard settingsAboutCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b className="settingsPrivacyLine">
                <ShieldCheck size={15} aria-hidden="true" />
                纯本地隐私边界
              </b>
              <small>
                战绩、笔记与素材关联仅存放在当前浏览器本地存储。
              </small>
            </div>
            <div className="settingControl">
              <span className="settingsVersionBadge">v{APP_VERSION}</span>
            </div>
          </div>

          <details className="settingsDisclosure">
            <summary>第三方开源许可</summary>
            <pre className="settingsCodeBox">
              {licenses ||
                "开源许可清单将随构建产物嵌入单文件页面（React、Lucide、Immer、idb-keyval、Archivo Black、s3-pixel-icons）。"}
            </pre>
          </details>

          {artCredits}
        </div>
      </section>
    </div>
  );
}

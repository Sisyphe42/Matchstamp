import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Cable,
  Database,
  ExternalLink,
  Github,
  Info,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { defaultPort, originFor } from "./runtime/address";
import type { Battle, CoopShift, Player, Profile } from "./model";
import type { Vault } from "./storage";
import { gameId, recordCount } from "./games";
import { example } from "./core";
import { demoCoops, demoRuleBattles, demoViews } from "./demoData";
import {
  coopBossCanonicalName,
  coopEventCanonicalName,
  coopFailReasonName,
  coopStageCanonicalName,
} from "./coopImport";
import { prefersReducedMotion, type MotionPref } from "./motion";
import { LicenseNotice } from "./LicenseNotice";
import type { ColorMode } from "./colorMode";

if (typeof document !== "undefined") {
  void import("./settings.css");
}

export type RailMode = "pinned" | "compact" | "floating";

const REPO_OWNER = "Sisyphe42";
const REPO_NAME = "Matchstamp";
const REPO_URL = ["https:", "", "github.com", REPO_OWNER, REPO_NAME].join("/");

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

const previousRotations = new Map([
  ["demo-coop-10", ["新叶射击枪", "电动马达滚筒", "桶装旋转枪", "双重清洁枪"]],
  ["demo-coop-12", ["斯普拉射击枪", "斯普拉机动枪", ".96加仑", "飞溅泼桶"]],
]);

function hasOriginalRotation(c: CoopShift) {
  const old = previousRotations.get(c.id);
  return (
    !!old &&
    c.source === "演示" &&
    (!c.suppliedWeapons ||
      (c.suppliedWeapons.length === 4 &&
        old.every((name, i) => c.suppliedWeapons![i] === name))) &&
    c.players?.length === 4 &&
    c.players.every(
      (p, i) =>
        p.weapons?.length === 3 &&
        p.weapons.every((name, j) => name === old[(i + j) % 4]),
    )
  );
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
          hasOriginalRotation(c) ||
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
  const addRules =
    !p.demoRulesAdded && p.battles.some((b) => isSampleBattleId(b.id));

  let battles = p.battles;
  if (needsBattles) {
    const refById = new Map(example().battles.map((b) => [b.id, b]));
    battles = p.battles.map((b) => {
      if (!needsBattleEnrichment(b)) return b;
      const ref = refById.get(b.id);
      return ref ? mergeSampleBattle(b, ref) : b;
    });
  }

  if (addRules) {
    const existing = new Set(battles.map((b) => b.id));
    battles = battles.concat(
      demoRuleBattles().filter((b) => !existing.has(b.id)),
    );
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
      const refreshRotation = hasOriginalRotation(c);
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
        const weapons = refreshRotation
          ? refPl?.weapons
          : pl.weapons?.some((w) => LEGACY_COOP_WEAPONS.has(w))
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
        ...((refreshRotation || c.suppliedWeapons === undefined) &&
        ref.suppliedWeapons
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

  if (coops === p.coops && !needsViews && battles === p.battles) return p;

  return {
    ...p,
    battles,
    ...(addRules ? { demoRulesAdded: true } : {}),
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
  themeSwitch: ReactNode;
  artCredits: ReactNode;
  runtime?: ReactNode;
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

function BrowserStorage() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<
    | "checking"
    | "available"
    | "requesting"
    | "granted"
    | "denied"
    | "failed"
    | "unsupported"
  >("checking");
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        if (
          location.protocol !== "https:" ||
          !navigator.storage?.persist ||
          !navigator.storage.persisted
        ) {
          setStatus("unsupported");
          return;
        }
        const granted = await navigator.storage.persisted();
        if (active) setStatus(granted ? "granted" : "available");
      } catch {
        if (active) setStatus("unsupported");
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, []);
  async function request() {
    setStatus("requesting");
    dialog.current?.showModal();
    try {
      setStatus((await navigator.storage.persist()) ? "granted" : "denied");
    } catch {
      setStatus("failed");
    }
  }
  const note = {
    checking: "正在检查存储状态…",
    available: "申请持久存储可降低被自动清理的风险。",
    requesting: "正在申请持久存储…",
    granted: "已启用持久存储，手动清理网站数据仍会删除记录。",
    denied: "浏览器未批准持久存储，请定期备份。",
    failed: "申请失败，请检查浏览器是否允许保存网站数据后重试。",
    unsupported: "当前环境无法申请持久存储，请定期备份。",
  }[status];
  return (
    <div className="settingRow">
      <div className="settingInfo">
        <b>档案只保存在当前浏览器和站点</b>
        <small>
          浏览器可能自动清理缓存和网站数据，档案和加密凭证也可能丢失。请定期在「档案资料」备份，凭证、原片和截图需另存。
        </small>
        <small role="status">{note}</small>
      </div>
      {(status === "available" ||
        status === "denied" ||
        status === "failed" ||
        status === "requesting") && (
        <button
          type="button"
          className="btn settingBtn"
          disabled={status === "requesting"}
          onClick={request}
        >
          <Database size={14} aria-hidden="true" />
          申请持久存储
        </button>
      )}
      <dialog
        className="sheet storageResult"
        ref={dialog}
        aria-label="持久存储"
      >
        <div className="sheetContent">
          <div className="sheetBody">
            <h2>持久存储</h2>
            <p role="status">{note}</p>
            <p className="muted">
              浏览器可能自动决定是否批准，无需弹出权限提示。请定期在「档案资料」备份，另存凭证和原片。
            </p>
            <form method="dialog">
              <button className="btn">知道了</button>
            </form>
          </div>
        </div>
      </dialog>
    </div>
  );
}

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
  themeSwitch,
  artCredits,
  runtime,
}: AppSettingsProps) {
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

  const stats = useMemo(() => {
    const games = new Set(db.profiles.map(gameId)).size;
    let records = 0;
    let media = 0;
    for (const profile of db.profiles) {
      records += recordCount(profile);
      media += profile.media.length;
    }
    return { games, profiles: db.profiles.length, records, media };
  }, [db.profiles]);

  const motionHint =
    motion === "on"
      ? "强制启用过渡与侧栏动画"
      : motion === "off"
        ? "关闭界面过渡与侧栏展开动画"
        : reducedMotion
          ? "当前设备已开启减弱动态效果"
          : "跟随系统减弱动态效果偏好";
  const web = import.meta.env.MODE === "web";
  const FeatureIcon = web ? Monitor : Cable;

  return (
    <div className="settingsShell appSettings">
      <section className="settingsHero">
        <div className="settingsHeroMain">
          <div className="settingInfo">
            <h2 className="brandEn" aria-label="Matchstamp" />
            <small>
              {web ? "应用于本站的所有游戏和档案" : "应用于本机的所有游戏和档案"}
            </small>
          </div>
        </div>
        <div data-guide="courses">{guides}</div>
      </section>

      {runtime ?? (
        <section
          className="settingsGroup"
          id="runtime-mcp"
          aria-label={web ? "网页版功能与限制" : "外部 AI"}
        >
          <h2 className="settingsGroupTitle">
            <FeatureIcon size={15} aria-hidden="true" />
            {web ? "网页版功能与限制" : "内置 AI 与外部 AI · MCP"}
          </h2>
          <div className="settingsCard">
            {web && (
              <>
                <div className="settingRow">
                  <div className="settingInfo">
                    <b>本地视频解析</b>
                    <small>
                      在「媒体」选择录像即可播放和解析，无需
                      AI，原片不会上传。浏览器无法解码的录像请先转为 H.264
                      编码的 MP4。
                    </small>
                  </div>
                </div>
                <BrowserStorage />
              </>
            )}
            <div className="settingRow">
              <div className="settingInfo">
                <b>需要 Matchstamp 本机版</b>
                <small>
                  {web
                    ? "使用内置 AI 生成复盘、开启 MCP 或加载本机游戏插件，请先启动本机版。网页版可以查看已保存的 AI 建议。"
                    : "双击「Matchstamp.exe」，在软件设置中连接内置 AI 或开启 MCP。离线版和本机版分开保存数据，迁移前请先备份档案。"}
                </small>
              </div>
              <a
                className="btn settingBtn"
                href={originFor(defaultPort) + "/#mcp"}
                target="_blank"
                rel="noopener noreferrer"
              >
                打开已启动的本机版
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      )}
      <section className="settingsGroup">
        <h2 className="settingsGroupTitle">
          <Palette size={15} aria-hidden="true" />
          外观与导航
        </h2>
        <div className="settingsCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b>颜色模式</b>
              <small>也可以随系统自动切换深浅色</small>
            </div>
            <div className="settingControl">
              <div
                className="segControl colorModes"
                role="group"
                aria-label="颜色模式"
              >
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
              <b>主题外观</b>
              <small>开启后显示各款游戏的插画和配色</small>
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
              <span>记录总数</span>
              <strong>{stats.records}</strong>
            </div>
            <div className="settingsMetricCell">
              <span>媒体素材数</span>
              <strong>{stats.media}</strong>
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
          关于 Matchstamp
        </h2>
        <div className="settingsCard settingsAboutCard">
          <div className="settingRow">
            <div className="settingInfo">
              <b className="settingsPrivacyLine">
                <ShieldCheck size={15} aria-hidden="true" />
                本地存储
              </b>
              <small>记录、笔记与素材关联保存在当前浏览器。</small>
            </div>
            <div className="settingControl">
              <span className={"statusPill " + (online ? "ok" : "off")}>
                <i className="statusDot" aria-hidden="true" />
                {online ? "本机服务模式" : web ? "网页版" : "离线单文件模式"}
              </span>
              <span className="settingsVersionBadge">
                v{import.meta.env.APP_VERSION}
              </span>
            </div>
          </div>

          <div className="settingRow settingsRepo">
            <span>开源仓库</span>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="在新标签页中打开 GitHub 仓库"
            >
              <Github size={16} aria-hidden="true" />
              {REPO_OWNER.toLowerCase()}/{REPO_NAME}
            </a>
          </div>

          <LicenseNotice
            id="third-party-licenses"
            title="第三方开源许可"
            fallback="软件许可清单随构建产物嵌入单文件页面。"
          />
          {artCredits}
        </div>
      </section>
    </div>
  );
}

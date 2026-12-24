import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Database,
  Info,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { Battle, Player, Profile } from "./model";
import type { Vault } from "./storage";
import { example } from "./core";
import { demoCoops, demoViews } from "./demoData";
import { statConfig } from "./communitySync";
import { day, clock } from "./labels";
import type {
  AutoSyncInterval,
  AutoSyncPrefs,
  UseAutoSyncReturn,
} from "./autoSync";

export type RailMode = "pinned" | "compact" | "floating";

const BACKFILL_KEY_PREFIX = "matchreel-backfill:";
const APP_VERSION = "0.5.0";

function isSampleBattleId(id: string): boolean {
  const m = /^sample-(\d+)$/.exec(id);
  if (!m) return false;
  const idx = Number(m[1]);
  return Number.isInteger(idx) && idx >= 0 && idx <= 59;
}

function needsBattleEnrichment(b: Battle): boolean {
  return isSampleBattleId(b.id) && !b.rankAfter && !b.medals?.length;
}

function cloneGear(gear: Player["gear"]): Player["gear"] {
  return gear?.map((piece) => ({
    ...piece,
    ...(piece.subs ? { subs: [...piece.subs] } : {}),
  }));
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
        ...(player.gear ? { gear: cloneGear(player.gear) } : {}),
      })),
    );
  }
  return current.map((team, ti) =>
    team.map((player, si) => {
      const ref = sample[ti]?.[si];
      if (!ref) return player;
      return {
        ...player,
        ...(player.tag === undefined && ref.tag !== undefined
          ? { tag: ref.tag }
          : {}),
        ...(player.title === undefined && ref.title !== undefined
          ? { title: ref.title }
          : {}),
        ...(player.crown === undefined && ref.crown !== undefined
          ? { crown: ref.crown }
          : {}),
        ...(player.gear === undefined && ref.gear !== undefined
          ? { gear: cloneGear(ref.gear) }
          : {}),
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
  const needsViews = p.prefs.views === undefined;
  const needsBattles = p.battles.some(needsBattleEnrichment);

  if (!needsCoops && !needsViews && !needsBattles) return p;

  let battles = p.battles;
  if (needsBattles) {
    const refById = new Map(example().battles.map((b) => [b.id, b]));
    battles = p.battles.map((b) => {
      if (!needsBattleEnrichment(b)) return b;
      const ref = refById.get(b.id);
      return ref ? mergeSampleBattle(b, ref) : b;
    });
  }

  return {
    ...p,
    battles,
    ...(needsCoops ? { coops: demoCoops() } : {}),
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
  if (typeof HTMLTemplateElement !== "undefined" && el instanceof HTMLTemplateElement) {
    return el.content.textContent?.trim() ?? "";
  }
  return el.textContent?.trim() ?? "";
}

export type AppSettingsProps = {
  db: Vault;
  rail: RailMode;
  onChangeRail: (mode: RailMode) => void;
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

const RAIL_OPTIONS: readonly { mode: RailMode; label: string }[] = [
  { mode: "pinned", label: "固定展开" },
  { mode: "compact", label: "固定收起" },
  { mode: "floating", label: "悬浮展开" },
];

export function AppSettings({
  db,
  rail,
  onChangeRail,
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

  return (
    <div className="stack appSettings">
      <section className="panel">
        <h2 className="appPanelTitle">
          <Palette size={17} />
          外观与导航
        </h2>
        <div className="appSettingGroup">{themeSwitch}</div>
        <div className="appSettingRow">
          <span className="appSettingLabel">侧栏布局</span>
          <div
            className="recordTabs railModeGroup"
            role="group"
            aria-label="侧栏布局"
          >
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
      </section>

      <section className="panel">
        <h2 className="appPanelTitle">
          {online ? <Wifi size={17} /> : <WifiOff size={17} />}
          自动同步与本机服务
        </h2>
        <div className="appStatusRow">
          <span className={"appBadge " + (online ? "ok" : "off")}>
            {online ? "本机服务模式" : "离线单文件模式"}
          </span>
          <span
            className={
              "appBadge " +
              (!online ? "off" : configured ? "ok" : "warn")
            }
          >
            {keyLabel}
          </span>
        </div>
        {online && (
          <div className="appSyncControls">
            <label className="appToggle">
              <input
                type="checkbox"
                checked={autoSyncPrefs.enabled}
                onChange={(e) =>
                  onAutoSyncPrefsChange({
                    ...autoSyncPrefs,
                    enabled: e.target.checked,
                  })
                }
              />
              自动检查新局
            </label>
            <label className="appInterval">
              检查间隔{" "}
              <select
                value={autoSyncPrefs.intervalMin}
                disabled={!autoSyncPrefs.enabled}
                onChange={(e) =>
                  onAutoSyncPrefsChange({
                    ...autoSyncPrefs,
                    intervalMin: Number(e.target.value) as AutoSyncInterval,
                  })
                }
              >
                <option value={5}>5 分钟</option>
                <option value={10}>10 分钟</option>
                <option value={30}>30 分钟</option>
              </select>
            </label>
            <span className="muted appCheckMeta">
              上次检查：{checkedText}
              {autoSync.unmatched > 0
                ? ` · 发现 ${autoSync.unmatched} 局新上传`
                : ""}
            </span>
            <button
              type="button"
              className="btn"
              disabled={autoSync.checking || !autoSyncActive}
              title={
                autoSyncActive
                  ? "立即检查 stat.ink 新上传的对局"
                  : "切至斯普拉遁 3 个人档案后可立即检查"
              }
              onClick={onCheckAutoSync}
            >
              <RefreshCw size={15} />
              {autoSync.checking ? "检查中…" : "立即检查"}
            </button>
          </div>
        )}
        {online && autoSync.error && (
          <p className="muted">{autoSync.error}</p>
        )}
      </section>

      <section className="panel">
        <h2 className="appPanelTitle">
          <Database size={17} />
          全局存储与维护
        </h2>
        <div className="appStatsGrid">
          <div className="appStatCard">
            <span>游戏数</span>
            <strong>{stats.games}</strong>
          </div>
          <div className="appStatCard">
            <span>档案数</span>
            <strong>{stats.profiles}</strong>
          </div>
          <div className="appStatCard">
            <span>对战总局数</span>
            <strong>{stats.battles}</strong>
          </div>
          <div className="appStatCard">
            <span>打工总班次</span>
            <strong>{stats.coops}</strong>
          </div>
          <div className="appStatCard">
            <span>媒体素材数</span>
            <strong>{stats.media}</strong>
          </div>
        </div>
        <div className="row wrap">
          <button
            type="button"
            className="btn"
            onClick={() => {
              const removed = clearAllBackfillCursors();
              notify(
                removed > 0
                  ? `已清空 ${removed} 个补录断点`
                  : "当前没有补录断点",
              );
            }}
          >
            <Trash2 size={15} />
            清空补录断点
          </button>
          <button
            type="button"
            className="btn"
            onClick={onResetUiPrefs}
          >
            <RotateCcw size={15} />
            恢复默认界面设置
          </button>
        </div>
      </section>

      <section className="panel appAbout">
        <h2 className="appPanelTitle">
          <Info size={17} />
          关于回场 · MatchReel
        </h2>
        <div className="appAboutMeta">
          <span className="appBadge">v{APP_VERSION}</span>
          <span className="appPrivacy">
            <ShieldCheck size={15} />
            纯本地隐私边界：战绩、笔记与素材关联仅存放在当前浏览器本地存储。
          </span>
        </div>
        <details className="appLicenses">
          <summary>第三方开源许可</summary>
          <pre>
            {licenses ||
              "开源许可清单将随构建产物嵌入单文件页面（React、Lucide、Immer、idb-keyval、Archivo Black、s3-pixel-icons）。"}
          </pre>
        </details>
        {artCredits}
      </section>
    </div>
  );
}

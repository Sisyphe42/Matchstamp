import { useRef, useState } from "react";
import {
  CalendarClock,
  ChevronDown,
  Download,
  History,
  Upload,
} from "lucide-react";
import { download } from "../core";
import { CoopBossIcon, CoopRuleIcon, LobbyIcon } from "../GameIcons";
import { WeaponSticker } from "../Stickers";
import { stageImage } from "../stageArt";
import { coopModes, supplyMode, randomSlot } from "../coopRotation";
import { fresh, type Snapshot } from "./cache";
import { canReadSchedule, scheduleCache } from "./client";
import {
  battles,
  groups,
  phase,
  rules,
  type Group,
  type Slot,
} from "./schedule";
import { useSchedule } from "./useSchedule";
import { RotationHistory, type HistoryProps } from "./RotationHistory";
import { localTime, range, remaining } from "./time";

const reasons = {
  limit: "来源限流",
  timeout: "读取超时",
  network: "暂时无法连接排班来源",
  invalid: "来源排班已过期、内容不完整或格式异常",
};

function Source({ data }: { data: ReturnType<typeof useSchedule> }) {
  const input = useRef<HTMLInputElement>(null);
  const { now, snapshot, busy, offline, retry, error } = data;
  const stale = snapshot && !fresh(snapshot, now);
  const resume = retry > now ? localTime(retry) : "";
  return (
    <div className="rotationSource">
      <div className="row wrap">
        <span>Splatoon3.ink</span>
        {snapshot && (
          <span>
            更新于 {localTime(snapshot.updated, true)} ·{" "}
            {stale ? "已过期" : "缓存有效"}
          </span>
        )}
        {canReadSchedule && resume && !error && !offline && (
          <span>{resume} 后自动更新</span>
        )}
        <div className="spacer" />
        {canReadSchedule && snapshot && (
          <button
            title="保存为离线版可读取的排班文件"
            onClick={() =>
              download(
                "Matchstamp-schedules.json",
                JSON.stringify({ format: "Matchstamp-schedules-v1", snapshot }),
              )
            }
          >
            <Download size={15} />
            导出排班
          </button>
        )}
        {!canReadSchedule && (
          <>
            <input
              hidden
              ref={input}
              type="file"
              accept=".json,application/json"
              aria-label="排班文件"
              onChange={(event) => {
                const f = event.target.files?.[0];
                if (f) void data.restore(f);
                event.target.value = "";
              }}
            />
            <button className="btn" onClick={() => input.current?.click()}>
              <Upload size={15} />
              读取排班文件
            </button>
          </>
        )}
      </div>
      <div role="status">
        {busy && <p>正在匿名读取公开排班…</p>}
        {!canReadSchedule && (
          <p>
            此入口不联网。可在 Matchstamp 本机版或 HTTPS
            网页版的「轮换」页导出排班，再在此读取。
          </p>
        )}
        {canReadSchedule && !busy && (error || offline) && (
          <p className="rotationWarning">
            {offline
              ? "当前离线，联网后自动检查。"
              : error && reasons[error] + "。"}
            {error && resume && resume + " 后自动重试。"}
          </p>
        )}
        {stale && (
          <p className="rotationWarning">仅供查阅，无法确认当前轮换。</p>
        )}
        {data.fileError && <p className="rotationWarning">{data.fileError}</p>}
        {snapshot && !scheduleCache.persistent() && (
          <p>浏览器无法保存排班，关闭页面后缓存会丢失。</p>
        )}
      </div>
    </div>
  );
}

function Stages({ slot }: { slot: Slot }) {
  return (
    <span className="rotationStages">
      {slot.stages.length ? (
        slot.stages.map((stage, i) => {
          const image = stageImage(stage);
          return (
            <span className="rotationMap" key={i}>
              {image && <img alt="" src={image} />}
              <b>{stage}</b>
            </span>
          );
        })
      ) : (
        <span className="rotationMap">
          <b>场地尚未公布</b>
        </span>
      )}
    </span>
  );
}

function Loadout({ slot }: { slot: Extract<Slot, { kind: "coop" }> }) {
  const mode = supplyMode(slot.weapons);
  return (
    <span className="rotationSupply">
      <span className="rotationWeapons">
        {slot.weapons.map((name, i) => (
          <span key={i}>
            <WeaponSticker name={name} inline />
            <span>
              {mode !== "grizzco" && randomSlot(name) === "rare"
                ? "熊先生印章武器"
                : randomSlot(name)
                  ? "随机"
                  : name}
            </span>
          </span>
        ))}
      </span>
      <span className="rotationKing">
        {mode !== "regular" && <strong>{coopModes[mode]}</strong>}
        {slot.boss ? (
          <>
            <CoopBossIcon name={slot.boss} size={24} />
            头目鲑鱼 · {slot.boss}
          </>
        ) : (
          slot.rule !== "eggstra_work" && "头目鲑鱼尚未公布"
        )}
      </span>
    </span>
  );
}

type View = { now: number; stale: boolean; open: (s: Slot) => void };
function RotationSlot({
  slot,
  now,
  stale,
  open,
  compact,
}: View & { slot: Slot; compact: boolean }) {
  const state = phase(slot, now);
  const label = stale ? "缓存" : state === "now" ? "进行中" : "接下来";
  const title = slot.kind === "battle" ? rules[slot.rule] : "";
  const supply = slot.kind === "coop" ? supplyMode(slot.weapons) : "regular";
  return (
    <button
      className={"rotationSlot" + (compact ? " compact" : "")}
      data-phase={stale ? "stale" : state}
      onClick={() => open(slot)}
      title="查看当前档案的历史"
      aria-label={[
        groups[slot.group],
        label,
        range(slot, now),
        title,
        slot.kind === "battle" ? slot.event : slot.weapons.join("、"),
        supply !== "regular" ? coopModes[supply] : "",
        slot.stages.join("、"),
        slot.kind === "coop" ? slot.boss : "",
        "查看历史",
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      <span className="rotationWhen">
        <strong>{label}</strong>
        <span>{range(slot, now)}</span>
        {!stale && state === "now" && <b>{remaining(slot.end, now)}</b>}
      </span>
      {slot.kind === "battle" && (
        <span className="rotationRule">
          {slot.event && <b>{slot.event} · </b>}
          {title}
        </span>
      )}
      <Stages slot={slot} />
      {slot.kind === "coop" && <Loadout slot={slot} />}
      <span className="rotationOpen">
        <History size={14} />
        历史
      </span>
    </button>
  );
}

function RotationGroup({
  group,
  snapshot,
  ...view
}: View & { group: Group; snapshot: Snapshot }) {
  const [expanded, toggle] = useState(false);
  const rows = snapshot.slots.filter(
    (slot) => slot.group === group && (view.stale || slot.end > view.now),
  );
  const coop = !Object.hasOwn(battles, group);
  const noCurrent = !view.stale && rows.length > 0 && rows[0].start > view.now;
  const limit = coop ? rows.length : 2;
  const announced =
    snapshot.festival &&
    snapshot.festival.end > view.now &&
    (group.startsWith("splatfest_") || group === "tricolor")
      ? snapshot.festival
      : undefined;
  const absent =
    !snapshot.known.includes(group) ||
    snapshot.slots.some((s) => s.group === group);
  return (
    <section
      className={"rotationGroup" + (rows.length ? "" : " unscheduled")}
      aria-label={groups[group]}
    >
      <header>
        {coop ? (
          <CoopRuleIcon
            rule={
              group === "big_run" || group === "eggstra_work"
                ? group
                : "regular"
            }
            size={27}
          />
        ) : (
          <LobbyIcon
            lobby={group === "tricolor" ? "splatfest_open" : group}
            size={24}
          />
        )}
        <h2>{groups[group]}</h2>
        {noCurrent && <small>当前没有排期</small>}
        {rows.length > limit && (
          <button aria-expanded={expanded} onClick={() => toggle(!expanded)}>
            {expanded ? "收起" : "全部 " + rows.length + " 轮"}
            <ChevronDown size={15} />
          </button>
        )}
      </header>
      {!rows.length ? (
        <p>
          {view.stale
            ? "缓存中没有可查阅的时段"
            : announced
              ? "祭典 " + range(announced, view.now) + " · 轮换尚未公布"
              : absent
                ? "后续轮换尚未公布"
                : "当前没有排期"}
        </p>
      ) : (
        <div className="rotationPeriods">
          {rows.slice(0, expanded ? rows.length : limit).map((s, i) => (
            <RotationSlot
              key={s.start + "-" + i}
              slot={s}
              compact={!coop && i > 0}
              {...view}
            />
          ))}
          {!view.stale && (rows.length === 1 || expanded || coop) && (
            <p>后续轮换尚未公布</p>
          )}
        </div>
      )}
    </section>
  );
}

export function Rotations(props: HistoryProps) {
  const data = useSchedule();
  const { snapshot, now } = data;
  const [kind, change] = useState<"battle" | "coop">("battle");
  const [filter, choose] = useState<Group | "all">("all");
  const [selected, open] = useState<Slot>();
  const options = (Object.keys(groups) as Group[]).filter(
    (g) => Object.hasOwn(battles, g) === (kind === "battle"),
  );
  const visible = filter === "all" ? options : [filter];
  const stale = !!snapshot && !fresh(snapshot, now);
  const priority = (group: Group) =>
    snapshot?.slots.some((s) => s.group === group && (stale || s.end > now))
      ? 0
      : 1;
  return (
    <div className="rotations" data-kind={kind}>
      <div className="rotationTools">
        <div className="rotationFilters" role="group" aria-label="轮换类型">
          {(["battle", "coop"] as const).map((k) => (
            <button
              key={k}
              aria-pressed={kind === k}
              onClick={() => {
                change(k);
                choose("all");
              }}
            >
              {k === "battle" ? "对战" : "打工"}
            </button>
          ))}
        </div>
        <select
          aria-label="轮换模式"
          value={filter}
          onChange={(event) => choose(event.target.value as Group | "all")}
        >
          <option value="all">全部模式</option>
          {options.map((g) => (
            <option key={g} value={g}>
              {groups[g]}
            </option>
          ))}
        </select>
        <div className="spacer" />
        <span>
          <CalendarClock size={16} />
          本地时间 · {Intl.DateTimeFormat().resolvedOptions().timeZone}
        </span>
      </div>
      <Source data={data} />
      {snapshot ? (
        <div className="rotationGrid">
          {visible
            .sort((a, b) => priority(a) - priority(b))
            .map((group) => (
              <RotationGroup
                key={group}
                group={group}
                snapshot={snapshot}
                now={now}
                stale={stale}
                open={open}
              />
            ))}
        </div>
      ) : (
        !data.busy && (
          <div className="rotationBlank">
            <CalendarClock size={40} />
            <h2>没有可用的排班缓存</h2>
            <p>公开排班仅供查询，不会添加个人战绩。</p>
          </div>
        )
      )}
      {selected && (
        <RotationHistory
          {...props}
          slot={selected}
          close={() => open(undefined)}
        />
      )}
    </div>
  );
}

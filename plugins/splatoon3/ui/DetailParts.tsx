import { term } from "../i18n/game";
import { getLanguage, msg, uiLabel } from "../i18n";
import {
  useLayoutEffect,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Actions, Battle, CoopShift, Player } from "../../../sdk/compat";
import { pickRandomInks } from "../assets/inkPool";
import { sourceLabels } from "../model/battleChanges";
import { CrownIcon } from "./GameIcons";

export function DetailNav({
  step,
  previous = msg("上一局"),
  next = msg("下一局"),
  hasPrev = true,
  hasNext = true,
}: {
  step: (n: number) => void;
  previous?: string;
  next?: string;
  hasPrev?: boolean;
  hasNext?: boolean;
}) {
  return (
    <div className="metaNav">
      <button
        type="button"
        title={previous}
        aria-label={previous}
        disabled={!hasPrev}
        onClick={() => step(-1)}
      >
        <ChevronLeft />
      </button>
      <button
        type="button"
        title={next}
        aria-label={next}
        disabled={!hasNext}
        onClick={() => step(1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}

export type PlayerIdentity = Pick<
  Player,
  | "teamRank"
  | "signal"
  | "name"
  | "me"
  | "tag"
  | "title"
  | "crown"
  | "nameplate"
  | "disconnected"
>;

export function playerDisplayName(player: PlayerIdentity) {
  return player.name || (player.me ? msg("我") : msg("匿名"));
}

export function RosterPlayerCell({
  player,
  openCard,
}: {
  player: PlayerIdentity;
  openCard: () => void;
}) {
  const displayName = playerDisplayName(player);
  const subMeta = [
    player.tag ? `#${player.tag}` : "",
    player.title,
    player.teamRank != null ? msg("队内第 {0}", player.teamRank) : "",
    player.signal != null ? msg("信号 {0}", player.signal) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <td className="rosterPlayerCell">
      <button
        type="button"
        className="rosterPlayerBtn"
        aria-label={msg("查看 {0} 的名牌与配装", displayName)}
        onClick={(e) => {
          e.stopPropagation();
          openCard();
        }}
      >
        <span className="rosterPlayer">
          <span className="rosterPlayerName">{displayName}</span>
          {player.me && player.name && (
            <span className="rosterMeTag">{msg("我")}</span>
          )}
          {player.crown && <CrownIcon crown={player.crown} size={20} />}
          {player.disconnected && (
            <span className="rosterDcTag">{msg("掉线")}</span>
          )}
        </span>
        {subMeta && (
          <span className="rosterPlayerSub" title={subMeta}>
            {subMeta}
          </span>
        )}
      </button>
    </td>
  );
}

export function useDetailNotes(a: Actions, record: Battle | CoopShift) {
  const coop = "rule" in record;
  const savedNote = record.notes || "";
  const savedTags = record.tags?.join(" ") || "";
  const [note, setNote] = useState(savedNote);
  const [tags, setTags] = useState(savedTags);
  useLayoutEffect(() => {
    setNote(savedNote);
    setTags(savedTags);
  }, [record.id, savedNote, savedTags]);
  const dirty = note !== savedNote || tags !== savedTags;
  const leave = () => !dirty || confirm(msg("要放弃未保存的笔记修改吗？"));

  function save() {
    const cleaned = tags.split(/[，,\s]+/).filter(Boolean);
    a.update((p) => {
      const row = (coop ? p.coops : p.battles)?.find((x) => x.id === record.id);
      if (row) {
        row.notes = note;
        row.tags = cleaned;
      }
    });
    setTags(cleaned.join(" "));
    a.notify(coop ? msg("打工笔记已更新") : msg("笔记已更新"));
  }

  const editor = (
    <>
      <h3 className="detailHeading">{msg("复盘笔记")}</h3>
      <textarea
        aria-label={msg("复盘笔记内容")}
        rows={3}
        placeholder={
          coop
            ? msg("记录这场打工的要点或特殊状况")
            : msg("这局有哪些值得回看的地方？")
        }
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="row detailNoteRow">
        <input
          className="grow"
          aria-label={coop ? msg("打工标签") : msg("对局标签")}
          value={tags}
          placeholder={msg("标签，用空格分隔")}
          onChange={(e) => setTags(e.target.value)}
        />
        <button
          type="button"
          className="btn primary"
          disabled={!dirty}
          onClick={save}
        >
          {msg("保存笔记")}
        </button>
      </div>
    </>
  );
  return { leave, editor };
}

function sourceLabel(key: string) {
  if (!key.startsWith("补全.")) return uiLabel(key);
  const field = key.slice(3);
  return msg("补全 · {0}", uiLabel(sourceLabels[field] ?? field));
}
export function DetailSource({
  record,
  children,
}: {
  record: Battle | CoopShift;
  children?: ReactNode;
}) {
  return (
    <details className="detailSource">
      <summary>
        {msg("数据来源 · {0}", term(record.source))}
        {record.sourceId && `　${record.sourceId}`}
      </summary>
      {"rule" in record ? (
        <>
          <p>
            {msg("结算明细　{0} 人 ·", record.players?.length ?? 0)}{" "}
            {msg("{0} 波", record.waves?.length ?? 0)}
          </p>
          {record.recording?.kingHp && <p>{msg("剩余血量　手动记录")}</p>}
        </>
      ) : (
        record.players && (
          <p>
            {msg("完整配装")}
            {
              record.players.flat().filter((p) => p.gear?.length === 3).length
            }{" "}
            {msg("/ {0} 人", record.players.flat().length)}
          </p>
        )
      )}
      {record.sourceAgent && <p>{msg("采集工具　{0}", record.sourceAgent)}</p>}
      {record.sourceCreated != null && (
        <p>
          {msg(
            "上传时间　{0}",
            new Date(record.sourceCreated).toLocaleString(getLanguage()),
          )}
        </p>
      )}
      {record.automated != null && (
        <p>
          {msg("自动上传")}
          {record.automated ? msg("是") : msg("否")}
        </p>
      )}
      {record.sourcePeriod != null && (
        <p>{msg("轮换编号　{0}", record.sourcePeriod)}</p>
      )}
      {record.stageKey && <p>{msg("场地键　{0}", record.stageKey)}</p>}
      {"weaponKey" in record && record.weaponKey && (
        <p>{msg("武器键　{0}", record.weaponKey)}</p>
      )}
      {"eventKey" in record && record.eventKey && (
        <p>{msg("活动编号　{0}", record.eventKey)}</p>
      )}
      {"kingKey" in record && record.kingKey && (
        <p>{msg("头目键　{0}", record.kingKey)}</p>
      )}
      {"predictedKing" in record && record.predictedKing && (
        <p>{msg("排班预计头目　{0}", term(record.predictedKing))}</p>
      )}
      {record.sourceNote && (
        <p>{msg("站内公开备注　{0}", record.sourceNote)}</p>
      )}
      {record.sourceLink && (
        <p>{msg("站内关联链接　{0}", record.sourceLink)}</p>
      )}
      {Object.entries(record.extra || {}).map(([k, v]) => (
        <p key={k}>
          {sourceLabel(k)}　
          {["金鲑鱼卵", "鲑鱼卵", "评价变化"].includes(k)
            ? uiLabel(String(v))
            : String(v)}
        </p>
      ))}
      {children}
    </details>
  );
}

export function RosterTeam({
  index,
  teamInk,
  inks = [],
  title,
  totals,
  children,
}: {
  index: number;
  teamInk: string;
  inks?: ReturnType<typeof pickRandomInks>;
  title: ReactNode;
  totals?: ReactNode;
  children: ReactNode;
}) {
  const [bite, under, headA, headB] = inks;
  const teamStyle = {
    "--team-ink": teamInk,
    ...(bite
      ? {
          "--ink-bite": bite.cssUrl,
          "--ink-bite-rot": bite.rot,
        }
      : {}),
    ...(under
      ? {
          "--ink-under": under.cssUrl,
          "--ink-under-rot": under.rot,
        }
      : {}),
    ...(headA
      ? {
          "--ink-head-a": headA.cssUrl,
          "--ink-head-a-rot": headA.rot,
        }
      : {}),
    ...(headB
      ? {
          "--ink-head-b": headB.cssUrl,
          "--ink-head-b-rot": headB.rot,
        }
      : {}),
  } as CSSProperties;
  return (
    <section className="rosterTeamBlock" data-team={index} style={teamStyle}>
      <header className="rosterTeamHead">
        {inks.length > 0 && (
          <span className="rosterTeamHeadInk" aria-hidden="true" />
        )}
        <span className="rosterTeamTitleWrap">
          {inks.length > 0 && (
            <>
              <span className="rosterTeamRibbonInkUnder" aria-hidden="true" />
              <span className="rosterTeamRibbonShadow" aria-hidden="true" />
              <i className="rosterTeamSlash" aria-hidden="true" />
            </>
          )}
          {title}
        </span>
        {totals}
      </header>
      <div className="scroll rosterTableScroll">{children}</div>
    </section>
  );
}

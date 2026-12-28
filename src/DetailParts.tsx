import {
  useLayoutEffect,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Actions, Battle, CoopShift, Player } from "./model";
import { pickRandomInks } from "./inkPool";
import { CrownIcon } from "./GameIcons";

export function DetailNav({
  step,
  previous = "上一局",
  next = "下一局",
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
  "name" | "me" | "tag" | "title" | "crown" | "nameplate" | "disconnected"
>;

export function playerDisplayName(player: PlayerIdentity) {
  return player.name || (player.me ? "我" : "匿名");
}

export function RosterPlayerCell({
  player,
  openCard,
}: {
  player: PlayerIdentity;
  openCard: () => void;
}) {
  const displayName = playerDisplayName(player);
  const subMeta = [player.tag ? `#${player.tag}` : "", player.title]
    .filter(Boolean)
    .join(" · ");
  return (
    <td className="rosterPlayerCell">
      <button
        type="button"
        className="rosterPlayerBtn"
        aria-label={`查看 ${displayName} 的名牌与配装`}
        onClick={(e) => {
          e.stopPropagation();
          openCard();
        }}
      >
        <span className="rosterPlayer">
          <span className="rosterPlayerName">{displayName}</span>
          {player.me && player.name && <span className="rosterMeTag">我</span>}
          {player.crown && <CrownIcon crown={player.crown} size={20} />}
          {player.disconnected && <span className="rosterDcTag">掉线</span>}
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
  const leave = () => !dirty || confirm("要放弃未保存的笔记修改吗？");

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
    a.notify(coop ? "打工笔记已更新" : "笔记已更新");
  }

  const editor = (
    <>
      <h3 className="detailHeading">复盘笔记</h3>
      <textarea
        aria-label="复盘笔记内容"
        rows={3}
        placeholder={
          coop ? "记录这场打工的要点或特殊状况" : "这局有哪些值得回看的地方？"
        }
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="row detailNoteRow">
        <input
          className="grow"
          aria-label={coop ? "打工标签" : "对局标签"}
          value={tags}
          placeholder="标签，用空格分隔"
          onChange={(e) => setTags(e.target.value)}
        />
        <button
          type="button"
          className="btn primary"
          disabled={!dirty}
          onClick={save}
        >
          保存笔记
        </button>
      </div>
    </>
  );
  return { leave, editor };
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
        数据来源 · {record.source}
        {record.sourceId && `　${record.sourceId}`}
      </summary>
      {Object.entries(record.extra || {}).map(([k, v]) => (
        <p key={k}>
          {k}　{String(v)}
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

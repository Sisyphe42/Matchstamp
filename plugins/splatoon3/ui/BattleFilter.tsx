import { term } from "../i18n/game";
import { getLanguage, msg, uiLabel } from "../i18n";
import { NotebookPen, Video } from "lucide-react";
import type { ReactNode } from "react";
import { MedalIcon, SpecialIcon } from "./GameIcons";
import { StatSticker } from "./Stickers";
import { clock, day, duration, type Battle } from "../../../sdk/compat";
import {
  durationLabel,
  durationOption,
  margins,
  readDuration,
  specialWeapon,
} from "../model/battleFacets";
import { medalCounts, tierLabels } from "../model/medals";

export type Append = (battle: Battle, field: string, option?: string) => void;
export function FilterHit({
  b,
  field,
  append,
  children,
  option,
  title,
  label,
}: {
  b: Battle;
  field: string;
  append: Append;
  children: ReactNode;
  option?: string;
  title?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      className="filterHit"
      data-filter={field}
      aria-label={label}
      title={
        title ??
        (field === "duration" && b.duration != null
          ? msg("追加局时 · {0}", durationLabel(b.duration))
          : msg("追加筛选"))
      }
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        append(
          b,
          field,
          option ??
            (field === "duration" && b.duration != null
              ? durationOption(b.duration)
              : undefined),
        );
      }}
    >
      {children}
    </button>
  );
}

type HitProps = { b: Battle; append: Append; card?: boolean };

export function TimeFilters({
  b,
  append,
  session,
  card,
}: HitProps & { session?: string }) {
  if (!b.time)
    return (
      <span className={card ? "bcTime" : "btTimeCell"}>{msg("时间待补")}</span>
    );
  const date = day(b.time);
  const stamp = date + " " + clock(b.time);
  return (
    <span className={card ? "bcTime" : "btTimeCell"}>
      <FilterHit
        b={b}
        append={append}
        field="time"
        label={date}
        title={msg("筛选日期 · {0}", date)}
      >
        <span className="btYear">{date.slice(0, 5)}</span>
        {date.slice(5)}
      </FilterHit>
      <FilterHit
        b={b}
        append={append}
        field="session"
        label={clock(b.time)}
        title={msg("{0} · 筛选场次", stamp) + " " + (session || msg("未知"))}
      >
        {clock(b.time)}
      </FilterHit>
    </span>
  );
}

export function SpecialFilters({ b, append, card }: HitProps) {
  const name = specialWeapon(b);
  const uses = b.specials ?? "—";
  return (
    <span className={card ? "bcSpecial" : "btSpecialCell"}>
      {name ? (
        <FilterHit
          b={b}
          append={append}
          field="specialWeapon"
          label={term(name)}
          title={msg("筛选特殊武器 · {0}", term(name))}
        >
          <span className="bcStatSp">
            <SpecialIcon name={name} size={card ? 14 : 17} />
            <span>{card ? msg("特殊") : term(name)}</span>
          </span>
        </FilterHit>
      ) : card ? (
        <span>{msg("特殊")}</span>
      ) : (
        <StatSticker index={3} />
      )}
      <FilterHit
        b={b}
        append={append}
        field="specials"
        label={msg("特殊武器使用次数 {0}", uses)}
        title={msg("筛选使用次数 · {0}", uses)}
      >
        {card ? <strong>{uses}</strong> : uses}
      </FilterHit>
    </span>
  );
}

export function FilterChip({
  field,
  item,
  text,
  change,
}: {
  field: string;
  item: string;
  text: string;
  change: (next?: string) => void;
}) {
  const range = field === "duration" ? readDuration(item) : undefined;
  const prefix =
    field === "time"
      ? msg("日期") + " "
      : field === "session"
        ? msg("场次") + " "
        : "";
  const remove = (
    <button className="chip" onClick={() => change()}>
      {range ? msg("局时 {0}", duration(range.seconds)) : prefix + text} ×
    </button>
  );
  if (!range) return remove;
  const title = durationLabel(range.seconds, range.margin);
  return (
    <span className="durationChip" title={title}>
      {remove}
      <select
        aria-label={msg("局时 {0} 的浮动范围", duration(range.seconds))}
        title={title}
        value={range.margin}
        onChange={(e) =>
          change(durationOption(range.seconds, Number(e.target.value)))
        }
      >
        {margins.map((n) => (
          <option key={n} value={n}>
            {n ? msg("±{0} 秒", n) : msg("精确")}
          </option>
        ))}
      </select>
    </span>
  );
}

export function BattleFlags({
  b,
  append,
  media,
  card = false,
}: {
  b: Battle;
  append: Append;
  media: boolean;
  card?: boolean;
}) {
  const notes = !!b.notes?.trim();
  const size = card ? 15 : 12;
  if (!media && !notes) return null;
  return (
    <span className={card ? "bcFlags" : "btStageFlags"}>
      {notes && (
        <FilterHit
          b={b}
          append={append}
          field="hasNotes"
          label={msg("有笔记")}
          title={msg("追加筛选 · 有笔记")}
        >
          <NotebookPen size={size} aria-hidden="true" />
        </FilterHit>
      )}
      {media && (
        <FilterHit
          b={b}
          append={append}
          field="hasMedia"
          label={msg("已关联素材")}
          title={msg("追加筛选 · 已关联素材")}
        >
          <Video size={size} aria-hidden="true" />
        </FilterHit>
      )}
    </span>
  );
}

export function MedalCounts({ b, append }: { b: Battle; append: Append }) {
  if (!b.medals?.length)
    return (
      <FilterHit b={b} append={append} field="medals" option="无徽章记录">
        —
      </FilterHit>
    );
  const counts = medalCounts(b);
  return (
    <span className="medalCounts">
      {(["gold", "silver", "unknown"] as const).map((t) => {
        if (!counts[t]) return null;
        const label = msg("{0}徽章", uiLabel(tierLabels[t]));
        const content = (
          <span className={"medalCount " + t}>
            {t !== "unknown" && <MedalIcon tier={t} size={15} />}
            <span>{uiLabel(tierLabels[t])}</span> {counts[t]}
          </span>
        );
        return (
          <FilterHit
            key={t}
            b={b}
            field="medals"
            append={append}
            option={tierLabels[t] + "徽章"}
            label={uiLabel(tierLabels[t]) + " " + counts[t]}
            title={
              label +
              " ×" +
              counts[t] +
              " · " +
              b.medals?.map(term).join(getLanguage() === "en" ? ", " : "、")
            }
          >
            {content}
          </FilterHit>
        );
      })}
    </span>
  );
}

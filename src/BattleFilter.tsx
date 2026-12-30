import { NotebookPen, Video } from "lucide-react";
import type { ReactNode } from "react";
import { MedalIcon } from "./GameIcons";
import type { Battle } from "./model";
import { medalCounts, tierLabels } from "./medals";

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
      aria-label={label}
      title={title ?? "追加筛选"}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        append(b, field, option);
      }}
    >
      {children}
    </button>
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
          label="有笔记"
          title="追加筛选 · 有笔记"
        >
          <NotebookPen size={size} aria-hidden="true" />
        </FilterHit>
      )}
      {media && (
        <FilterHit
          b={b}
          append={append}
          field="hasMedia"
          label="已关联素材"
          title="追加筛选 · 已关联素材"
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
        const label = tierLabels[t] + "徽章";
        const content = (
          <span className={"medalCount " + t}>
            {t !== "unknown" && <MedalIcon tier={t} size={15} />}
            {tierLabels[t]} {counts[t]}
          </span>
        );
        return counts[t] ? (
          <FilterHit
            key={t}
            b={b}
            field="medals"
            append={append}
            option={label}
            title={"追加筛选" + label + " · " + b.medals?.join("、")}
          >
            {content}
          </FilterHit>
        ) : (
          t !== "unknown" && (
            <span key={t} className="emptyMedal">
              {content}
            </span>
          )
        );
      })}
    </span>
  );
}

import { getLanguage, msg } from "./i18n";
import { useContext, useState } from "react";
import { gameId } from "./games";
import { resolveGamePlugin } from "./host/registry/builtins";
import { AiLauncher } from "./ai/context";
import { ArrowUpRight, Play, Sparkles, Trash2 } from "lucide-react";
import type { Actions, AiReview, ReviewTarget } from "./model";
import { reviewsFor, reviewTimeAvailable } from "./reviews";
import { clock } from "./mediaCore";
import "./reviews.css";

type Props = Pick<Actions, "profile" | "update"> & {
  target?: ReviewTarget;
  id?: string;
  open?: (review: AiReview) => void;
  jump?: (time: number) => void;
  pause?: () => number;
};

export function ReviewList({
  profile,
  update,
  target,
  id,
  open,
  jump,
  pause,
}: Props) {
  const [limit, show] = useState(4);
  const launch = useContext(AiLauncher);
  const rows =
    target && id ? reviewsFor(profile, target, id) : profile.aiReviews;
  const available =
    launch &&
    (target === "media"
      ? profile.media.some((m) => m.id === id && m.kind !== "code")
      : target ||
        profile.battles.length ||
        profile.coops?.length ||
        profile.media.some((m) => m.kind !== "code"));
  const action = available ? (
    <button
      type="button"
      className="btn aiLaunch"
      onClick={() =>
        launch.current?.(
          target && id ? { kind: target, id, time: pause?.() } : undefined,
        )
      }
    >
      <Sparkles size={15} aria-hidden />
      {msg("AI 复盘")}
    </button>
  ) : null;
  if (!rows?.length)
    return (
      action && (
        <div className={!target ? "reviewFeed" : undefined}>{action}</div>
      )
    );
  function label(row: AiReview) {
    const key = row.targetId;
    if (row.target === "media")
      return profile.media.find((m) => m.id === key)?.name || msg("查看素材");
    const label = resolveGamePlugin(gameId(profile)).workspace?.reviewLabel?.(profile, row);
    if (label) return label;
    const b = profile.battles.find((b) => b.id === key);
    return b?.title || b?.stage || msg("查看对局");
  }
  function discard(row: AiReview) {
    if (confirm(msg("移除这条 AI 建议？手写笔记和解析结果会保留。")))
      update((p) => {
        p.aiReviews = p.aiReviews?.filter((r) => r.id !== row.id);
      });
  }
  return (
    <section
      className={"aiReviews" + (!target ? " panel reviewFeed" : "")}
      aria-label={msg("AI 建议")}
    >
      <h3>
        <Sparkles size={16} aria-hidden />
        {msg("AI 建议")} <span>{rows.length}</span>
        {action}
      </h3>
      {rows.slice(0, limit).map((row) => (
        <article key={row.id}>
          <div className="reviewHead">
            {row.time != null && (
              <button
                type="button"
                className="reviewTime"
                disabled={!reviewTimeAvailable(profile, row)}
                title={
                  reviewTimeAvailable(profile, row)
                    ? msg("跳到建议时间")
                    : msg("时间已超出当前录像，请检查原文件")
                }
                onClick={() => (jump ? jump(row.time!) : open?.(row))}
              >
                <Play size={12} aria-hidden />
                {clock(row.time)}
                {row.end != null ? " – " + clock(row.end) : ""}
              </button>
            )}
            <b>{row.title}</b>
            <button
              type="button"
              className="reviewRemove"
              aria-label={msg("移除 AI 建议 · {0}", row.title)}
              onClick={() => discard(row)}
            >
              <Trash2 size={15} />
            </button>
          </div>
          <p>{row.text}</p>
          <div className="reviewMeta">
            {open && (
              <button
                type="button"
                onClick={() =>
                  open(
                    reviewTimeAvailable(profile, row)
                      ? row
                      : { ...row, time: undefined, end: undefined },
                  )
                }
              >
                {label(row)}
                <ArrowUpRight size={14} />
              </button>
            )}
            <span>
              {row.source === "builtin"
                ? [msg("内置 AI"), row.model].filter(Boolean).join(" · ")
                : msg("外部 AI")}{" "}
              ·{" "}
              {new Date(row.createdAt).toLocaleString(getLanguage(), {
                year: "numeric",
                month: "numeric",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
        </article>
      ))}
      {rows.length > limit && (
        <button
          type="button"
          className="textBtn"
          onClick={() => show(limit + 8)}
        >
          {msg("查看更多建议")}
        </button>
      )}
    </section>
  );
}

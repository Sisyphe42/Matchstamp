import { gameId } from "../games";
import { resolveGamePlugin } from "../host/registry/builtins";
import type { Battle, Profile, Mark } from "../model";
import { clipError, createMark, linkError, spanError } from "../mediaCore";
import { addReview } from "../reviews";
import { bookmarkIdentity } from "./media";
import { Access, OperationError, requireAccess } from "./access";
import type { Command } from "./protocol";

export type WriteCommand = Extract<
  Command,
  {
    action:
      | "create_match"
      | "update_record"
      | "write_review"
      | "create_bookmark"
      | "link_media";
  }
>;

function sameFields<T extends object>(stored: T, requested: T) {
  for (const key of Object.keys(requested) as (keyof T)[])
    requireAccess(
      JSON.stringify(stored[key]) === JSON.stringify(requested[key]),
      "该 key 已用于不同内容，请检查记录。",
    );
}

export function writeReview(
  p: Profile,
  args: Extract<WriteCommand, { action: "write_review" }>["args"],
  a: Access,
  origin: { source: "external" } | { source: "builtin"; model: string },
) {
  requireAccess(a.grants.write, "未授权写入。");
  const { handle, key, title, text, time, end } = args;
  const item = a.lookup(p, handle);
  requireAccess(
    item.kind !== "media" || item.row.kind !== "code",
    "回放码请关联对局后在对局上写入建议。",
  );
  if (time !== undefined || end !== undefined) {
    requireAccess(
      item.kind === "media" && item.row.kind === "video" && time !== undefined,
      "只有录像可指定时间段，须提供开始时间。",
    );
    requireAccess(
      item.row.duration != null,
      "请在 Matchstamp 载入录像以验证时长。",
    );
    const error = spanError({ start: time, end }, item.row.duration);
    if (error) throw new OperationError(error);
  }
  try {
    const created = addReview(p, {
      id: key,
      target: item.kind,
      targetId: item.row.id,
      ...origin,
      createdAt: Date.now(),
      title,
      text,
      time,
      end,
    });
    return { handle, created };
  } catch {
    throw new OperationError("该 key 已用于其他建议，请核对输入。");
  }
}

export function applyWrite(
  p: Profile,
  cmd: WriteCommand,
  a: Access,
): Record<string, unknown> {
  requireAccess(a.grants.write, "未授权写入。");
  switch (cmd.action) {
    case "create_match": {
      const {
        key,
        title,
        time,
        mode,
        stage,
        weapon,
        lobby,
        result,
        duration,
        kills,
        assists,
        deaths,
        specials,
        ink,
      } = cmd.args;
      const ai = resolveGamePlugin(gameId(p)).ai;
      const id = "external:" + key;
      const match: Battle = {
        id,
        source: "外部 AI",
        title,
        time,
        mode: ai?.normalizeCreateMode ? ai.normalizeCreateMode(mode) : mode,
        stage,
        weapon: weapon ?? "",
        lobby: lobby ?? "",
        version: "",
        result,
        duration,
        kills,
        assists,
        deaths,
        specials,
        ink,
      };
      const previous = p.battles.find((b) => b.id === id);
      if (previous) sameFields(previous, match);
      else {
        p.battles.unshift(match);
        ai?.onLegacyRecordCreated?.(p, match);
      }
      return { created: !previous, handle: a.handle("battle", id) };
    }
    case "update_record": {
      const { handle, favorite, addTags } = cmd.args;
      const item = a.lookup(p, handle);
      requireAccess(item.kind !== "media", "请指定一条记录。");
      requireAccess(
        favorite !== undefined || addTags,
        "请指定收藏状态或要追加的标签。",
      );
      if (favorite !== undefined) item.row.favorite = favorite;
      if (addTags) {
        const tags = [...new Set([...(item.row.tags ?? []), ...addTags])];
        requireAccess(tags.length <= 100, "标签过多，请先在 Matchstamp 整理。");
        item.row.tags = tags;
      }
      return { handle, saved: true };
    }
    case "write_review":
      return writeReview(p, cmd.args, a, { source: "external" });
    case "create_bookmark": {
      const { handle, key, time, end, title, tags, notes } = cmd.args;
      const m = a.media(p, handle);
      requireAccess(
        m.kind === "video" && m.duration != null,
        "请先在 Matchstamp 载入录像，确认时长。",
      );
      const mark: Mark = {
        id: "external:" + key,
        time,
        end,
        title,
        tags,
        notes,
      };
      const prev = p.media.find((entry) =>
        entry.marks.some((t) => t.id === mark.id),
      );
      if (prev) {
        requireAccess(m.id === prev.id, "该 key 已用于其他录像。");
        sameFields(
          prev.marks.find((t) => t.id === mark.id)!,
          mark,
        );
        return {
          handle,
          created: false,
          bookmark: bookmarkIdentity(
            a,
            m,
            prev.marks.find((t) => t.id === mark.id)!,
          ),
        };
      }
      const error = clipError({ start: time, end }, m.links, m.duration);
      if (error) throw new OperationError(error);
      m.marks = createMark(m, mark);
      return { handle, created: true, bookmark: bookmarkIdentity(a, m, mark) };
    }
    case "link_media": {
      const { handle, record, start, end, offset } = cmd.args;
      const m = a.media(p, handle);
      const item = a.lookup(p, record);
      requireAccess(item.kind === "battle", "请指定要关联的对局。");
      if (m.kind === "video")
        requireAccess(
          start !== undefined && m.duration != null,
          "请指定录像起点并在 Matchstamp 确认时长。",
        );
      else
        requireAccess(
          start === undefined && end === undefined && offset === undefined,
          "图片或回放码不接受时间段。",
        );
      const candidate = {
        battleId: item.row.id,
        start: start ?? 0,
        end,
        offset,
      };
      if (
        m.links.some(
          (l) =>
            l.battleId === candidate.battleId &&
            l.start === candidate.start &&
            l.end === end &&
            l.offset === offset,
        )
      )
        return { handle, created: false };
      const error = linkError(m, candidate);
      if (error) throw new OperationError(error);
      m.links.push(candidate);
      m.links.sort((l, r) => l.start - r.start);
      return { handle, created: true };
    }
  }
}

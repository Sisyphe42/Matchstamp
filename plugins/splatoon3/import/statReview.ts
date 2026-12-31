import { msg } from "../i18n";
import {
  knownStatInkIds,
  readHistory,
  validateStatInkRecord,
  type StatInkGet,
} from "./communitySync";
import { parseStatInk, planImport } from "./importer";
import { isStatInkCoop, parseStatInkCoop, planCoopImport } from "./coopImport";
import type { Battle, CoopShift } from "../../../sdk/compat";
import { statDetailTarget, type StatKind } from "./statPath";

export async function readStatDetail(
  input: string,
  kind: StatKind,
  username: string,
  get: StatInkGet,
) {
  const target = statDetailTarget(input, kind, username);
  const raw = await get(target.path, false);
  const { id } = validateStatInkRecord(raw, target.user);
  if (id.toLowerCase() !== target.id)
    throw Error("服务端返回了不同的记录编号。");
  if (isStatInkCoop(raw) !== (kind === "coop"))
    throw Error("服务端返回的记录类型不一致。");
  const name =
    (kind === "vs" ? "stat.ink @" : "stat.ink 打工 @") +
    target.user +
    " · 单局 " +
    target.id;
  if (kind === "vs")
    return { kind, name, parsed: parseStatInk([raw]) } as const;
  return { kind, name, parsed: parseStatInkCoop([raw]) } as const;
}

export async function auditHistory(
  user: string,
  kind: StatKind,
  local: { battles: Battle[]; coops: CoopShift[] },
  get: StatInkGet,
  progress: (s: string) => void,
  signal?: AbortSignal,
) {
  const opts = { audit: true, signal };
  const scan =
    kind === "vs"
      ? ({
          kind,
          ...(await readHistory(
            user,
            1,
            100,
            get,
            progress,
            opts,
            kind,
            parseStatInk,
          )),
        } as const)
      : ({
          kind,
          ...(await readHistory(
            user,
            1,
            100,
            get,
            progress,
            opts,
            kind,
            parseStatInkCoop,
          )),
        } as const);
  const plan =
    scan.kind === "vs"
      ? planImport(local.battles, scan.parsed.rows, "preview")
      : planCoopImport(local.coops, scan.parsed.rows, "preview");
  const count = (type: string) => plan.filter((i) => i.type === type).length;
  const complete =
    scan.reachedEnd &&
    !scan.partialError &&
    !scan.parsed.errors.length &&
    scan.totalSeen > 0;
  const parts = [
    scan.status,
    msg("本地缺少 {0}", count("new")),
    msg("可补全 {0}", count("update")),
    msg("无需补全 {0}", count("repeat")),
  ];
  if (count("candidate") + count("conflict"))
    parts.push(msg("需核对 {0}", count("candidate") + count("conflict")));
  if (complete) {
    const ids = knownStatInkIds(kind === "vs" ? local.battles : local.coops);
    for (const row of scan.parsed.rows)
      if (row.sourceId) ids.delete(row.sourceId);
    if (ids.size)
      parts.push(
        msg("公开列表未见 {0} 条本地关联记录，保留本地数据", ids.size),
      );
  } else if (scan.totalSeen) parts.push(msg("仅核对已读部分"));
  return { ...scan, status: parts.join(" · ") };
}

import { msg } from "../i18n";
import { Inflate } from "pako";

type Dict = Record<string, unknown>;
function object(v: unknown): Dict {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Dict) : {};
}

export const importLimit = 128 * 1024 * 1024;

function decodeFile(bytes: Uint8Array, budget: number) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const limit = () => Error("文件解压后合计超过 128 MB，请分批导入。");
  if (bytes[0] !== 31 || bytes[1] !== 139) {
    if (bytes.length > budget) throw limit();
    return { text: decoder.decode(bytes), size: bytes.length };
  }
  const inflater = new Inflate();
  let size = 0;
  const parts: string[] = [];
  inflater.onData = (chunk) => {
    size += chunk.length;
    if (size > budget) throw limit();
    parts.push(decoder.decode(chunk, { stream: true }));
  };
  if (!inflater.push(bytes, true) || inflater.err)
    throw Error("Gzip 文件不完整或已损坏。");
  parts.push(decoder.decode());
  return { text: parts.join(""), size };
}

function wrap(raw: unknown) {
  const root = object(raw);
  const graph = object(root.data);
  const splash = root.data_type === "splatnet3" && root.battle_id != null;
  const embedded = object(root.raw_data);
  const result = splash
    ? object(
        object(embedded.data).vsHistoryDetail ??
          embedded.vsHistoryDetail ??
          embedded,
      )
    : object(root.result);
  const origin = splash
    ? "Splashcat"
    : graph.vsHistoryDetail || graph.coopHistoryDetail
      ? "s3s"
      : "nxapi";
  const vs =
    graph.vsHistoryDetail ??
    (result.vsRule && result.myTeam ? result : undefined);
  const coop =
    graph.coopHistoryDetail ?? (result.coopStage ? result : undefined);
  if (vs && coop) throw Error("同一条记录同时包含对战和打工详情。");
  if (vs) return { type: "VS", data: { type: "VsInfo", detail: vs }, origin };
  if (coop)
    return { type: "COOP", data: { type: "CoopInfo", detail: coop }, origin };
  if (splash) throw Error("Splashcat 文件缺少可识别的 SplatNet 对战原文。");
  return raw;
}

export function readImportFile(bytes: Uint8Array, budget = importLimit) {
  const { text, size } = decodeFile(bytes, budget);
  let input: unknown;
  const errors: string[] = [];
  try {
    input = JSON.parse(text);
  } catch (err) {
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) throw err;
    const rows: unknown[] = [];
    for (const [i, line] of lines.entries()) {
      if (!line.trim()) continue;
      try {
        rows.push(JSON.parse(line));
      } catch {
        errors.push(msg("第 {0} 行 JSON 语法错误", i + 1));
      }
    }
    if (!rows.length) throw err;
    input = rows;
  }
  const items = (Array.isArray(input) ? input : [input]).map(wrap);
  const kinds = new Set(items.map((item) => object(item).type));
  if (kinds.has("COOP") && kinds.has("VS"))
    throw Error("请分开导入对战和打工详情。");
  const single = object(items[0]);
  const stat = "our_team_members" in single && "their_team_members" in single;
  return {
    input: Array.isArray(input) || stat ? items : items[0],
    size,
    errors,
  };
}

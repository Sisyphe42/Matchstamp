import { getLanguage, msg, uiLabel } from "./index";

// Batch names and undo markers are part of existing backups.
export function isUndone(message?: string) {
  return !!message?.startsWith("已撤销");
}

export function batchMessage(message: string) {
  if (getLanguage() === "zh-CN") return message;
  return message
    .split(" · ")
    .map((part) => {
      if (part === "已撤销") return msg("已撤销");
      const count =
        /^(新增|补充|重复|冲突|疑似同局|拒收|跳过待确认) (\d+)$/.exec(part);
      if (!count) return part;
      if (count[1] === "拒收") return msg("拒收 {0}", count[2]);
      if (count[1] === "跳过待确认") return msg("跳过待确认 {0}", count[2]);
      return uiLabel(count[1]) + " " + count[2];
    })
    .join(" · ");
}

export function batchName(name: string) {
  if (getLanguage() === "zh-CN") return name;
  const files = /^SplatNet 3( 打工)? · (\d+) 个文件$/.exec(name);
  if (files)
    return msg(
      files[1] ? "SplatNet 3 打工 · {0} 个文件" : "SplatNet 3 · {0} 个文件",
      files[2],
    );
  const list =
    /^stat\.ink( 打工)? @(\S+) · (?:第 ([\d–]+) 页|单局 (\S+)|增量同步)$/.exec(
      name,
    );
  if (!list) return name;
  const label = list[1] ? "stat.ink " + msg("打工") : "stat.ink";
  const range = list[3]
    ? msg("第 {0} 页", list[3])
    : list[4]
      ? msg("单局 {0}", list[4])
      : msg("增量同步");
  return label + " @" + list[2] + " · " + range;
}

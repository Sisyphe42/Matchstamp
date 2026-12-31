import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { unzipSync, zipSync } from "fflate";
import packageInfo from "../package.json" with { type: "json" };
import type { DesktopTarget } from "./platform";

export type Edition = DesktopTarget | "web" | "web-base";

export function archiveName(edition: Edition) {
  return "Matchstamp-" + packageInfo.version + "-" + edition + ".zip";
}

function entry(edition: Edition) {
  if (edition === "web" || edition === "web-base") return "index.html";
  return edition === "windows-x64" ? "Matchstamp.exe" : "Matchstamp";
}

export function readArchive(edition: Edition, zip: Buffer) {
  const name = entry(edition);
  const end = zip.length - 22;
  if (
    end < 46 ||
    zip.readUInt32LE(end) !== 0x06054b50 ||
    zip.readUInt16LE(end + 10) !== 1
  )
    throw new Error("压缩包必须只含一个文件");
  const dir = zip.readUInt32LE(end + 16);
  if (
    dir + 46 > end ||
    zip.readUInt32LE(dir) !== 0x02014b50 ||
    zip.readUInt32LE(dir + 24) > 300 * 1024 * 1024 ||
    zip.readUInt16LE(dir + 28) !== name.length ||
    zip.toString("utf8", dir + 46, dir + 46 + name.length) !== name ||
    zip.readUInt16LE(dir + 40) !== (name === "index.html" ? 0o100644 : 0o100755)
  )
    throw new Error("压缩包的文件、大小或权限不符 " + edition);
  const data = unzipSync(zip)[name];
  if (!data || crc32(data) !== zip.readUInt32LE(dir + 16))
    throw new Error("压缩包内容校验失败 " + edition);
  return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
}

export async function archive(edition: Edition, bytes: Buffer) {
  const name = entry(edition);
  const mode = name === "index.html" ? 0o100644 : 0o100755;
  const zip = zipSync({
    [name]: [
      bytes,
      {
        os: 3,
        attrs: (mode << 16) >>> 0,
        mtime: new Date(2000, 0, 1),
        level: 6,
      },
    ],
  });
  const path = join("dist-release", archiveName(edition));
  await mkdir("dist-release", { recursive: true });
  await writeFile(path, zip);
  if (!readArchive(edition, await readFile(path)).equals(bytes))
    throw new Error("解压内容与原文件不一致 " + edition);
  console.log(path + " · " + zip.length + " 字节");
}

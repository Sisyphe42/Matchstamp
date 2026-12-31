import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { crc32, inflateRawSync } from "node:zlib";
import { zipSync } from "fflate";
import packageInfo from "../package.json" with { type: "json" };
import type { DesktopTarget } from "./platform";

export type Edition = DesktopTarget | "web" | "web-base";

export function archiveName(edition: Edition, version = packageInfo.version) {
  return "Matchstamp-" + version + "-" + edition + ".zip";
}

function entry(edition: Edition) {
  if (edition === "web" || edition === "web-base") return "index.html";
  return edition === "windows-x64" ? "Matchstamp.exe" : "Matchstamp";
}

export function readArchive(edition: Edition, zip: Buffer) {
  const name = entry(edition);
  const end = zip.length - 22;
  if (
    end < 76 ||
    zip.readUInt32LE(end) !== 0x06054b50 ||
    zip.readUInt32LE(end + 4) !== 0 ||
    zip.readUInt16LE(end + 8) !== 1 ||
    zip.readUInt16LE(end + 10) !== 1 ||
    zip.readUInt16LE(end + 20) !== 0
  )
    throw new Error("压缩包必须只含一个文件");
  const dir = zip.readUInt32LE(end + 16);
  if (
    dir + 46 + name.length !== end ||
    zip.readUInt32LE(end + 12) !== 46 + name.length ||
    zip.readUInt32LE(dir) !== 0x02014b50 ||
    zip.readUInt16LE(dir + 8) !== 0 ||
    (zip.readUInt16LE(dir + 10) !== 0 && zip.readUInt16LE(dir + 10) !== 8) ||
    zip.readUInt16LE(dir + 28) !== name.length ||
    zip.readUInt32LE(dir + 30) !== 0 ||
    zip.readUInt16LE(dir + 34) !== 0 ||
    zip.readUInt32LE(dir + 42) !== 0 ||
    zip.toString("utf8", dir + 46, dir + 46 + name.length) !== name ||
    zip.readUInt16LE(dir + 40) !==
      (name === "index.html" ? 0o100644 : 0o100755) ||
    zip.readUInt32LE(0) !== 0x04034b50 ||
    !zip.subarray(4, 30).equals(zip.subarray(dir + 6, dir + 32)) ||
    zip.toString("utf8", 30, 30 + name.length) !== name ||
    30 + name.length + zip.readUInt32LE(dir + 20) !== dir
  )
    throw new Error("压缩包的文件、大小或权限不符 " + edition);
  const size = zip.readUInt32LE(dir + 24);
  if (!size || size > 300 * 1024 * 1024)
    throw new Error("压缩包大小不符 " + edition);
  const compressed = zip.subarray(30 + name.length, dir);
  const data =
    zip.readUInt16LE(dir + 10) === 8
      ? inflateRawSync(compressed, { maxOutputLength: size })
      : compressed;
  if (data.length !== size || crc32(data) !== zip.readUInt32LE(dir + 16))
    throw new Error("压缩包内容校验失败 " + edition);
  return data;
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

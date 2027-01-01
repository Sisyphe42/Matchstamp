import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { crc32, inflateRawSync } from "node:zlib";
import { zipSync } from "fflate";
import packageInfo from "../package.json" with { type: "json" };
import type { DesktopTarget } from "./platform";

export type Edition = DesktopTarget | "web";

export function archiveName(edition: Edition, version = packageInfo.version) {
  return "Matchstamp-" + version + "-" + edition + ".zip";
}

const macProgram = "Matchstamp.app/Contents/MacOS/Matchstamp";
const macInfo = "Matchstamp.app/Contents/Info.plist";
const plist = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Matchstamp</string>
<key>CFBundleIdentifier</key><string>org.matchstamp.desktop</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleExecutable</key><string>Matchstamp</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSUIElement</key><true/>
</dict></plist>`);

function entry(edition: Edition) {
  if (edition === "web") return "index.html";
  return edition === "windows-x64" ? "Matchstamp.exe" : macProgram;
}

export function readArchive(edition: Edition, zip: Buffer) {
  const end = zip.length - 22;
  if (
    end < 76 ||
    zip.readUInt32LE(end) !== 0x06054b50 ||
    zip.readUInt32LE(end + 4) !== 0 ||
    zip.readUInt16LE(end + 20) !== 0
  )
    throw new Error("压缩包结构不符");
  const count = zip.readUInt16LE(end + 8);
  const mac = entry(edition) === macProgram;
  const legacy = mac && count === 1;
  const names = legacy
    ? ["Matchstamp"]
    : mac
      ? [macProgram, macInfo]
      : [entry(edition)];
  if (count !== names.length || zip.readUInt16LE(end + 10) !== count)
    throw new Error("压缩包必须只含一个程序和规定的元数据");
  let dir = zip.readUInt32LE(end + 16);
  const start = dir;
  if (dir + zip.readUInt32LE(end + 12) !== end)
    throw new Error("压缩包目录不符");
  let offset = 0;
  function extract(name: string) {
    const mode =
      name === "index.html" || name === macInfo ? 0o100644 : 0o100755;
    if (
      dir + 46 + name.length > end ||
      offset + 30 + name.length > start ||
      zip.readUInt32LE(dir) !== 0x02014b50 ||
      zip.readUInt16LE(dir + 8) !== 0 ||
      ![0, 8].includes(zip.readUInt16LE(dir + 10)) ||
      zip.readUInt16LE(dir + 28) !== name.length ||
      zip.readUInt32LE(dir + 30) !== 0 ||
      zip.readUInt16LE(dir + 34) !== 0 ||
      zip.readUInt32LE(dir + 42) !== offset ||
      zip.toString("utf8", dir + 46, dir + 46 + name.length) !== name ||
      zip.readUInt16LE(dir + 40) !== mode ||
      zip.readUInt32LE(offset) !== 0x04034b50 ||
      !zip
        .subarray(offset + 4, offset + 30)
        .equals(zip.subarray(dir + 6, dir + 32)) ||
      zip.toString("utf8", offset + 30, offset + 30 + name.length) !== name
    )
      throw new Error(
        "压缩包必须只含一个程序和规定的元数据，文件、大小或权限不符 " + edition,
      );
    const size = zip.readUInt32LE(dir + 24);
    const from = offset + 30 + name.length;
    offset = from + zip.readUInt32LE(dir + 20);
    if (
      offset > start ||
      !size ||
      size > (name === macInfo ? plist.length : 300 * 1024 * 1024)
    )
      throw new Error("压缩包大小不符 " + edition);
    const compressed = zip.subarray(from, offset);
    const data =
      zip.readUInt16LE(dir + 10) === 8
        ? inflateRawSync(compressed, { maxOutputLength: size })
        : compressed;
    if (data.length !== size || crc32(data) !== zip.readUInt32LE(dir + 16))
      throw new Error("压缩包内容校验失败 " + edition);
    dir += 46 + name.length;
    return data;
  }
  const data = extract(names[0]);
  if (names.length === 2 && !extract(macInfo).equals(plist))
    throw new Error("macOS 应用元数据不符");
  if (dir !== end || offset !== start) throw new Error("压缩包含多余数据");
  return data;
}

export function buildArchive(edition: Edition, bytes: Buffer) {
  const name = entry(edition);
  const file = (
    data: Buffer,
    mode: number,
  ): [Buffer, import("fflate").ZipOptions] => [
    data,
    { os: 3, attrs: (mode << 16) >>> 0, mtime: new Date(2000, 0, 1), level: 6 },
  ];
  return Buffer.from(
    zipSync({
      [name]: file(bytes, name === "index.html" ? 0o100644 : 0o100755),
      ...(name === macProgram ? { [macInfo]: file(plist, 0o100644) } : {}),
    }),
  );
}

export async function archive(edition: Edition, bytes: Buffer) {
  const zip = buildArchive(edition, bytes);
  const path = join("dist-release", archiveName(edition));
  await mkdir("dist-release", { recursive: true });
  await writeFile(path, zip);
  if (!readArchive(edition, await readFile(path)).equals(bytes))
    throw new Error("解压内容与原文件不一致 " + edition);
  console.log(path + " · " + zip.length + " 字节");
}

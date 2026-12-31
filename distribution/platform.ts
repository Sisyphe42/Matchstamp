import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export const desktopTargets = [
  "windows-x64",
  "macos-arm64",
  "macos-x64",
] as const;
export type DesktopTarget = (typeof desktopTargets)[number];

export function releaseMarker(target: DesktopTarget, version: string) {
  return JSON.stringify({ product: "Matchstamp", target, version });
}

export function checkDesktopRelease(
  bytes: Buffer,
  target: DesktopTarget,
  version: string,
) {
  checkExecutable(bytes, target);
  if (!bytes.includes(releaseMarker(target, version)))
    throw new Error("程序与发行版本不匹配");
}

export function desktopTarget(platform: string, arch: string): DesktopTarget {
  const name = platform + "-" + arch;
  const target = desktopTargets.find((value) => value === name);
  if (!target) throw new Error("不支持的桌面平台 " + name);
  return target;
}

export function checkExecutable(bytes: Buffer, target: DesktopTarget) {
  if (target === "windows-x64") {
    if (bytes.length >= 64 && bytes.toString("ascii", 0, 2) === "MZ") {
      const offset = bytes.readUInt32LE(60);
      if (
        offset + 6 <= bytes.length &&
        bytes.readUInt32LE(offset) === 0x4550 &&
        bytes.readUInt16LE(offset + 4) === 0x8664
      )
        return;
    }
  } else if (
    bytes.length >= 32 &&
    bytes.readUInt32LE(0) === 0xfeedfacf &&
    bytes.readUInt32LE(4) ===
      (target === "macos-arm64" ? 0x0100000c : 0x01000007) &&
    bytes.readUInt32LE(12) === 2
  )
    return;
  throw new Error("可执行文件格式或 CPU 架构与 " + target + " 不符");
}

export async function macNode(root: string, target: DesktopTarget) {
  const header = await readFile(
    resolve(root, "include/node/node_version.h"),
    "utf8",
  );
  const version = ["MAJOR", "MINOR", "PATCH"]
    .map(
      (key) =>
        header.match(
          new RegExp("#define NODE_" + key + "_VERSION +(\\d+)"),
        )?.[1],
    )
    .join(".");
  if (version !== process.versions.node)
    throw new Error("目标 Node.js 必须与打包环境版本相同 " + process.version);
  const executable = resolve(root, "bin/node");
  checkExecutable(await readFile(executable), target);
  return executable;
}

export async function nodeLicense(executable: string) {
  const dir = dirname(executable);
  for (const path of [resolve(dir, "LICENSE"), resolve(dir, "../LICENSE")]) {
    const license = await readFile(path, "utf8").catch(() => "");
    if (license.startsWith("Node.js is licensed")) return license;
  }
  const source = [
    "https:",
    "",
    "raw.githubusercontent.com",
    "nodejs",
    "node",
    process.version,
    "LICENSE",
  ].join("/");
  const response = await fetch(source, {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (response.ok) {
    const license = await response.text();
    if (license.startsWith("Node.js is licensed")) return license;
  }
  throw new Error("未找到 Node.js " + process.version + " 的许可文件");
}
